-- ─── 0082: consent alone is not authority to collect ────────────────────────
--
-- PREPARED, NOT APPLIED.
--
-- The audit behind Part D1 found that an authenticated user can write straight
-- into the intake tables, because the only thing standing between them and a
-- clinical record is `member_id = auth.uid()`. Owning the row is the whole
-- test. The application's collection restrictions live in application code and
-- a PostgREST call does not run application code.
--
-- D1 is explicit that consent is not the fix either: "An ordinary free account
-- must not gain authority to collect genuine clinical data simply by creating
-- a consent record." A free account can insert its own consent row — there is a
-- policy for exactly that — so a consent-only gate is a gate that opens itself.
--
-- So the condition is the combination D1 asks for:
--
--   authenticated identity   auth.uid() is not null
--   record ownership         auth.uid() = the row's member
--   appropriate consent      a recorded, unwithdrawn consent for that member
--   activation state         genuine collection switched on, OR the member is
--                            a designated test identity
--
-- ─── What this does NOT gate, deliberately ─────────────────────────────────
--
-- READING and DELETING your own clinical record stay on ownership alone.
--
-- The existing policies are `for all`, so gating them wholesale would have put
-- a switch between a person and their own health data — unable to read it,
-- unable to erase it, because an administrator had not flipped a flag. That
-- inverts the point of the gate. A person's right to see and to erase what is
-- held about them does not wait on NI's activation state.
--
-- Only WRITING new clinical content is gated. Each `for all` policy is replaced
-- by four, so the distinction is visible in the catalogue rather than implied.
--
-- ─── The blast radius, measured before writing this ────────────────────────
--
-- Every clinical row in Production belongs to a TEST identity, and every owner
-- has unwithdrawn consent:
--
--   intake_answers    90 rows   90 test   0 genuine   90 consented
--   intake_responses   4 rows    4 test   0 genuine    4 consented
--   intake_sessions    6 rows    6 test   0 genuine    6 consented
--   lab_reports        1 row     1 test   0 genuine    1 consented
--
-- Test identities keep writing, so the Founder's walkthroughs are untouched.
-- There are no genuine clinical records to break. What changes is the future:
-- a genuine account cannot begin collecting until the switch is turned on.
--
-- Existing records are not read, altered or deleted by this migration.

-- ─── 1. The activation state, on the switch that already exists ────────────
--
-- testing_mode is the one authority switch, with its own advisory lock and its
-- own authenticated setter from 0075. Genuine collection joins it rather than
-- arriving as a second mechanism with its own table and its own locking.

alter table public.testing_mode
  add column if not exists genuine_collection_allowed boolean not null default false;

comment on column public.testing_mode.genuine_collection_allowed is
  'Whether a GENUINE (non-test) identity may have clinical data collected. '
  'Default false: this is a gate, and a gate that ships open is decoration. '
  'Deliberately independent of activation_allowed, which holds TESTING mode — '
  'conflating them would mean opening the testing hold in order to see a real '
  'client, which is backwards. Set it through set_genuine_collection().';

-- ─── 2. The condition itself ───────────────────────────────────────────────
--
-- SECURITY DEFINER because a member cannot read testing_mode or another row of
-- profiles, and a policy that errors is not a policy that refuses. STABLE so
-- the planner may call it once per statement rather than once per row.

