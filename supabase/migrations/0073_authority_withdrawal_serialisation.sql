-- ─── 0073: authority withdrawal must serialise against signing ──────────────
--
-- WHY THIS EXISTS
--
-- WP3 §13 required multi-connection concurrency verification on a real
-- PostgreSQL server. That verification was carried out on PostgreSQL 17.6
-- (matching Production) with two genuinely independent connections, and it
-- FAILED four of the eight mandatory scenarios:
--
--   B. Signing versus active case-role removal            FAIL
--   E. Ordinary authorised signing versus role removal    FAIL
--   G. Signing versus applicable consent withdrawal       FAIL
--   H. Signing versus professional eligibility change     FAIL
--
-- All four share one root cause.
--
-- sign_case_taking_session() takes lock_testing_authority() then
-- lock_case(), and re-reads authority under them. That design is sound, but
-- it only works if the paths that WITHDRAW authority take the same locks.
-- Four of them did not, so nothing ordered the two transactions at all. The
-- observed failure, reproduced every run:
--
--   S2: BEGIN; end the signer's active case role;        -- uncommitted
--   S1: select sign_case_taking_session(...)             -- does NOT block
--   S1: reads authority — cannot see S2's uncommitted row under READ
--       COMMITTED — finds the role present, and SIGNS.
--   S2: COMMIT.
--
-- Result: a stored clinical signature resting on a case role that was being
-- removed, with no serialisation point between them. Scenarios A, C, D and F
-- passed precisely because their withdrawal paths DO take the locks, which is
-- what makes the diagnosis certain rather than probable.
--
-- WHAT THIS MIGRATION CHANGES
--
-- It adds the missing lock acquisitions. It changes no rule, no eligibility
-- logic, no permission and no data. Every statement is idempotent, and the
-- lock order is the documented one everywhere: GLOBAL first, then case.
--
--   1. enforce_case_team_role_rules() — take the locks BEFORE the early
--      return that lets a role be ended. (Fixes B and E.)
--   2. consent_records — a lock trigger on practitioner-access consent.
--      (Fixes G.)
--   3. practitioners — a lock trigger when an eligibility-bearing column
--      changes. (Fixes H.)
--   4. practitioner_scope — the same, since scope feeds eligibility.
--
-- WHY THE GLOBAL LOCK IS SUFFICIENT
--
-- The signer takes lock_testing_authority() FIRST. Any writer that takes that
-- same lock is therefore ordered against every signer, whichever case it
-- concerns. Consent, practitioner eligibility and scope are not case-scoped,
-- so the global lock is the correct and only one available. Case-team role
-- changes additionally take lock_case(), matching the existing branch.
--
-- CONTENTION
--
-- These locks are transaction-scoped advisory locks held only for the
-- remainder of the writing transaction. They serialise administrative
-- authority changes against each other and against signing. At NI's scale
-- that cost is immaterial, and correctness of a clinical signature is not a
-- throughput trade worth making.

-- No explicit BEGIN/COMMIT: 0071 and 0072 carry none either, because the
-- migration runner supplies the transaction. Nesting one here would fail.
-- ── 1. Ending a case-team role (fixes B and E) ──────────────────────────────
--
-- Only ONE line moves: the lock acquisition is hoisted above the early return
-- for `ended_at IS NOT NULL`. Ending remains "always allowed" — this does not
-- gate it, it orders it. The rest of the body is reproduced verbatim from
-- 0071 so the change is reviewable as a whole function.

create or replace function public.enforce_case_team_role_rules()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
DECLARE
  v_category TEXT;
  v_eligible BOOLEAN;
  v_reasons  TEXT[];
  v_actor    UUID := auth.uid();
  v_elig     RECORD;
  v_switch   BOOLEAN;
  v_p_test   BOOLEAN;
  v_c_test   BOOLEAN;
  v_allowed  BOOLEAN := FALSE;
