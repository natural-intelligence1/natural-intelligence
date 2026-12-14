-- ─── 0080: the Lead may write the Protocol they are trusted to sign ─────────
--
-- NOT APPLIED. Written and proven locally; awaiting Founder authorisation.
--
-- WHY THIS EXISTS. 0079 landed the clinical content model — protocol_version_items,
-- per-version immutability, DailyPath lineage — and fixed the signing trigger so a
-- service-role caller cannot manufacture a signature. What 0079 did NOT land is the
-- authority to write any of it. The live policies on member_protocols are:
--
--     Admins view all member protocols              ALL      admin
--     Members manage own protocols                  ALL      member_id = auth.uid()
--     Practitioners can view assigned member …      SELECT   assigned_by = auth.uid()
--
-- and on protocol_version_items practitioners likewise hold SELECT only. So a Lead
-- Responsible Practitioner cannot create, revise or sign a Protocol at all, and the
-- signing trigger has been guarding a door nobody can reach. This migration opens
-- that door to exactly one role, and closes a second one that should never have been
-- as wide as it is.
--
-- SCOPE. Deliberately narrow:
--   1. INSERT and UPDATE on member_protocols for the case's ACTIVE LEAD only.
--   2. INSERT, UPDATE and DELETE on protocol_version_items for the same Lead, and
--      only against an UNSIGNED version.
--   3. The members' own FOR ALL policy is split, so a client can no longer write to
--      a case-linked clinical Protocol through the API.
--
-- WHAT IT DOES NOT DO. No new signing mechanism — signing stays the single canonical
-- path the 0079 trigger guards, and this migration does not touch that trigger. No
-- widening for care_team, student or the non-clinical contributor: drafting authority
-- belongs to the Lead, and the others keep the read access 0079 gave them. No DELETE
-- on member_protocols — a Protocol is superseded, never removed.

-- ── 1. One definition of "the active Lead, still eligible" ───────────────────
--
-- SECURITY DEFINER because the policies below must read case_team_roles, which
-- carries its own RLS; a policy that reads a policied table recurses. STABLE so the
-- planner may call it once per statement rather than once per row.
--
-- This is the SAME pair of conditions the 0079 signing trigger applies — an active
-- lead row, AND practitioner_eligibility(uid,'lead').eligible. Drafting and signing
-- must not be able to drift apart: a practitioner who may draft a Protocol is one
-- who could sign it, and eligibility is checked at both points because it can lapse
-- between drafting and signature.