create or replace function public.may_collect_clinical_data(p_member uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select
    -- authenticated identity, and the row is the caller's own
    auth.uid() is not null
    and auth.uid() = p_member

    -- appropriate consent: recorded, and not withdrawn
    and exists (
      select 1
      from public.consent_records c
      where c.profile_id = p_member
        and c.withdrawn_at is null
    )

    -- activation state. A designated test identity is synthetic by definition,
    -- so the genuine switch does not apply to it; its designation is the
    -- control, and 0075 already protects that designation from being changed
    -- by anyone who feels like it. A genuine identity needs the switch.
    and (
      exists (
        select 1 from public.profiles p
        where p.id = p_member and p.is_test_data
      )
      or exists (
        select 1 from public.testing_mode t
        where t.genuine_collection_allowed
      )
    )
$$;

comment on function public.may_collect_clinical_data(uuid) is
  'The D1 condition for writing clinical data: authenticated identity, record '
  'ownership, recorded unwithdrawn consent, and either a designated test '
  'identity or genuine collection switched on. Governs writes only — reading '
  'and erasing your own record stay on ownership alone.';

-- Same two-route lesson as 0084: a privilege can arrive through PUBLIC and
-- through Supabase's own default grant, and revoking one leaves the other.
revoke execute on function public.may_collect_clinical_data(uuid) from public;
revoke execute on function public.may_collect_clinical_data(uuid) from anon;
grant execute on function public.may_collect_clinical_data(uuid) to authenticated, service_role;

-- ─── 3. The four clinical write surfaces ───────────────────────────────────
--
-- Each `for all` policy becomes four, so that read, write and erase are
-- governed separately and visibly. The service-role policies are untouched:
-- the application is an authorised collection pathway and keeps working.

-- intake_responses
drop policy if exists "Members manage own intake" on public.intake_responses;

create policy "Members read own intake"
  on public.intake_responses for select to authenticated
  using (member_id = auth.uid());

create policy "Members erase own intake"
  on public.intake_responses for delete to authenticated
  using (member_id = auth.uid());

create policy "Members record own intake when collection is authorised"
  on public.intake_responses for insert to authenticated
  with check (public.may_collect_clinical_data(member_id));

create policy "Members amend own intake when collection is authorised"
  on public.intake_responses for update to authenticated
  using (member_id = auth.uid())
  with check (public.may_collect_clinical_data(member_id));

-- intake_answers
drop policy if exists "Members manage own intake answers" on public.intake_answers;

create policy "Members read own intake answers"
  on public.intake_answers for select to authenticated
  using (member_id = auth.uid());

create policy "Members erase own intake answers"
  on public.intake_answers for delete to authenticated
  using (member_id = auth.uid());

create policy "Members record own answers when collection is authorised"
  on public.intake_answers for insert to authenticated
  with check (public.may_collect_clinical_data(member_id));

create policy "Members amend own answers when collection is authorised"
  on public.intake_answers for update to authenticated
  using (member_id = auth.uid())
  with check (public.may_collect_clinical_data(member_id));

-- intake_sessions
drop policy if exists "Members manage own intake sessions" on public.intake_sessions;

create policy "Members read own intake sessions"
  on public.intake_sessions for select to authenticated
  using (member_id = auth.uid());

create policy "Members erase own intake sessions"
  on public.intake_sessions for delete to authenticated
  using (member_id = auth.uid());

create policy "Members open own session when collection is authorised"
  on public.intake_sessions for insert to authenticated
  with check (public.may_collect_clinical_data(member_id));

create policy "Members amend own session when collection is authorised"
  on public.intake_sessions for update to authenticated
  using (member_id = auth.uid())
  with check (public.may_collect_clinical_data(member_id));

-- lab_reports — already split, so only the two write policies are replaced.
drop policy if exists "Members can insert own lab reports" on public.lab_reports;
drop policy if exists "Members can update own lab reports" on public.lab_reports;

create policy "Members add own lab report when collection is authorised"
  on public.lab_reports for insert to authenticated
  with check (public.may_collect_clinical_data(member_id));

create policy "Members amend own lab report when collection is authorised"
  on public.lab_reports for update to authenticated
  using (member_id = auth.uid())
  with check (public.may_collect_clinical_data(member_id));

-- ─── 4. The switch, set the way 0075 sets the other one ────────────────────

create or replace function public.set_genuine_collection(p_allowed boolean)
returns table (genuine_collection_allowed boolean, changed_by uuid, refusal text)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actor uuid := auth.uid();
begin
  genuine_collection_allowed := null; changed_by := null; refusal := null;

  -- The actor is derived, never passed in. A caller cannot name themselves.
  if v_actor is null then
    refusal := 'no_authenticated_actor'; return next; return;
  end if;

  if not exists (
    select 1 from public.profiles p where p.id = v_actor and p.role = 'admin'
  ) then
    refusal := 'not_an_administrator'; return next; return;
  end if;

  -- The same advisory lock the testing switch takes, so the two cannot
  -- interleave halfway through each other.
  perform public.lock_testing_authority();

  update public.testing_mode t
     set genuine_collection_allowed = p_allowed,
         changed_by                 = v_actor,
         changed_at                 = now()
   returning t.genuine_collection_allowed, t.changed_by
    into genuine_collection_allowed, changed_by;

  return next;
end $$;

comment on function public.set_genuine_collection(boolean) is
  'Turns genuine clinical collection on or off. Derives the actor from '
  'auth.uid(), requires Founder administrative authority, and takes the same '
  'advisory lock as set_testing_mode so the two switches cannot interleave. '
  'Deliberately NOT subject to the testing activation hold: that hold governs '
  'testing mode, and a real client should not depend on it.';

revoke execute on function public.set_genuine_collection(boolean) from public;
revoke execute on function public.set_genuine_collection(boolean) from anon;
grant execute on function public.set_genuine_collection(boolean) to authenticated;

-- ─── 5. A practitioner's note is a practitioner's to write ─────────────────
--
-- set_clinical_notes_on_sex checks that the caller is a practitioner working
-- on that client's case before it writes user_personalisation.clinical_notes_on_sex.
-- But up_member_update lets the member write their own row with no column
-- restriction — so the member can write that same column directly and the
-- RPC's authority check is decorative.
--
-- RLS cannot express a per-column rule, so a trigger does. Only the clinical
-- column is protected: the rest of the row is the member's own personalisation
-- and they keep it.
--
-- Note what is NOT done here. religion and biological_sex are special category
-- data under UK GDPR and 6 of the 10 existing rows belong to people with no
-- recorded consent. Gating those would lock six people out of their own
-- settings over a question that is the Founder's to answer, not this
-- migration's. It is raised in the ledger as a D5 matter.

create or replace function public.guard_clinical_notes_column()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_old text := case when tg_op = 'UPDATE' then old.clinical_notes_on_sex else null end;
begin
  -- Unchanged? Nothing to guard.
  if new.clinical_notes_on_sex is not distinct from v_old then
    return new;
  end if;

  -- The migration owner and the application's service role are the authorised
  -- pathways; set_clinical_notes_on_sex runs as the owner and does its own
  -- practitioner check before it gets here.
  if auth.uid() is null then
    return new;
  end if;

  raise exception
    'clinical_notes_on_sex is written by a practitioner through '
    'set_clinical_notes_on_sex, not directly'
    using errcode = '42501';
end $$;

drop trigger if exists guard_clinical_notes on public.user_personalisation;

create trigger guard_clinical_notes
  before insert or update on public.user_personalisation
  for each row execute function public.guard_clinical_notes_column();

comment on function public.guard_clinical_notes_column() is
  'Stops a member writing their own clinical_notes_on_sex directly. The column '
  'belongs to the practitioner pathway in set_clinical_notes_on_sex, whose '
  'authority check the table policy would otherwise let anyone walk around.';
