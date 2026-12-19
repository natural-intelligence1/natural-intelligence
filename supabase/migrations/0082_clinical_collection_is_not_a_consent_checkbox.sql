-- ─── 0082: who may have clinical data collected about them ─────────────────
--
-- PREPARED, NOT APPLIED. Revised against the Commercial Launch Acceleration
-- Directive of 17 December 2026, §2, which held the first candidate.
--
-- ─── WHAT THE FIRST CANDIDATE GOT WRONG ────────────────────────────────────
--
-- It had two defects, both named in the directive:
--
--   1. It treated a test designation as proof that the data was synthetic.
--      It is not. `is_test_data` says who the account is for, not what someone
--      has actually typed into it. A test-designated account can be used to
--      enter a real person's real symptoms, and nothing about the flag would
--      stop it or even notice.
--
--   2. Turning genuine collection on would have authorised EVERY registered
--      account that held a consent row. That is a switch, not a pilot. The
--      Founder wanting to collect his own health data is not a decision to
--      start collecting everyone's.
--
-- So each pathway now carries its own activation control, and the two
-- populations are disjoint.
--
-- ─── THE CONDITION ─────────────────────────────────────────────────────────
--
--   authenticated identity   auth.uid() is not null
--   record ownership         auth.uid() = the row's member
--   appropriate consent      a recorded, unwithdrawn consent
--   AND exactly one of:
--
--     synthetic pathway      the member is a designated test identity
--                            AND testing mode is actively ON
--
--     genuine pathway        the member is explicitly pilot-eligible
--                            AND is NOT a test identity
--                            AND genuine collection is ON
--
-- `not is_test_data` on the genuine branch is what keeps genuine clinical
-- information off the test override: the two branches cannot both be true for
-- the same person, so there is no account that is synthetic for one purpose and
-- real for another.
--
-- Requiring `testing_mode.enabled` on the synthetic branch is the directive's
-- "subject to the existing activation controls". Before this migration a test
-- identity could collect whether or not anyone had turned testing mode on,
-- which is how a designation came to be mistaken for proof.
--
-- ─── WHAT APPLYING THIS STOPS, STATED PLAINLY ──────────────────────────────
--
-- Both activation controls are OFF in Production, and the testing activation
-- hold is closed, so after this migration NO account can have clinical data
-- collected until the Founder acts. That includes the test identities that own
-- all 101 existing clinical rows: the walkthrough path closes until testing
-- mode is switched on, which needs the activation hold opened first.
--
-- That is the intended effect of the directive rather than a side effect of it,
-- but it is a change to something that works today and it should not be
-- discovered later. Reopening the synthetic path is two authorised operations,
-- both of which already exist; no migration is needed to reverse it.
--
-- Nothing already recorded is read, altered or deleted.
--
-- ─── BEYOND RLS ────────────────────────────────────────────────────────────
--
-- §2 asks for the service-role, SECURITY DEFINER, RPC, storage, upload and
-- server-action paths to be checked too, not merely the policies. They were:
--
--   complete_intake_with_case   SECURITY INVOKER, so RLS applies to it and the
--                               condition below governs it. No change needed.
--   set_clinical_notes_on_sex   SECURITY DEFINER, so it bypasses RLS entirely.
--                               Governed by a trigger in §5, which fires
--                               whatever the caller's privileges.
--   handle_new_user             SECURITY DEFINER, touches user_personalisation
--                               but writes no clinical column — checked, not
--                               assumed, so signup is unaffected.
--   storage lab-reports         a REAL GAP. "Members can upload own lab
--                               reports" tested ownership and nothing else, so
--                               a member refused the lab_reports ROW could
--                               still upload the PDF into their folder. The
--                               row and the file now answer to the same rule.
--   service_role                left alone. It is the authorised application
--                               pathway and the directive does not ask for it
--                               to be closed; the defect was direct writes by
--                               ordinary authenticated callers.
--
-- ─── WHAT IS DELIBERATELY NOT GATED ────────────────────────────────────────
--
-- Reading and erasing your own record, and deleting your own uploaded file,
-- stay on ownership alone. Gating them would put a switch between a person and
-- their own health data — unable to read it, unable to erase it, because an
-- administrator had not set a flag. The directive asks for lawful access,
-- withdrawal, retention and erasure to be preserved; this is what that means in
-- policy terms. Each `for all` policy is replaced by four so that read, write
-- and erase are visible separately in the catalogue rather than implied.
--
-- ─── DESTRUCTIVE STATEMENT CENSUS ──────────────────────────────────────────
--   drop policy                  6   (5 clinical + 1 storage; each replaced in
--                                     this same migration)
--   drop trigger                 1   (recreated immediately)
--   create or replace function   3   (one EXTENDS the existing designation
--                                     guard rather than adding a second)
--   alter table ... add column   2   (new columns, default false; no rewrite of
--                                     existing values, no column dropped)
--   drop table / column          0
--   delete / truncate            0
--   unrestricted update          0

