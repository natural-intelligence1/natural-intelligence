-- ─── 0078: revoking from PUBLIC does not revoke from anon ────────────────────
--
-- ✔ APPLIED to Production 14 December 2026 as version 20261214161256 (catalogue
--   77 → 78). Verified after application: anon holds EXECUTE on 0 of the 11;
--   authenticated and service_role still hold all 11. DO NOT REAPPLY.
--
-- (Historic note: this file was committed before authorisation.)
--
-- Supabase grants EXECUTE on functions in `public` to the anon, authenticated
-- and service_role ROLES explicitly, not through the PUBLIC pseudo-role. So
--
--     revoke all on function public.f(uuid) from public;
--
-- strips a grant that was never the one doing the work, and leaves anon's
-- grant untouched. 0075 got this right and spells it out in two statements per
-- function. Eleven functions across the schema state the intent to withhold
-- and then do not carry it out. Three of them are mine, from 0077, written
-- after I had already recorded the trap — that is the part with no excuse.
--
-- WHAT IS ACTUALLY EXPOSED. Read against Production, function by function,
-- rather than assumed from the fact that anon holds the grant. "Mentions
-- auth.uid()" is not the same as "refuses when auth.uid() is null", so each
-- was checked for what it does with a null actor:
--
--   REFUSE a null actor already, and are unaffected by anon holding EXECUTE:
--     accept_current_agreement         - no practitioners row for null, RAISEs
--     release_care_plan                - no lead role matches null, RAISEs
--     record_lead_coordination_review  - effective_case_authority says no, RAISEs
--     generate_review_pack_entry       - RAISEs 42501 on a null actor (0077)
--     can_access_case_care_profile     - explicit IF auth.uid() IS NULL, false
--     has_accepted_current_agreement   - joins on auth.uid(), returns false
--     pack_reader_scope                - derives from auth.uid(), returns null
--     withdraw_own_consent             - UPDATE is scoped WHERE profile_id =
--                                        auth.uid(), so a null actor matches no
--                                        row and withdraws nothing. Affects 0.
--
--   GENUINELY LEAK, because they answer purely from their parameters with no
--   actor involved at all:
--     has_practitioner_access_consent(member, practitioner)
--       -> whether that member has consented to that practitioner's access.
--          A consent oracle about a named person.
--     practitioner_has_current_acceptance(practitioner)
--       -> whether that practitioner has signed the current agreement.
--          Professional compliance, not health data.
--     pack_sharing_live(case)                                        [0077]
--       -> whether that client has live de-identified-sharing consent.
--
-- SEVERITY, STATED PLAINLY AND NOT INFLATED. No mutation is reachable. No
-- health data is readable. Each leak is a single boolean, and each needs a v4
-- UUID the caller must already hold; a false answer does not distinguish "no
-- such record" from "record without consent". Measured: 3 cases exist, 1 would
-- return true from pack_sharing_live, and there are 0 review packs. An
-- unguessable identifier is not an access control, which is why this is being
-- closed rather than noted.
--
-- This migration only REVOKES from anon. It grants nothing new, and changes no
-- data, column, policy, trigger or function body. authenticated keeps exactly
-- what it holds today.
--
-- NOT INCLUDED: is_intake_preview_account. A migration file revokes it from
-- public, but no such function exists in Production, and `revoke` on a
-- function that is not there aborts the migration.

revoke execute on function public.accept_current_agreement(uuid) from anon;
revoke execute on function public.can_access_case_care_profile(uuid) from anon;
revoke execute on function public.has_accepted_current_agreement() from anon;
revoke execute on function public.has_practitioner_access_consent(uuid, uuid) from anon;
revoke execute on function public.practitioner_has_current_acceptance(uuid) from anon;
revoke execute on function public.record_lead_coordination_review(uuid, text) from anon;
revoke execute on function public.release_care_plan(uuid) from anon;
revoke execute on function public.withdraw_own_consent(text, uuid) from anon;

-- The three from 0077.
revoke execute on function public.pack_sharing_live(uuid) from anon;
revoke execute on function public.pack_reader_scope(uuid) from anon;
revoke execute on function public.generate_review_pack_entry(uuid, uuid, text[], text[]) from anon;