BEGIN
  -- 0073: taken FIRST, for every insert and update, including an end.
  -- Previously these were acquired only on the assignment path, so ending a
  -- role raced freely against sign_case_taking_session().
  PERFORM public.lock_testing_authority();
  PERFORM public.lock_case(NEW.case_id);

  IF NEW.ended_at IS NOT NULL THEN RETURN NEW; END IF; -- ending is always allowed

  SELECT e.eligible, e.blockers INTO v_eligible, v_reasons
    FROM public.practitioner_eligibility(NEW.practitioner_id, NEW.team_role) e;

  IF v_eligible IS NOT TRUE THEN
    -- A Founder-authorised test assignment. An ADMIN must be making it: there
    -- is deliberately no service-role path, because an unrestricted
    -- administrative bypass is exactly what this must not become.
    SELECT t.enabled INTO v_switch FROM public.testing_mode t;
    SELECT p.is_test_data INTO v_p_test FROM public.profiles p WHERE p.id = NEW.practitioner_id;
    SELECT c.is_test_data INTO v_c_test FROM public.client_cases c WHERE c.id = NEW.case_id;

    IF coalesce(v_switch, false)
       AND coalesce(v_p_test, false)
       AND coalesce(v_c_test, false)
       AND v_actor IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_actor AND p.role = 'admin')
    THEN
      -- Only absent evidence may be set aside, even here.
      SELECT * INTO v_elig
        FROM public.effective_eligibility(NEW.practitioner_id, NEW.case_id, NEW.team_role);
      v_allowed := v_elig.effective_eligible;
    END IF;

    IF NOT v_allowed THEN
      RAISE EXCEPTION 'care team: practitioner not assignable as %: %', NEW.team_role, array_to_string(v_reasons, ', ')
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- Governance rules below are NEVER relaxed by testing mode.
  IF NEW.team_role = 'lead' THEN
    SELECT category INTO v_category FROM public.practitioners WHERE id = NEW.practitioner_id;
    IF v_category = 'ni_verified_practitioner' THEN
      RAISE EXCEPTION 'care team: an NI Verified Practitioner (Category 3) cannot be the sole Lead Responsible Practitioner'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NEW.team_role = 'student' THEN
    IF NEW.supervisor_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.case_team_roles s
       WHERE s.case_id = NEW.case_id
         AND s.practitioner_id = NEW.supervisor_id
         AND s.team_role <> 'student'
         AND s.ended_at IS NULL
    ) THEN
      RAISE EXCEPTION 'care team: a Student Practitioner requires a named supervisor holding an active role on the same case'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ── 2. The shared lock trigger for authority-bearing records ────────────────
--
-- Deliberately does nothing but take the global lock. It decides nothing,
-- refuses nothing and reads nothing: its entire purpose is to place the
-- writing transaction in the same queue the signer waits in.

create or replace function public.lock_authority_on_change()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  perform public.lock_testing_authority();
  -- BEFORE trigger on INSERT/UPDATE returns NEW; on DELETE, OLD.
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

comment on function public.lock_authority_on_change() is
  '0073: orders an authority-withdrawing write against sign_case_taking_session(), '
  'which takes lock_testing_authority() before re-reading authority. Changes nothing else.';

-- ── 3. Consent withdrawal (fixes G) ─────────────────────────────────────────
--
-- Scoped to practitioner-access consent by a WHEN clause, so ordinary
-- marketing or terms consent writes are untouched. INSERT/UPDATE and DELETE
-- are separate triggers because a WHEN clause cannot reference NEW on a
-- delete, nor OLD on an insert.

drop trigger if exists trg_consent_authority_lock on public.consent_records;
create trigger trg_consent_authority_lock
  before insert or update on public.consent_records
  for each row
  when (new.consent_type = 'practitioner_access')
  execute function public.lock_authority_on_change();

drop trigger if exists trg_consent_authority_lock_del on public.consent_records;
create trigger trg_consent_authority_lock_del
  before delete on public.consent_records
  for each row
  when (old.consent_type = 'practitioner_access')
  execute function public.lock_authority_on_change();

-- ── 4. Professional eligibility change (fixes H) ────────────────────────────
--
-- The WHEN clause lists exactly the columns practitioner_eligibility() reads.
-- A write that touches none of them — a bio, a website URL, a display order —
-- takes no lock and is unaffected.

drop trigger if exists trg_practitioner_authority_lock on public.practitioners;
create trigger trg_practitioner_authority_lock
  before update on public.practitioners
  for each row
  when (
       old.category                        is distinct from new.category
    or old.status                          is distinct from new.status
    or old.is_active                       is distinct from new.is_active
    or old.dbs_status                      is distinct from new.dbs_status
    or old.registration_status             is distinct from new.registration_status
    or old.credentials_verification_status is distinct from new.credentials_verification_status
    or old.scope_status                    is distinct from new.scope_status
    or old.indemnity_required              is distinct from new.indemnity_required
    or old.insurance_expiry                is distinct from new.insurance_expiry
    or old.insurance_provider              is distinct from new.insurance_provider
    or old.is_test_data                    is distinct from new.is_test_data
  )
  execute function public.lock_authority_on_change();

-- Scope feeds eligibility for both clinical roles and the non-clinical Coach,
-- so any change to it is an authority change.
drop trigger if exists trg_scope_authority_lock on public.practitioner_scope;
create trigger trg_scope_authority_lock
  before insert or update or delete on public.practitioner_scope
  for each row
  execute function public.lock_authority_on_change();

