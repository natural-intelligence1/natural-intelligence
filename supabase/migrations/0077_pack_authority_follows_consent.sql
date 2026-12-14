-- ─── 0077: a pack is not a permanent key to a record ─────────────────────────
--
-- ✔ APPLIED to Production 14 December 2026 as version 20261214145909
--   (catalogue 76 → 77). Verified after application; see 0078, which closes an
--   anon EXECUTE grant this migration intended to withhold. DO NOT REAPPLY.
--
-- (Historic note, kept because it records the gate this migration passed through.)
-- ⚠ COMMITTED AS A FILE ONLY — NOT YET APPLIED. Applying it is a Production
-- database change and needs explicit Founder authorisation (mission §B3).
--
-- WHY. Migration 0052 removed the practitioner's direct read of intake, BioHub
-- and laboratory records on the condition that a de-identified review pack
-- replace it. 0051 built the pack table. Four things in that design do not
-- hold once packs actually exist:
--
--   1. A pack stays readable after the client withdraws the consent that
--      authorised it. Consent is checked when the pack is GENERATED and never
--      again. A historical pack therefore becomes a permanent access route to
--      a record the client has asked NI to stop sharing. This is the one the
--      brief of 14 December names outright, and it is the reason for this
--      migration.
--
--   2. Every practitioner on a case reads the same pack, so a non-clinical
--      Coach (the 'contributor' role of 0072) is served the clinical record.
--      Filtering that in the application means the clinical content still sits
--      in a row the Coach's own SELECT returns. A scope on the ROW, enforced
--      against the reader's role, means it never does.
--
--   3. review_pack_audit.generated_by is TEXT, written by a service-role
--      caller that supplies whatever actor string it likes. That is the same
--      weakness 0075 fixed on the testing switch and 0076 on case events: a
--      non-null actor identifier is not evidence of authenticated authority.
--
--   4. A pack carries no record of how current it was, so nothing can tell a
--      practitioner that the record moved underneath the pack they are reading.
--
-- WHAT THIS DOES NOT DO. It does not widen practitioner access. Every change
-- here narrows it or records it. The de-identification rule itself is
-- untouched: whether the approved rule releases enough clinical context for a
-- practitioner to work is a clinical question (ledger D10b), and it is not
-- answered in SQL.

-- ═══ 1. Audience scope — a Coach's pack is a different row ══════════════════

alter table public.practitioner_review_packs
  add column if not exists audience_scope text not null default 'clinical';

alter table public.practitioner_review_packs
  drop constraint if exists practitioner_review_packs_audience_scope_check;
alter table public.practitioner_review_packs
  add constraint practitioner_review_packs_audience_scope_check
  check (audience_scope = any (array['clinical','non_clinical']));

comment on column public.practitioner_review_packs.audience_scope is
  'clinical: for lead, care_team and student. non_clinical: for the contributor '
  'Coach of 0072, and carries no clinical content at all. A Coach''s pack is a '
  'separate row, not a filtered view of the clinical one, so clinical content '
  'is never inside a row their SELECT returns.';

-- Versioning is now per audience: a clinical and a non-clinical pack for the
-- same case are both v1, and neither overwrites the other.
alter table public.practitioner_review_packs
  drop constraint if exists practitioner_review_packs_case_id_pack_version_key;
create unique index if not exists practitioner_review_packs_case_scope_version_key
  on public.practitioner_review_packs (case_id, audience_scope, pack_version);

-- ═══ 2. Staleness — a pack says how current it was ══════════════════════════

alter table public.practitioner_review_packs
  add column if not exists source_latest_at  timestamptz,
  add column if not exists source_item_count integer not null default 0;

comment on column public.practitioner_review_packs.source_latest_at is
  'Newest source timestamp the generator saw. A reader compares it with the '
  'record to know whether the record has moved since. Null means the record '
  'held nothing dated — not that the pack is current.';

-- ═══ 3. Attribution must be earned ══════════════════════════════════════════
-- There are no audit rows yet (verified: 0), so the column can take its proper
-- type now rather than carrying a free-text actor forward for ever.

alter table public.review_pack_audit
  add column if not exists generated_by_user uuid references auth.users(id);

comment on column public.review_pack_audit.generated_by_user is
  'The authenticated administrator who generated the pack, derived from '
  'auth.uid() inside generate_review_pack_entry — never supplied by the '
  'caller. generated_by (text) is retained for the migration owner''s own '
  'maintenance writes and for history; it is not evidence of authority.';

-- ═══ 4. Reading a pack requires live consent and the matching role ══════════
--
-- The predicate has four parts, and all four must hold at the moment of the
-- read, not at the moment of generation:
--
--   a. the reader holds an ACTIVE work item or an un-ended team role on the case
--   b. the reader's role matches the pack's audience scope
--   c. the client has an ACTIVE de-identified-synopsis-sharing consent
--   d. no restriction, erasure or withdrawal covering that sharing is on file
--
-- (c) and (d) are what stop a historical pack being a permanent access route.

