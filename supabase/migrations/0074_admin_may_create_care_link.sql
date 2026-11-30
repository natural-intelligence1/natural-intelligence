-- ─── 0074: an administrator may create a care link ──────────────────────────
--
-- NOT APPLIED. Written and proven, awaiting Founder authorisation of the
-- migration number and scope.
--
-- WHY THIS EXISTS
--
-- The WP3 Production test-cast architecture check found a deadlock. Creating
-- the care link that every clinical authority path requires is impossible for
-- anybody:
--
--   · AS THE SERVICE ROLE   RLS allows the insert (cpl_service_all), but
--                           enforce_practitioner_assignable() grants the
--                           test path only when
--                               v_actor IS NOT NULL AND <v_actor is admin>
--                           and auth.uid() is NULL for the service role, so
--                           the trigger refuses.
--
--   · AS AN ADMINISTRATOR   the trigger would pass — auth.uid() is a real
--                           admin — but client_practitioner_links carries no
--                           admin policy at all, so RLS refuses the insert.
--
-- Each layer is individually correct and together they admit nobody. The
-- consequence is concrete: effective_case_authority() refuses with
-- `no_care_link` without that row, so a designated test practitioner can
-- never reach a signable state and the WP3 walkthrough cannot run.
--
-- WHAT THIS CHANGES
--
-- One RLS policy, structurally identical to the one `case_team_roles` already
-- carries ("Admin manage case team roles" FOR ALL USING (is_admin())), which
-- is the policy that makes assignment work today. It grants nothing the
-- eligibility spine does not independently check: every insert still passes
-- through enforce_practitioner_assignable(), which still requires either
-- genuine professional eligibility, or contributor eligibility, or the full
-- testing-mode conjunction — switch ON, practitioner designated test, client
-- designated test, and an authenticated administrator.
--
-- So this does not widen authority. It makes the authority that 0071 and 0072
-- already describe reachable by the person they describe it for.
--
-- WHAT IT DELIBERATELY DOES NOT CHANGE
--
-- It does not touch the service-role policy, the trigger, or any eligibility
-- rule. It does not address the separate finding that
-- guard_profile_test_designation() and guard_case_test_designation() skip
-- their administrator check when auth.uid() is NULL — that one needs a survey
-- of every service-role caller that writes is_test_data before it is safe to
-- tighten, and it belongs in its own migration.

drop policy if exists cpl_admin_all on public.client_practitioner_links;

create policy cpl_admin_all
  on public.client_practitioner_links
  for all
  using (public.is_admin())
  with check (public.is_admin());

comment on policy cpl_admin_all on public.client_practitioner_links is
  '0074: lets an authenticated administrator create and end a care link. '
  'enforce_practitioner_assignable() still gates every insert, so this grants '
  'no authority the eligibility spine does not independently permit. Without '
  'it the care link is unreachable: the service role fails the trigger (no '
  'auth.uid()) and an admin failed RLS.';
