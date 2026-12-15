-- ─── 0084: an anonymous caller holds nothing clinical ───────────────────────
--
-- PREPARED, NOT APPLIED. Least privilege, not an incident.
--
-- The W6 exposure audit asked what an unauthenticated visitor can reach. The
-- answer on the practitioner surface was reassuring: /directory queries nothing,
-- and no RLS policy on practitioners, practitioner_credentials,
-- practitioner_indemnity, practitioner_scope, practitioner_applications or
-- practitioner_review_packs admits a caller without a session.
--
-- But two things were standing open wider than they need to be, and this
-- migration closes both. Neither is a live breach. Both are the kind of
-- permission that is harmless until the day it is not.
--
-- ─── 1. EXECUTE on clinical mutations ──────────────────────────────────────
--
-- 44 public functions were EXECUTE-able by anon. Most are trigger functions,
-- which Postgres refuses to run when called directly, and most of the rest
-- resolve to false for a caller with no auth.uid(). Three are genuinely
-- callable and genuinely do something:
--
--   complete_practitioner_work  completes a practitioner's work item, writes a
--                               case event and can escalate a case
--   set_clinical_notes_on_sex   writes clinical notes onto a user's record
--   lock_case                   takes an advisory lock on a case
--
-- Both clinical functions were checked line by line and both already refuse an
-- anonymous caller — set_clinical_notes_on_sex raises 'Authentication required'
-- before it reads anything, and complete_practitioner_work's row filter is its
-- authority check: practitioner_id = auth.uid() matches no row when auth.uid()
-- is null. So nothing is exploitable today.
--
-- The objection is that the safety rests ENTIRELY inside the function body.
-- Relax that row filter in some future edit — for a legitimate reason, by
-- someone who has no idea anon holds EXECUTE — and an unauthenticated caller
-- becomes a clinical actor in the same commit. Least privilege means the grant
-- should not be there to be relied on.
--
-- These three are revoked from anon only. authenticated and service_role keep
-- what they had, and the function bodies are not touched.
--
-- Deliberately NOT revoked: is_admin, is_practitioner, is_active_practitioner,
-- get_my_role, has_clinical_case_role, can_access_case_care_profile and the
-- other identity helpers. They are called INSIDE RLS policies, which evaluate
-- as the querying role — revoking EXECUTE would make those policies raise
-- instead of returning false, turning a clean refusal into an error and
-- possibly breaking anonymous reads of published posts and events. A tidier
-- permission is not worth a broken policy.

-- Revoked from PUBLIC, not from anon, and this is the whole trick.
--
-- Postgres grants EXECUTE on a new function to the PUBLIC pseudo-role by
-- default. anon therefore holds EXECUTE through PUBLIC and not in its own
-- right, so `revoke execute ... from anon` revokes a grant it does not have
-- and changes precisely nothing. The first draft of this migration did exactly
-- that, and the test caught it still answering true.
--
-- This is the same trap migration 0077 fell into on tables, where Supabase's
-- ALTER DEFAULT PRIVILEGES made the same mistake look like it had worked, and
-- 0078 had to repair it. Same shape, different catalogue.
--
-- And revoking from PUBLIC alone is ALSO not enough. Supabase additionally
-- sets ALTER DEFAULT PRIVILEGES granting EXECUTE on new functions to anon,
-- authenticated and service_role, so anon holds the privilege twice over: once
-- through PUBLIC and once in its own name. Dropping either route leaves the
-- other standing, and has_function_privilege keeps answering true. The second
-- draft of this migration revoked only from PUBLIC and the test caught that
-- too.
--
-- There is no way to tell from the outside which route granted it, so both go.
-- Then EXECUTE is handed back to the two roles that should have it. The owner
-- keeps it regardless, which is what lets the application's own service role
-- and the trigger machinery carry on.

revoke execute on function public.complete_practitioner_work(uuid, text, text, text) from anon;
revoke execute on function public.set_clinical_notes_on_sex(uuid, text) from anon;
revoke execute on function public.lock_case(uuid) from anon;

revoke execute on function public.complete_practitioner_work(uuid, text, text, text) from public;
revoke execute on function public.set_clinical_notes_on_sex(uuid, text) from public;
revoke execute on function public.lock_case(uuid) from public;

grant execute on function public.complete_practitioner_work(uuid, text, text, text) to authenticated, service_role;
grant execute on function public.set_clinical_notes_on_sex(uuid, text) to authenticated, service_role;
grant execute on function public.lock_case(uuid) to authenticated, service_role;

-- ─── 2. Two policies that answered `true` to anyone ────────────────────────
--
-- Both tables are empty today, so nothing has been exposed. Both would leak the
-- moment they are used, which on the agreements table is the next step of the
-- practitioner workstream.

-- practitioner_agreements held `using (true)` for anon. The body column is the
-- agreement text itself: scope, terms, and whatever commercial wording NI puts
-- in it. W6 is explicit that internal rates, compliance records and operational
-- information stay private. A practitioner reads their agreement after signing
-- in — /apply is behind authentication — so authenticated is the honest
-- audience, and anon never needed it.
drop policy if exists "Public read agreement versions" on public.practitioner_agreements;

create policy "Authenticated read agreement versions"
  on public.practitioner_agreements
  for select
  to authenticated
  using (true);

comment on table public.practitioner_agreements is
  'Agreement versions a practitioner accepts. Readable by any signed-in user, '
  'not by the public: migration 0084 replaced an anon policy of `using (true)` '
  'before the table held its first row. The body column is the agreement text.';

-- post_likes held `using (true)` for every role, exposing profile_id — which
-- member liked which post — to anyone, signed in or not. The coherent rule is
-- the one the comments table already uses: visible where the post itself is
-- published. That keeps a like count working on public content and stops the
-- table being an anonymous roster of member identifiers.
drop policy if exists "Anyone can view post likes" on public.post_likes;

create policy "Likes are visible where the post is"
  on public.post_likes
  for select
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_likes.post_id
        and p.status = 'published'::content_status
    )
  );

comment on table public.post_likes is
  'Who liked which post. Visible only where the post is published, matching '
  'the comments policy: migration 0084 replaced `using (true)`, which made '
  'member identifiers readable by anonymous callers.';