-- ─── 1. the two activation controls ────────────────────────────────────────
--
-- Genuine collection joins testing_mode: the switch that already exists, with
-- its advisory lock and its authenticated setter from 0075. Not a second
-- mechanism with its own table.

alter table public.testing_mode
  add column if not exists genuine_collection_allowed boolean not null default false;

comment on column public.testing_mode.genuine_collection_allowed is
  'Whether clinical data may be collected about GENUINE pilot participants. '
  'Default false: a gate that ships open is decoration. It authorises nobody by '
  'itself — each participant also needs profiles.genuine_pilot_eligible, so '
  'turning this on does not start collecting from every registered account. '
  'Deliberately independent of activation_allowed, which holds TESTING mode: '
  'needing the testing hold opened in order to see a real client is backwards.';

-- Pilot eligibility is per person, because consent is per person and a pilot is
-- a list of people rather than a state of the world.
alter table public.profiles
  add column if not exists genuine_pilot_eligible boolean not null default false;

comment on column public.profiles.genuine_pilot_eligible is
  'Whether this person is an authorised genuine-data pilot participant. Set by '
  'an administrator only — the existing designation guard covers this column '
  'as well, so nobody grants it to themselves. Meaningless for a test identity: '
  'the genuine pathway requires is_test_data to be false.';

-- ─── 2. the existing designation guard, extended ───────────────────────────
--
-- §2 requires that users cannot change their own test designation, pilot
-- eligibility or authority. A designation guard already exists and already
-- does exactly this job for is_test_data, with the 0075 caller test and an
-- audit record. Eligibility joins it. A second trigger doing the same work
-- would be the "second mechanism" the briefs keep warning about.

create or replace function public.guard_profile_test_designation()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_actor   uuid := auth.uid();
  v_changed text;
begin
  -- Which protected column moved, if either.
  if new.is_test_data is distinct from old.is_test_data then
    v_changed := 'test_designation';
  elsif new.genuine_pilot_eligible is distinct from old.genuine_pilot_eligible then
    v_changed := 'pilot_eligibility';
  else
    return new;
  end if;

  if v_actor is not null then
    if not exists (select 1 from public.profiles p where p.id = v_actor and p.role = 'admin') then
      raise exception '%: only an administrator may change this', v_changed
        using errcode = 'insufficient_privilege';
    end if;
  elsif auth.role() = 'service_role' then
    -- The 0075 rule: no uid means no claim to check, so no claim is accepted.
    raise exception '%: a service-role caller may not change this without an authenticated administrator', v_changed
      using errcode = 'insufficient_privilege';
  end if;
  -- Neither a uid nor a role claim is a migration running as the table owner.

  perform public.lock_testing_authority();

  perform public.record_admin_audit(
    v_actor, 'admin', 'profile.' || v_changed || '_changed', 'profiles', new.id,
    jsonb_build_object(
      'outcome', 'applied',
      'before', case v_changed when 'test_designation' then to_jsonb(old.is_test_data)
                               else to_jsonb(old.genuine_pilot_eligible) end,
      'after',  case v_changed when 'test_designation' then to_jsonb(new.is_test_data)
                               else to_jsonb(new.genuine_pilot_eligible) end
    )
  );
  return new;
