-- ─── 0074: an administrator may create and end a care link ──────────────────
--
-- ✔ APPLIED to Production 30 November 2026 as version 20261130033032
--   (catalogue 73 → 74). DO NOT REAPPLY.
--
-- WHY THIS EXISTS
--
-- Creating the care link that every clinical authority path requires is
-- impossible for anybody:
--
--   · AS THE SERVICE ROLE   RLS allows the insert (cpl_service_all), but
--                           enforce_practitioner_assignable() grants the test
--                           path only when
--                               v_actor IS NOT NULL AND <v_actor is admin>
--                           and auth.uid() is NULL for the service role, so
--                           the trigger refuses.
--
--   · AS AN ADMINISTRATOR   the trigger would pass — auth.uid() is a real
--                           admin — but client_practitioner_links carried no
--                           admin policy at all, so RLS refused the insert.
--
-- Each layer is individually correct and together they admit nobody. The
-- consequence is concrete: effective_case_authority() refuses with
-- `no_care_link` without that row, so a designated test practitioner can
-- never reach a signable state and the WP3 walkthrough cannot run.
--
-- WHY NOT `FOR ALL`
--
-- An earlier draft granted FOR ALL. That was wider than anything needed, and
-- it quietly handed administrators a DELETE they must not have: a care link
-- records who was responsible for a client and when, so it is ENDED and never
-- removed. The same reasoning already governs case_team_roles and the test
-- cast, and a policy that contradicts it would be the weak point somebody
-- eventually uses.
--
-- Three operation-specific policies instead, each justified by a real call
-- site:
--
--   SELECT   to find the links being managed
--            (getClientTeam, listClientLinksForPractitioner)
--   INSERT   to establish the link
--            (createClientPractitionerLink — step 5 of the authority chain)
--   UPDATE   to end it
--            (endClientPractitionerLink, and clearing a test cast)
--
-- DELETE is deliberately absent. A test asserts it stays refused for an
-- administrator.
--
-- WHAT THIS DOES NOT CHANGE
--
-- It grants REACH, not AUTHORITY. Every insert still passes through
-- enforce_practitioner_assignable(), which still requires either genuine
-- professional eligibility, or contributor eligibility, or the full
-- testing-mode conjunction — switch ON, practitioner designated test, client
-- designated test, and an authenticated administrator. Consent, eligibility,
-- test-designation and case-access boundaries are all untouched: this
-- migration adds no function, no trigger and no column.

drop policy if exists cpl_admin_all    on public.client_practitioner_links;
drop policy if exists cpl_admin_select on public.client_practitioner_links;
drop policy if exists cpl_admin_insert on public.client_practitioner_links;
drop policy if exists cpl_admin_update on public.client_practitioner_links;

create policy cpl_admin_select
  on public.client_practitioner_links
  for select
  using (public.is_admin());

create policy cpl_admin_insert
  on public.client_practitioner_links
  for insert
  with check (public.is_admin());

create policy cpl_admin_update
  on public.client_practitioner_links
  for update
  using (public.is_admin())
  with check (public.is_admin());

comment on policy cpl_admin_insert on public.client_practitioner_links is
  '0074: lets an authenticated administrator establish a care link. '
  'enforce_practitioner_assignable() still gates every insert, so this grants '
  'no authority the eligibility spine does not independently permit. Without '
  'it the care link is unreachable: the service role fails the trigger (no '
  'auth.uid()) and an admin failed RLS. There is deliberately NO delete '
  'policy — a care link is ended, never removed.';
