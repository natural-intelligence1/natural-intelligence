-- ─── 0079: the signed version is the record, and only a person may sign it ───
--
-- ✔ APPLIED to Production 14 December 2026 as version 20261214161740 (catalogue
--   78 → 79). Verified after application: table present with 3 policies and the
--   immutability trigger, DailyPath lineage column added, the service-role
--   refusal live, role-aware eligibility preserved, 0 protocol rows and 19
--   template items undisturbed. A service-role signature attempt was REFUSED in
--   Production inside a rolled-back transaction. DO NOT REAPPLY.
--
-- Replaces frozen 0061_protocol_version_items.sql. The original is NOT
-- restored and must not be applied.
--
-- WHY 0061 WAS FROZEN, AND WHY ONLY PART OF IT WAS THE PROBLEM. 0061 did two
-- things. The first was right and is still needed: a client's Protocol content
-- is not owned by their Protocol. protocol_items.template_id is NOT NULL
-- against protocol_templates and both read paths resolve a client's items by
-- template, so editing one client's dose would rewrite every other client on
-- that template, signing could freeze nothing, and DailyPath had a free-text
-- item_name with no lineage. The second was a `create or replace` of
-- enforce_protocol_signature_authority() calling the role-NEUTRAL
-- practitioner_assignment_eligibility(). Migration 0064 later replaced that
-- question with role-AWARE Lead eligibility, so applying 0061 today would
-- silently revert protocol-signing authority. That single statement is the
-- whole reason for the freeze.
--
-- Verified against Production before writing this, not assumed:
--   protocol_version_items                      absent
--   member_protocols                            exists, 0 rows, 0 signed
--   daily_adherence.protocol_version_item_id    absent
--   enforce_protocol_signature_authority()      exists, does NOT call
--                                               practitioner_assignment_eligibility,
--                                               and has no maintenance override
--   protocol_items / protocol_templates         19 items across 5 templates
--
-- So the live signing authority is already the good, role-aware version. This
-- migration leaves its Lead check and its practitioner_eligibility(uid,'lead')
-- call exactly as they are.

-- ═══ 1. The clinical content of one Protocol version ════════════════════════
-- Ported from 0061 unchanged. Templates become drafting source; the version is
-- the record.

create table if not exists public.protocol_version_items (
  id          uuid primary key default gen_random_uuid(),
  protocol_id uuid not null references public.member_protocols(id) on delete cascade,

  name           text    not null,
  item_type      text    not null,
  dose           text,
  timing         text,
  duration_weeks integer,
  instructions   text,
  rationale      text,
  display_order  integer not null default 0,
  is_active      boolean not null default true,

  -- Provenance never couples signed content back to a mutable template: the
  -- reference is optional and SET NULL on delete, so losing a template cannot
  -- change what a signed Protocol says.
  source_template_item_id uuid references public.protocol_items(id) on delete set null,
  drafted_source text not null default 'practitioner',
  drafted_by     uuid references public.profiles(id),
  last_edited_by uuid references public.profiles(id),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint protocol_version_items_item_type_check
    check (item_type in ('supplement','lifestyle','nutrition','test','practitioner')),
  constraint protocol_version_items_drafted_source_check
    check (drafted_source in ('ni_tooling','ai_assisted','student','practitioner','template')),
  constraint protocol_version_items_duration_check
    check (duration_weeks is null or duration_weeks > 0),
  constraint protocol_version_items_name_not_blank
    check (length(btrim(name)) > 0)
);

create index if not exists protocol_version_items_protocol_order_idx
  on public.protocol_version_items (protocol_id, display_order);

comment on table public.protocol_version_items is
  'The clinical content of one Protocol version. Authoritative for a signed '
  'Protocol; protocol_items/protocol_templates are drafting source only. '
  'Frozen by trigger once the parent member_protocols row is signed. '
  'Replaces frozen 0061.';

-- ═══ 2. Signed items are immutable, enforced in the database ════════════════
-- Ported from 0061 unchanged. UI disablement is not a control. Revision copies
-- items forward into a new unsigned version; the signed predecessor is never
-- touched.

create or replace function public.enforce_signed_protocol_items_immutability()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  v_protocol_id uuid;
  v_signed_at   timestamptz;
  v_version     integer;
