-- ─── 0081: a signed Protocol's status is clinical, so only a clinician moves it ─
--
-- APPLIED to Production 2026-12-17 as 20261217191041. Catalogue 80 -> 81.
-- Verified after application: status, assigned_by and rootfinder_session_id all
-- named in the guard; the Lead lifecycle policy present as UPDATE to
-- authenticated; three triggers still on member_protocols (the fourth is on
-- member_protocol_items, a different table); 0 protocol rows, unchanged.
--
-- 0080 made the Lead the only author of a case Protocol and shut the client out
-- of case-linked clinical plans. Reading the four triggers afterwards showed
-- that signed-record protection does not rest on RLS alone — deletion, and every
-- clinical column, are frozen by triggers:
--
--     trg_forbid_signed_protocol_delete        BEFORE DELETE
--     trg_protocol_signature_authority         BEFORE INSERT OR UPDATE
--     trg_signed_protocol_immutability         BEFORE UPDATE
--     trg_signed_protocol_items_immutability   BEFORE INSERT OR DELETE OR UPDATE
--
-- — with one exception. `status` appears in none of them. `select position
-- ('status' in prosrc) > 0` is false for all three functions, and
-- `member_protocols_status_check` permits active / paused / completed /
-- archived. So archival of a signed care plan rested on RLS alone, and
-- service_role bypasses RLS. An application bug, or a compromised service key,
-- could retire a practitioner's signed Protocol and nothing in the database
-- would object.
--
-- Two other columns were also missing from the frozen set: `assigned_by` and
-- `rootfinder_session_id`. Both are reassignment vectors on a signed record, and
-- the brief asks for signed clinical content to be protected against
-- unauthorised reassignment, so both join the frozen set here.
--
-- The brief also asks that legitimate lifecycle change stay possible. It was
-- not. 0080's revise policy carries `using (signed_at is null)`, so after
-- signing no authenticated caller could touch the row at all — pausing or
-- completing a course of care, which is a clinical act and the Lead's to make,
-- had no path. This migration opens that one path, narrowly, and closes the
-- service-role one.
--
-- WHAT THIS DELIBERATELY DOES NOT DO
--
--   · It does not create a second authority mechanism. The caller test is the
--     one 0075 established and 0076 reused: an authenticated actor is checked
--     for authority; a service-role caller with no uid is refused outright,
--     because with no uid there is nothing to check a claim against; a caller
--     with neither a uid nor a role claim is a migration running as the table
--     owner and is let through, so ordinary maintenance still works.
--   · It does not make amendment impossible. Amendment was never a status
--     change: it is a new version that `supersedes` the old one, and the items
--     trigger already stops an item moving between versions.
--   · It touches no existing row. There are 0 protocols in Production.
--
-- DESTRUCTIVE STATEMENT CENSUS
--   create or replace function   1  (extends the existing guard; no new mechanism)
--   create policy                1
--   drop / delete / truncate     0
--   alter column / alter table   0
--   unrestricted update          0

-- ─── 1. the guard, extended ───────────────────────────────────────────────────

create or replace function public.enforce_signed_protocol_immutability()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_actor uuid := auth.uid();
begin
  if old.signed_at is null then
    return new;
  end if;

  -- The clinical content of a signed version. Unchanged from before, plus
  -- assigned_by and rootfinder_session_id, which were reassignment vectors.
  if new.name                  is distinct from old.name
     or new.template_id        is distinct from old.template_id
     or new.member_id          is distinct from old.member_id
     or new.case_id            is distinct from old.case_id
     or new.version            is distinct from old.version
     or new.signed_by          is distinct from old.signed_by
     or new.signed_at          is distinct from old.signed_at
     or new.started_at         is distinct from old.started_at
     or new.ends_at            is distinct from old.ends_at
     or new.notes              is distinct from old.notes
     or new.supersedes         is distinct from old.supersedes
     or new.assigned_by        is distinct from old.assigned_by
     or new.rootfinder_session_id is distinct from old.rootfinder_session_id
  then
    raise exception
      'Protocol % is signed (v%). A signed version cannot be edited in place — create a revision instead.',
      old.id, old.version using errcode = 'check_violation';
  end if;

  -- The lifecycle. Pausing, completing or withdrawing a signed care plan is a
  -- clinical decision, so it needs a clinician behind it.
  if new.status is distinct from old.status then
    if v_actor is not null then
      if new.case_id is null or not public.is_active_case_lead(new.case_id) then
        raise exception
          'Protocol %: only the active Lead practitioner for this case may change the status of a signed Protocol.',
          old.id using errcode = 'insufficient_privilege';
      end if;
    elsif auth.role() = 'service_role' then
      -- The 0075 rule. No uid means no claim to check, so the claim is not
      -- accepted at all — not even a plausible-looking one.
      raise exception
        'Protocol %: a service-role caller may not change the status of a signed Protocol.',
        old.id using errcode = 'insufficient_privilege';
    end if;
    -- Falling through here means no uid and no role claim: a migration running
    -- as the table owner. Maintenance stays possible.
  end if;

  return new;
end $function$;

comment on function public.enforce_signed_protocol_immutability() is
  'Freezes the clinical content of a signed Protocol, and requires the active '
  'Lead practitioner behind any change to its lifecycle status. Before 0081 the '
  'status column was named in no trigger at all, so archival of a signed care '
  'plan rested on RLS alone and a service-role caller could retire one. The '
  'caller test is 0075''s: authenticated actors are checked, a service-role '
  'caller with no uid is refused, a migration running as the table owner passes.';

-- ─── 2. the one authenticated path ────────────────────────────────────────────
--
-- Without this the guard above would have nothing to permit: 0080's revise
-- policy stops at the signature, so no authenticated caller could reach a signed
-- row. This grants the row to the active Lead; the guard decides which columns.
-- Defence in depth, not duplication — the policy cannot narrow columns and the
-- trigger cannot see case team membership cheaply at the row-selection stage.

create policy "Lead practitioners move a signed protocol through its lifecycle"
  on public.member_protocols
  for update
  to authenticated
  using (
    signed_at is not null
    and case_id is not null
    and public.is_active_case_lead(case_id)
  )
  with check (
    signed_at is not null
    and case_id is not null
    and public.is_active_case_lead(case_id)
  );