create or replace function public.is_active_case_lead(p_case_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_eligible boolean;
begin
  if auth.uid() is null or p_case_id is null then
    return false;
  end if;

  if not exists (
    select 1 from public.case_team_roles
     where case_id = p_case_id
       and practitioner_id = auth.uid()
       and team_role = 'lead'
       and ended_at is null
  ) then
    return false;
  end if;

  select e.eligible into v_eligible
    from public.practitioner_eligibility(auth.uid(), 'lead') e;

  return v_eligible is true;
end $fn$;

comment on function public.is_active_case_lead(uuid) is
  '0080: true when the caller is the case''s active Lead AND still passes lead '
  'eligibility — the same pair the 0079 signing trigger applies, so drafting '
  'authority and signing authority cannot drift apart. Returns false for an '
  'unauthenticated caller rather than raising, because an RLS policy asks a '
  'question and a false answer is the refusal.';

-- 0078 revoked anon EXECUTE across the security-definer functions; a new one does
-- not get to reintroduce the gap.
revoke execute on function public.is_active_case_lead(uuid) from public;
revoke execute on function public.is_active_case_lead(uuid) from anon;
grant  execute on function public.is_active_case_lead(uuid) to authenticated;

-- ── 2. The Lead may draft and revise a case Protocol ────────────────────────
--
-- Operation-specific, not FOR ALL: the Lead's read access already exists, and a
-- policy that grants more than the operation needs is how the care-link review in
-- 0074 went wrong.

create policy "Lead practitioners draft case protocols"
  on public.member_protocols for insert to authenticated
  with check (
    case_id is not null
    and signed_at is null
    and signed_by is null
    and public.is_active_case_lead(case_id)
  );

-- NOTE ON THE UPDATE PAIR, which is the subtle part.
--
-- `using` constrains the row AS IT STANDS: signed_at is null, so an already-signed
-- version can never be reached by this policy — a signed Protocol is amended by
-- superseding it, not by editing it.
--
-- `with check` constrains the row AS IT WILL BE, and deliberately does NOT require
-- signed_at to stay null, because SIGNING IS ITSELF AN UPDATE. RLS decides whether
-- the Lead may reach the row; the 0079 trigger decides whether this particular write
-- may set a signature, and that division is why no new signing path appears here.

create policy "Lead practitioners revise unsigned case protocols"
  on public.member_protocols for update to authenticated
  using (
    case_id is not null
    and signed_at is null
    and public.is_active_case_lead(case_id)
  )
  with check (
    case_id is not null
    and public.is_active_case_lead(case_id)
  );

-- ── 3. The Lead may compose the items of an unsigned version ────────────────
--
-- DELETE is needed here and nowhere else: a draft item is removed while drafting.
-- It is safe because 0079's trg_signed_protocol_items_immutability already refuses
-- any delete against a signed version, so these policies and that trigger agree.

create policy "Lead practitioners add items to an unsigned version"
  on public.protocol_version_items for insert to authenticated
  with check (exists (
    select 1 from public.member_protocols mp
     where mp.id = protocol_version_items.protocol_id
       and mp.signed_at is null
       and public.is_active_case_lead(mp.case_id)
  ));

create policy "Lead practitioners revise items of an unsigned version"
  on public.protocol_version_items for update to authenticated
  using (exists (
    select 1 from public.member_protocols mp
     where mp.id = protocol_version_items.protocol_id
       and mp.signed_at is null
       and public.is_active_case_lead(mp.case_id)
  ))
  with check (exists (
    select 1 from public.member_protocols mp
     where mp.id = protocol_version_items.protocol_id
       and mp.signed_at is null
       and public.is_active_case_lead(mp.case_id)
  ));

create policy "Lead practitioners remove items of an unsigned version"
  on public.protocol_version_items for delete to authenticated
  using (exists (
    select 1 from public.member_protocols mp
     where mp.id = protocol_version_items.protocol_id
       and mp.signed_at is null
       and public.is_active_case_lead(mp.case_id)
  ));

-- ── 4. A client may no longer write to their clinical Protocol ──────────────
--
-- THIS IS A SECURITY FIX, and the database half of a defect already fixed in the
-- client application today.
--
-- `Members manage own protocols` is FOR ALL with `member_id = auth.uid()`. Two
-- different things live in this table: a client-chosen template programme (case_id
-- null) and a practitioner's clinical Protocol (case-linked, versioned, signed). The
-- FOR ALL policy does not distinguish them, so an authenticated client could call
-- PostgREST directly and update their own SIGNED clinical Protocol — its status, at
-- least, since 0059's immutability trigger freezes name, template_id, member_id,
-- case_id, version, signed_by, signed_at, started_at, ends_at, notes and supersedes,
-- but NOT status.
--
-- The DailyPath controls were additionally scoped by member_id alone in application
-- code, so "start a programme" would have archived a signed care plan. That is fixed
-- in apps/web; this closes the same hole at the table, for a caller who bypasses the
-- application entirely.
--
-- READ is unchanged and deliberately so: a client must be able to see the care plan
-- written for them. Only writing is narrowed.

drop policy if exists "Members manage own protocols" on public.member_protocols;

create policy "Members read their own protocols"
  on public.member_protocols for select to authenticated
  using (member_id = auth.uid());

create policy "Members start their own self-serve programmes"
  on public.member_protocols for insert to authenticated
  with check (member_id = auth.uid() and case_id is null);

create policy "Members manage their own self-serve programmes"
  on public.member_protocols for update to authenticated
  using (member_id = auth.uid() and case_id is null)
  with check (member_id = auth.uid() and case_id is null);

create policy "Members remove their own self-serve programmes"
  on public.member_protocols for delete to authenticated
  using (member_id = auth.uid() and case_id is null);