end $function$;

comment on function public.guard_profile_test_designation() is
  'Requires an authenticated administrator behind any change to a profile''s '
  'test designation OR its genuine-data pilot eligibility, and records it. '
  'Both columns matter because "Users can update own profile" carries no '
  'column restriction, so without this a person could grant themselves either.';

-- ─── 3. the condition ──────────────────────────────────────────────────────

create or replace function public.may_collect_clinical_data(p_member uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select
    -- authenticated identity, and the row is the caller's own
    auth.uid() is not null
    and auth.uid() = p_member

    -- appropriate consent: recorded, and not withdrawn
    and exists (
      select 1 from public.consent_records c
      where c.profile_id = p_member and c.withdrawn_at is null
    )

    and (
      -- synthetic pathway: a designated test identity, while testing mode is
      -- actively on. The designation alone is not proof the data is synthetic,
      -- so it does not stand alone.
      (
        exists (select 1 from public.profiles p where p.id = p_member and p.is_test_data)
        and exists (select 1 from public.testing_mode t where t.enabled)
      )
      or
      -- genuine pathway: an explicitly eligible participant who is NOT a test
      -- identity, while genuine collection is on. Both halves are needed:
      -- the switch authorises the programme, eligibility authorises the person.
      (
        exists (
          select 1 from public.profiles p
          where p.id = p_member
            and p.genuine_pilot_eligible
            and not p.is_test_data
        )
        and exists (select 1 from public.testing_mode t where t.genuine_collection_allowed)
      )
    )
$function$;

comment on function public.may_collect_clinical_data(uuid) is
  'Whether clinical data may be WRITTEN for this member: authenticated '
  'identity, record ownership, recorded unwithdrawn consent, and exactly one '
  'of two disjoint pathways, each with its own activation control. Reading and '
  'erasing your own record do not go through here — they stay on ownership.';

-- A privilege can arrive through PUBLIC and through Supabase's own default
-- grant; revoking one leaves the other. The lesson of 0084, applied here.
revoke execute on function public.may_collect_clinical_data(uuid) from public;
revoke execute on function public.may_collect_clinical_data(uuid) from anon;
grant execute on function public.may_collect_clinical_data(uuid) to authenticated, service_role;

-- ─── 4. the clinical write surfaces ────────────────────────────────────────
--
-- Service-role policies are untouched throughout: the application is an
-- authorised pathway and the defect was direct writes by ordinary callers.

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

-- ─── 5. the upload itself, not only the row about it ───────────────────────
--
-- The gap §2 asked us to look for. The row in lab_reports and the PDF in the
-- bucket now answer to the same rule; before this, refusing the row still let
-- the file through. Reading and deleting your own file are untouched.

drop policy if exists "Members can upload own lab reports" on storage.objects;

create policy "Members upload own lab report when collection is authorised"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'lab-reports'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.may_collect_clinical_data(auth.uid())
  );

-- ─── 6. a practitioner's note is a practitioner's to write ─────────────────
--
-- set_clinical_notes_on_sex checks that the caller is a practitioner working on
-- that client's case. But "Users can update own profile"'s sibling on
-- user_personalisation lets the member write their own row with no column
-- restriction, so the member can write that clinical column directly and the
-- RPC's authority check is decorative. The function is also SECURITY DEFINER,
-- so it bypasses RLS — which is why this is a trigger and not a policy.
--
-- Only the clinical column is protected. religion and biological_sex are
-- special category data under UK GDPR and 6 of the 10 existing rows belong to
-- people with no recorded consent, but gating those would lock six people out
-- of their own settings over a lawful-basis question that is the Founder's to
-- answer. Raised under D5; the directive confirms no further religious-belief
-- data is to be collected pending that review.