begin
  if tg_op = 'UPDATE' and new.protocol_id is distinct from old.protocol_id then
    raise exception 'protocol items: an item cannot be moved between Protocol versions'
      using errcode = 'check_violation';
  end if;

  v_protocol_id := case when tg_op = 'DELETE' then old.protocol_id else new.protocol_id end;

  select mp.signed_at, mp.version
    into v_signed_at, v_version
    from public.member_protocols mp
   where mp.id = v_protocol_id;

  -- One update is permitted against a signed version: the database's own
  -- ON DELETE SET NULL on source_template_item_id when a drafting template
  -- item is deleted. Without it the FK action would be blocked by the freeze
  -- below and a template item could never be deleted again once any signed
  -- Protocol referenced it. Nulling a provenance pointer changes no word of
  -- what the Protocol says — every other column must be identical.
  if tg_op = 'UPDATE' and v_signed_at is not null
     and old.source_template_item_id is not null
     and new.source_template_item_id is null
     and new.name           is not distinct from old.name
     and new.item_type      is not distinct from old.item_type
     and new.dose           is not distinct from old.dose
     and new.timing         is not distinct from old.timing
     and new.duration_weeks is not distinct from old.duration_weeks
     and new.instructions   is not distinct from old.instructions
     and new.rationale      is not distinct from old.rationale
     and new.display_order  is not distinct from old.display_order
     and new.is_active      is not distinct from old.is_active
     and new.drafted_source is not distinct from old.drafted_source
     and new.drafted_by     is not distinct from old.drafted_by
     and new.last_edited_by is not distinct from old.last_edited_by
  then
    return new;  -- deliberately without touching updated_at: not a practitioner edit
  end if;

  if v_signed_at is not null then
    raise exception
      'Protocol % is signed (v%). Its items are the signed clinical record and cannot be changed (%) — revise the Protocol to create a new draft version instead.',
      v_protocol_id, v_version, lower(tg_op)
      using errcode = 'check_violation';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  new.updated_at := now();
  return new;
end $fn$;

drop trigger if exists trg_signed_protocol_items_immutability on public.protocol_version_items;
create trigger trg_signed_protocol_items_immutability
  before insert or update or delete on public.protocol_version_items
  for each row execute function public.enforce_signed_protocol_items_immutability();

comment on function public.enforce_signed_protocol_items_immutability() is
  'Companion to enforce_signed_protocol_immutability(). That one freezes the '
  'Protocol header at signature; this one freezes its clinical items, which is '
  'where the content actually lives.';

-- ═══ 3. Row level security ══════════════════════════════════════════════════
-- Deliberately NOT mirroring member_protocols, which grants members ALL on
-- their own row. A client must never author clinical content, and must never
-- see an unsigned draft as their plan: an unsigned draft has no clinical
-- status. Writes are server-side only, exactly as signing already is.

alter table public.protocol_version_items enable row level security;

-- Clients: read only, and only once the version carries a signature.
create policy "Members read items of their own signed protocols"
  on public.protocol_version_items for select to authenticated
  using (exists (
    select 1 from public.member_protocols mp
     where mp.id = protocol_version_items.protocol_id
       and mp.member_id = auth.uid()
       and mp.signed_at is not null
  ));

-- Practitioners. TWO CORRECTIONS to what 0061 wrote, both narrowing:
--
--   a. 0061 admitted ANY un-ended team role. Migration 0072 came later and
--      added 'contributor', the non-clinical Coach. A Coach must not read
--      clinical Protocol content, so the clinical roles are named explicitly
--      rather than taken as "whatever is on the team". This is the same
--      boundary 0077 enforced for review packs.
--
--   b. 0061 admitted mp.assigned_by = auth.uid() unconditionally, so whoever
--      assigned a Protocol kept reading its clinical items for ever, including
--      after their role on the case ended. That is the lingering-access shape
--      0077 removed from packs, and it is not ported. The drafter keeps the
--      access they actually need — their own draft, while it is still a draft.
create policy "Practitioners read items for their case protocols"
  on public.protocol_version_items for select to authenticated
  using (exists (
    select 1 from public.member_protocols mp
     where mp.id = protocol_version_items.protocol_id
       and (
         exists (
           select 1 from public.case_team_roles r
            where r.case_id = mp.case_id
              and r.practitioner_id = auth.uid()
              and r.ended_at is null
              and r.team_role in ('lead','care_team','student')
         )
         or (mp.assigned_by = auth.uid() and mp.signed_at is null)
       )
  ));