create or replace function public.pack_sharing_live(p_case_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.client_cases cc
    join public.consent_records cr on cr.profile_id = cc.client_id
    where cc.id = p_case_id
      and cr.consent_type = 'deidentified_synopsis_sharing'
      and cr.consented is true
      and cr.withdrawn_at is null
  )
  and not exists (
    select 1
    from public.client_cases cc
    join public.client_rights_requests rr on rr.member_id = cc.client_id
    where cc.id = p_case_id
      and rr.status in ('new','acknowledged','in_progress','fulfilled')
      and (
        -- isGlobalRestrictionRow: a restriction or erasure blocks everything,
        -- and so does a consent_withdrawal naming no purpose, or naming the
        -- foundational data_processing consent.
        rr.request_type in ('restriction','erasure')
        or (rr.request_type = 'consent_withdrawal'
            and (rr.consent_type is null or rr.consent_type = 'data_processing'))
        -- hasPurposeWithdrawal: a withdrawal naming this purpose exactly.
        or (rr.request_type = 'consent_withdrawal'
            and rr.consent_type = 'deidentified_synopsis_sharing')
      )
  );
$$;

comment on function public.pack_sharing_live(uuid) is
  'True only while the client has a live de-identified-synopsis-sharing consent '
  'and no open restriction, erasure or withdrawal covering it. Fail-closed by '
  'construction: a case with no consent row returns false. Used in the pack '
  'SELECT policy so that withdrawing consent revokes every pack at once, '
  'including historical versions.';

revoke all on function public.pack_sharing_live(uuid) from public;
grant execute on function public.pack_sharing_live(uuid) to authenticated;

-- The reader's own role on this case, clinical or not. Null when they hold
-- neither active work nor an un-ended team role.
create or replace function public.pack_reader_scope(p_case_id uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when exists (
      select 1 from public.case_team_roles ctr
      where ctr.case_id = p_case_id
        and ctr.practitioner_id = auth.uid()
        and ctr.ended_at is null
        and ctr.team_role = 'contributor'
    ) then 'non_clinical'
    when exists (
      select 1 from public.case_team_roles ctr
      where ctr.case_id = p_case_id
        and ctr.practitioner_id = auth.uid()
        and ctr.ended_at is null
        and ctr.team_role in ('lead','care_team','student')
    ) then 'clinical'
    when exists (
      select 1 from public.case_practitioner_work cpw
      where cpw.case_id = p_case_id
        and cpw.practitioner_id = auth.uid()
        and cpw.status in ('assigned','in_review','escalated')
    ) then 'clinical'
    else null
  end;
$$;

comment on function public.pack_reader_scope(uuid) is
  'The audience scope the caller may read on this case: non_clinical for a '
  'contributor Coach, clinical for lead/care_team/student or an active work '
  'item, null for anyone else. A contributor who ALSO holds a clinical role '
  'resolves to non_clinical deliberately — the narrower scope wins, and a '
  'Coach is never widened by an assignment somebody else made.';

revoke all on function public.pack_reader_scope(uuid) from public;
grant execute on function public.pack_reader_scope(uuid) to authenticated;

drop policy if exists "Practitioners read packs for their work" on public.practitioner_review_packs;
create policy "Practitioners read packs for their work"
  on public.practitioner_review_packs for select to authenticated
  using (
    public.pack_reader_scope(case_id) = audience_scope
    and public.pack_sharing_live(case_id)
  );

-- ═══ 5. One authenticated write path for the audit row ══════════════════════
-- The pack itself is still built and inserted by the service role, because
-- building it requires the one authorised identified read. The AUDIT row —
-- the thing that says who did it — is written through here, as the
-- administrator, so the actor cannot be supplied by the caller.

create or replace function public.generate_review_pack_entry(
  p_pack_id            uuid,
  p_source_intake_id   uuid,
  p_suppressed_fields  text[],
  p_transformed_fields text[]
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'generate_review_pack_entry: no authenticated actor. A '
      'service-role caller cannot attribute a pack to an administrator.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles p where p.id = v_actor and p.role = 'admin'
  ) then
    raise exception 'generate_review_pack_entry: % is not an administrator.', v_actor
      using errcode = '42501';
  end if;

  if not exists (select 1 from public.practitioner_review_packs where id = p_pack_id) then
    raise exception 'generate_review_pack_entry: pack % does not exist.', p_pack_id
      using errcode = '23503';
  end if;

  insert into public.review_pack_audit (
    pack_id, source_intake_id, suppressed_fields, transformed_fields,
    generated_by, generated_by_user
  )
  values (
    p_pack_id, p_source_intake_id,
    coalesce(p_suppressed_fields, '{}'), coalesce(p_transformed_fields, '{}'),
    v_actor::text, v_actor
  )
  on conflict (pack_id) do nothing;

  return p_pack_id;
end;
$$;

comment on function public.generate_review_pack_entry(uuid, uuid, text[], text[]) is
  'Records who generated a pack, with the actor taken from auth.uid() and '
  'verified as an administrator. A service-role caller reaches the raise, not '
  'the insert: naming an actor is not the same as being one. Same rule as 0075 '
  'on the testing switch and 0076 on case events.';

revoke all on function public.generate_review_pack_entry(uuid, uuid, text[], text[]) from public;
grant execute on function public.generate_review_pack_entry(uuid, uuid, text[], text[]) to authenticated;