create or replace function public.guard_clinical_notes_column()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_old   text := case when tg_op = 'UPDATE' then old.clinical_notes_on_sex else null end;
  v_actor uuid := auth.uid();
begin
  if new.clinical_notes_on_sex is not distinct from v_old then
    return new;
  end if;

  -- No end-user session: the migration owner and the service role, which are
  -- the application's own authorised pathways.
  if v_actor is null then
    return new;
  end if;

  -- An end-user session may write this column only with the authority
  -- set_clinical_notes_on_sex itself requires: a practitioner holding work on
  -- this client's case.
  --
  -- This checks the AUTHORITY, not the call path, and it has to. SECURITY
  -- DEFINER changes current_user and leaves auth.uid() alone -- auth.uid()
  -- reads a session GUC (request.jwt.claim.sub), which the privilege switch
  -- does not touch. So the RPC reaches this trigger carrying the practitioner's
  -- OWN uid, indistinguishable from a direct write.
  --
  -- The first draft refused every non-null uid and allowed only a null one.
  -- But set_clinical_notes_on_sex raises 'Authentication required' when
  -- auth.uid() is null, so the two conditions were mutually exclusive and no
  -- caller could satisfy both: the guard killed the very pathway it was
  -- written to protect. Proven on PostgreSQL 17.6 with a synthetic fixture --
  -- the practitioner's RPC call failed inside the function, at its own INSERT.
  if exists (
    select 1
    from public.case_practitioner_work cpw
    join public.client_cases cc on cc.id = cpw.case_id
    where cc.client_id = new.user_id
      and cpw.practitioner_id = v_actor
  ) then
    return new;
  end if;

  raise exception
    'clinical_notes_on_sex may be written only by a practitioner working on this client''s case'
    using errcode = '42501';
end $function$;

drop trigger if exists guard_clinical_notes on public.user_personalisation;

create trigger guard_clinical_notes
  before insert or update on public.user_personalisation
  for each row execute function public.guard_clinical_notes_column();

comment on function public.guard_clinical_notes_column() is
  'Stops a member writing their own clinical_notes_on_sex directly. The column '
  'belongs to the practitioner pathway, whose authority check the table policy '
  'would otherwise let anyone walk around. The trigger re-checks that authority '
  'rather than the call path, because SECURITY DEFINER leaves auth.uid() intact '
  'and the RPC is therefore indistinguishable from a direct write.';

-- ─── 7. the genuine switch ─────────────────────────────────────────────────

create or replace function public.set_genuine_collection(p_allowed boolean)
returns table (genuine_collection_allowed boolean, changed_by uuid, refusal text)
language plpgsql
security definer
set search_path to 'public'
as $function$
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

  -- The same advisory lock the testing switch takes, so the two switches
  -- cannot interleave halfway through one another.
  perform public.lock_testing_authority();

  update public.testing_mode t
     set genuine_collection_allowed = p_allowed,
         changed_by                 = v_actor,
         changed_at                 = now()
   returning t.genuine_collection_allowed, t.changed_by
    into genuine_collection_allowed, changed_by;

  perform public.record_admin_audit(
    v_actor, 'admin', 'testing_mode.genuine_collection_changed', 'testing_mode', null,
    jsonb_build_object('outcome','applied','after',p_allowed)
  );

  return next;
end $function$;

comment on function public.set_genuine_collection(boolean) is
  'Turns genuine clinical collection on or off. Derives the actor from '
  'auth.uid(), requires administrative authority, takes the same advisory lock '
  'as set_testing_mode, and records the change. Authorises nobody by itself: '
  'each participant also needs genuine_pilot_eligible.';

revoke execute on function public.set_genuine_collection(boolean) from public;
revoke execute on function public.set_genuine_collection(boolean) from anon;
grant execute on function public.set_genuine_collection(boolean) to authenticated;
