-- ─── 0083: somewhere to put a public enquiry that is not a clinical record ────
--
-- APPLIED to Production 2026-12-17 as 20261217191148. Catalogue 81 -> 82.
--
-- Note the number: the CATALOGUE counts applied migrations, not file numbers.
-- 0082 is held, so file 0083 took the count to 82 and file 0084 will take it to
-- 83. "Catalogue 83" will NOT mean "migration 0083". The directive asked for
-- this non-consecutive application to be recorded explicitly; this is that
-- record.
--
-- Verified after application: RLS on; anon and authenticated hold NO privilege
-- at all; service_role holds the full set; both policies present; no clinical,
-- symptom, history, document or hardship column exists; 0 rows.
--
-- Numbered 0083 because the brief reserves 0082 for the clinical collection
-- control (Part D1). The two touch different tables and neither depends on the
-- other, so either may be applied first.
--
-- WHY A NEW TABLE, HAVING LOOKED FOR AN EXISTING ONE
--
-- The brief says to reuse suitable existing storage and not to misuse clinical
-- case tables for prospective customers. Two candidates exist and neither fits:
--
--   prospectus_enquiries — close in spirit. It already has interests[], timing,
--     contact_name, email, phone, marketing_opt_in defaulting to FALSE,
--     follow_up_status, needs_manual_review and admin-only RLS. But it is shaped
--     for ORGANISATIONS: organisation_type, audience, size_band,
--     organisation_name and role are all NOT NULL. An individual registering
--     interest in NI Membership would need five placeholder organisation values
--     invented for them, which poisons the admin view and is its own kind of
--     misuse.
--
--   support_requests — a help desk. description is NOT NULL and there is an
--     urgency. Registering interest is not raising a ticket.
--
-- WHAT IT DELIBERATELY CANNOT HOLD
--
-- There is no symptom column, no history column, no document reference, no
-- hardship narrative and no free-text box of any kind. That is not an oversight
-- to be filled in later: the brief requires that initial public interest forms
-- ask for none of those, and the surest way to honour that is for the database
-- to have nowhere to put them. A form cannot over-collect into a column that
-- does not exist.
--
-- Practitioner recruitment registers an interest here and nothing more.
-- Credentials, insurance, scope and agreements stay in the existing protected
-- recruitment workflow (practitioner_applications and friends), which is where
-- the brief puts them. Registering interest confers no approval, no eligibility
-- and no case authority.
--
-- SENSITIVITY
--
-- One purpose value is disclosive in itself: `subsidised_care` says that the
-- person is in financial hardship. That is why the row is readable by
-- administrators only, why there is no narrative field to elaborate in, and why
-- nothing here may be passed to an analytics or advertising provider. The brief
-- asks that this be assessed rather than assumed, so it is recorded here.
--
-- HOW IT IS WRITTEN TO
--
-- There is no public INSERT policy, by design. Writes go through a server action
-- using the service role with server-validated fields — the pattern /api/support
-- and /api/apply already use, and the reason those tables carry no anonymous
-- write path either. A table grant is checked BEFORE any policy, so `anon` is
-- given nothing at all here: not a grant to be blocked by an expression later,
-- but no grant in the first place.
--
-- MARKETING
--
-- `marketing_opt_in` defaults to FALSE and the form must ask separately. The
-- brief is explicit that registering interest does not enrol anybody in a
-- marketing list, so service email about the thing they registered for is one
-- matter and marketing is another. Nothing in this table grants the second.
--
-- RETENTION
--
-- An unconverted enquiry is kept while it is being followed up and then
-- removed. `created_at` and `follow_up_status` are what a retention sweep needs;
-- the sweep itself is operational and is not created here, because a deletion
-- job that nobody has approved a schedule for would be worse than none.
--
-- DESTRUCTIVE STATEMENT CENSUS
--   create table                 1   (new; collides with nothing)
--   create index                 2
--   create policy                2
--   grant                        1   (service_role only)
--   revoke                       2   (anon and authenticated, by name)
--   drop / delete / truncate     0
--   alter column                 0
--   unrestricted update          0

create table if not exists public.interest_registrations (
  id                uuid primary key default gen_random_uuid(),

  -- What they registered interest in. A CHECK rather than an enum so a new
  -- purpose is one migration, not a type rewrite.
  purpose           text not null
    check (purpose = any (array[
      'membership',
      'ni_care',
      'subsidised_care',
      'practitioner_recruitment',
      'workshop'
    ])),

  -- The least that lets a human get back to them. A first name, because the
  -- handover's forms ask for a first name, and one way to reach them.
  first_name        text not null check (length(btrim(first_name)) between 1 and 80),
  email             text          check (email is null or length(btrim(email)) between 3 and 320),
  phone             text          check (phone is null or length(btrim(phone)) between 5 and 32),
  constraint interest_registrations_needs_a_contact
    check (coalesce(btrim(email), '') <> '' or coalesce(btrim(phone), '') <> ''),

  -- Which page it came from, so the admin view can tell a workshop sign-up from
  -- a membership enquiry without guessing. Not a tracking identifier.
  source            text          check (source is null or length(source) <= 120),

  -- Service email about the thing they registered for is not marketing. This is
  -- marketing, and it is off unless they said otherwise.
  marketing_opt_in  boolean not null default false,

  -- Coordination only. follow_up_note is for an administrator's own words, never
  -- for anything the enquirer typed.
  follow_up_status  text not null default 'new'
    check (follow_up_status = any (array['new','contacted','converted','closed'])),
  follow_up_note    text,
  handled_by        uuid references public.profiles(id) on delete set null,

  is_test_data      boolean not null default false,
  created_at        timestamptz not null default now()
);

comment on table public.interest_registrations is
  'Prospective-customer and practitioner-recruitment enquiries from the public '
  'website. Deliberately holds no health information, no documents and no free '
  'text the enquirer typed: the forms are forbidden to ask for those, so there '
  'is nowhere to put them. Administrators only; written through a server action '
  'under the service role, never by an anonymous or authenticated client.';

comment on column public.interest_registrations.purpose is
  'One value, subsidised_care, discloses financial hardship by itself. That is '
  'why this table is administrator-only and why nothing in it may be sent to an '
  'analytics or advertising provider.';

create index if not exists interest_registrations_purpose_created_idx
  on public.interest_registrations (purpose, created_at desc);

create index if not exists interest_registrations_follow_up_idx
  on public.interest_registrations (follow_up_status, created_at desc)
  where follow_up_status <> 'closed';

alter table public.interest_registrations enable row level security;

-- Administrators coordinate. Nobody else reads an enquiry.
create policy "Admins manage interest registrations"
  on public.interest_registrations
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- The server action's own path, declared rather than implied. A service-role
-- caller bypasses RLS anyway; stating it keeps the intended write path visible
-- in pg_policies instead of resting on an absence.
create policy "Service role records interest registrations"
  on public.interest_registrations
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- A missing table grant is refused BEFORE any policy is consulted, so this is
-- the outer boundary, and it sits outside RLS entirely.
--
-- Supabase sets default privileges on the public schema, so a newly created
-- table is granted to anon and authenticated the moment it exists, whether the
-- author wanted that or not. Revoking from the PUBLIC pseudo-role does NOT undo
-- it: the grants are held by the anon and authenticated ROLES explicitly, which
-- is the trap 0077 fell into and 0078 repaired. Two lines, named roles.
revoke all on public.interest_registrations from anon;
revoke all on public.interest_registrations from authenticated;

grant select, insert, update, delete on public.interest_registrations to service_role;