create policy "Admins manage protocol version items"
  on public.protocol_version_items for all to authenticated
  using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  ));

-- ═══ 4. DailyPath lineage ═══════════════════════════════════════════════════
-- Nullable and additive. The live uniqueness key
-- (member_id, protocol_id, item_name, log_date) and all existing behaviour are
-- untouched; item_name stays for compatibility.

alter table public.daily_adherence
  add column if not exists protocol_version_item_id uuid
    references public.protocol_version_items(id) on delete set null;

create index if not exists daily_adherence_version_item_idx
  on public.daily_adherence (protocol_version_item_id)
  where protocol_version_item_id is not null;

comment on column public.daily_adherence.protocol_version_item_id is
  'Exact originating item of the signed Protocol version this action derives '
  'from. Nullable: pre-existing rows and template-era actions have none.';

-- ═══ 5. A signature requires a person ═══════════════════════════════════════
--
-- THE ONE THING 0061 WAS RIGHT ABOUT, AND THE FREEZE LEFT IT OPEN. 0059 wrote:
--
--     if auth.uid() is null then
--       return new;
--     end if;
--
-- so any service-role or server-side context can write signed_at/signed_by
-- without passing the self-attribution, Lead or eligibility checks below it —
-- an everyday route to a clinical signature in a practitioner's name. It is
-- still live. Nothing is forgeable today because member_protocols holds 0 rows
-- and 0 signatures, which is exactly why this is the moment to close it:
-- before Protocol delivery, not after.
--
-- The discriminator is the one 0075 already established for the testing
-- switch, reused rather than reinvented: auth.uid() null AND
-- auth.role() = 'service_role' is an APPLICATION caller and is refused;
-- auth.uid() null with no role claim at all is a migration running as the
-- table owner, which is maintenance and stays permitted.
--
-- 0061's `ni.maintenance_signature_override` escape hatch is deliberately NOT
-- restored. Commit 765f95c removed it on purpose, and a settable override is
-- an application-level bypass wearing a different name.
--
-- Everything below the null branch is byte-for-byte what Production runs
-- today, including the role-aware practitioner_eligibility(uid,'lead') call
-- that 0064 introduced. No authority control is weakened here.

create or replace function public.enforce_protocol_signature_authority()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  v_eligible boolean;
begin
  if new.signed_at is null
     or (tg_op = 'UPDATE' and new.signed_at is not distinct from old.signed_at
                          and new.signed_by is not distinct from old.signed_by) then
    return new;
  end if;

  if auth.uid() is null then
    if auth.role() = 'service_role' then
      raise exception 'protocol signing: a service-role caller may not write a signature; a clinical signature requires an authenticated practitioner session'
        using errcode = 'insufficient_privilege';
    end if;
    -- No JWT at all: a migration running as the table owner. Maintenance.
    return new;
  end if;

  if new.signed_by is distinct from auth.uid() then
    raise exception 'protocol signing: a protocol may only be signed by the practitioner performing the action'
      using errcode = 'insufficient_privilege';
  end if;

  if new.case_id is null then
    raise exception 'protocol signing: protocol is not linked to a case, so no Lead can be established'
      using errcode = 'insufficient_privilege';
  end if;

  if not exists (
    select 1 from public.case_team_roles
     where case_id = new.case_id and practitioner_id = auth.uid()
       and team_role = 'lead' and ended_at is null
  ) then
    raise exception 'protocol signing: caller is not the active Lead Responsible Practitioner for this case'
      using errcode = 'insufficient_privilege';
  end if;

  select e.eligible into v_eligible
    from public.practitioner_eligibility(auth.uid(), 'lead') e;
  if v_eligible is not true then
    raise exception 'protocol signing: Lead no longer passes assignment eligibility'
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end $fn$;

comment on function public.enforce_protocol_signature_authority() is
  '0079: a clinical signature requires an authenticated practitioner session. '
  'A service-role caller is refused outright — naming a signatory is not the '
  'same as being one, the same rule as 0075 on the testing switch, 0076 on '
  'case events and 0077 on review packs. A migration running as the table '
  'owner, with no JWT at all, remains permitted for maintenance. Self-'
  'attribution, active Lead and role-aware eligibility are unchanged from 0064.';
