-- ─── 0085: a test designation is not evidence that the contents are fictional ──
--
-- WHAT WENT WRONG, STATED PLAINLY
--
-- load_test_cast() asked one question before handing four practitioner accounts
-- a care link and a case team role over a client's health record:
--
--     if not v_case_test then refusal := 'case_not_designated_test'; ...
--
-- c.is_test_data and nothing else. That flag records an INTENTION — "this case
-- is for testing" — set by default on every new case (new_cases_default_test is
-- true). It is not, and was never, a statement about where the contents came
-- from. Production holds three cases, all flagged test, and one of them
-- (created 2026-11-08) carries a real person's intake across three sessions.
-- load_test_cast() would have accepted it.
--
-- An application-side deny-list cannot fix this. load_test_cast is SECURITY
-- DEFINER and reachable over the REST RPC endpoint: a TypeScript helper is not
-- in its path. Worse, the helper written for this was never wired into the one
-- call site — apps/admin/app/actions/cockpit.ts calls the RPC directly. The
-- guard has to be here, where every caller passes.
--
-- THE RULE THIS ADDS
--
-- Test-cast access now requires a case to be POSITIVELY IDENTIFIED as
-- synthetic: an administrator must declare, on the record and under their own
-- identity, that the case was created for testing and its contents are
-- fictional. Two facts must both hold, never one.
--
-- WHY A HARD DATE FLOOR
--
-- A declaration about a case that already holds data is a claim about history,
-- and nobody can verify it after the fact. So a case created at or before this
-- migration can NEVER be registered, whatever anyone later asserts. That makes
-- the three existing cases permanently ineligible for the cast by construction
-- rather than by list — and no future deny-list needs maintaining.
--
-- WHY A TRIGGER AND NOT ONLY RLS
--
-- service_role carries BYPASSRLS. A policy would be silent for exactly the
-- caller most able to misuse this. The trigger runs for every writer, the
-- service role included, and it is the real defence. Compare 0075, which had
-- to learn the same lesson about attributing a switch change.

create table if not exists public.synthetic_case_register (
  case_id       uuid primary key references public.client_cases(id) on delete cascade,
  registered_by uuid not null references public.profiles(id),
  registered_at timestamptz not null default now(),
  -- Free text, deliberately required: a declaration someone had to write.
  attestation   text not null,
  constraint synthetic_attestation_is_not_blank
    check (length(btrim(attestation)) >= 20)
);

comment on table public.synthetic_case_register is
  'Cases positively identified as synthetic by a named administrator. Required '
  'by load_test_cast(). A test designation (client_cases.is_test_data) records '
  'an intention and is NOT evidence that the contents are fictional; this table '
  'is that evidence, attributed and dated.';

alter table public.synthetic_case_register enable row level security;

-- Readable by administrators. No INSERT/UPDATE/DELETE policy exists at all:
-- registration goes through register_synthetic_case(), and the trigger below
-- governs every path regardless.
drop policy if exists synthetic_case_register_admin_select on public.synthetic_case_register;
create policy synthetic_case_register_admin_select
  on public.synthetic_case_register
  for select
  using (exists (select 1 from public.profiles p
                  where p.id = auth.uid() and p.role = 'admin'));

create or replace function public.guard_synthetic_case_register()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actor   uuid := auth.uid();
  v_created timestamptz;
  v_test    boolean;
begin
  -- An unattributed registration is refused. service_role has no auth.uid(),
  -- so it cannot declare a case synthetic on an administrator's behalf.
  if v_actor is null then
    raise exception 'synthetic register: no authenticated actor'
      using errcode = 'check_violation';
  end if;

  if not exists (select 1 from public.profiles p
                  where p.id = v_actor and p.role = 'admin') then
    raise exception 'synthetic register: not an administrator'
      using errcode = 'check_violation';
  end if;

  -- Attribution is taken, never accepted: a caller cannot name someone else.
  if new.registered_by is distinct from v_actor then
    raise exception 'synthetic register: attribution must be the acting administrator'
      using errcode = 'check_violation';
  end if;

  select c.created_at, c.is_test_data into v_created, v_test
    from public.client_cases c where c.id = new.case_id;

  if v_created is null then
    raise exception 'synthetic register: case not found'
      using errcode = 'check_violation';
  end if;

  -- The floor. A case that existed before this control cannot be declared
  -- fictional retrospectively, because that claim is unverifiable.
  if v_created <= timestamptz '2026-12-21T00:00:00Z' then
    raise exception 'synthetic register: case predates the synthetic provenance control and cannot be registered'
      using errcode = 'check_violation';
  end if;

  if not coalesce(v_test, false) then
    raise exception 'synthetic register: case is not designated for testing'
      using errcode = 'check_violation';
  end if;

  return new;
end
$$;

drop trigger if exists trg_guard_synthetic_case_register on public.synthetic_case_register;
create trigger trg_guard_synthetic_case_register
  before insert or update on public.synthetic_case_register
  for each row execute function public.guard_synthetic_case_register();

-- The ordinary way in. Thin on purpose: the trigger above holds the rules, so
-- this adds no authority the trigger does not independently permit.
create or replace function public.register_synthetic_case(
  p_case_id     uuid,
  p_attestation text
)
returns text
language plpgsql
volatile
security definer
set search_path to 'public'
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then return 'no_authenticated_actor'; end if;

  insert into public.synthetic_case_register (case_id, registered_by, attestation)
  values (p_case_id, v_actor, p_attestation)
  on conflict (case_id) do nothing;

  perform public.record_admin_audit(
    v_actor, 'admin', 'cockpit.synthetic_case.registered',
    'synthetic_case_register', p_case_id,
    jsonb_build_object('attestation_length', length(coalesce(p_attestation, '')))
  );

  return 'registered';
end
$$;

revoke execute on function public.register_synthetic_case(uuid, text) from public;
revoke execute on function public.register_synthetic_case(uuid, text) from anon;
grant  execute on function public.register_synthetic_case(uuid, text) to authenticated;

comment on function public.register_synthetic_case(uuid, text) is
  'Declares a case positively identified as synthetic, attributed to the acting '
  'administrator. Refused for any case created on or before 2026-12-21, because '
  'a retrospective claim about existing contents cannot be verified.';

-- ─── load_test_cast: the designation check gains a second, harder question ────
--
-- Body reproduced from the applied 0075 function unchanged except for the ONE
-- added check below. Everything else — the actor rule, the two advisory locks,
-- the switch test, the per-member designation and assignment writes, the audit
-- row and the loaded/skipped accounting — is byte-for-byte the applied logic,
-- because this migration is about provenance and must not quietly alter
-- authority, locking or atomicity while it is here.

create or replace function public.load_test_cast(
  p_case_id uuid,
  p_members jsonb
)
returns table (loaded integer, skipped integer, refusal text)
language plpgsql
volatile
security definer
set search_path to 'public'
as $$
declare
  v_actor     uuid := auth.uid();
  v_switch    boolean;
  v_case_test boolean;
  v_client    uuid;
  m           jsonb;
  v_uid       uuid;
  v_role      text;
  v_sup       uuid;
  v_loaded    integer := 0;
  v_skipped   integer := 0;
begin
  loaded := 0; skipped := 0; refusal := null;

  if v_actor is null then refusal := 'no_authenticated_actor'; return next; return; end if;
  if not exists (select 1 from public.profiles p where p.id = v_actor and p.role = 'admin') then
    refusal := 'not_an_administrator'; return next; return; end if;

  perform public.lock_testing_authority();
  perform public.lock_case(p_case_id);

  select t.enabled into v_switch from public.testing_mode t;
  if not coalesce(v_switch, false) then
    refusal := 'testing_mode_off'; return next; return; end if;

  select c.is_test_data, c.client_id into v_case_test, v_client
    from public.client_cases c where c.id = p_case_id;
  if v_case_test is null then refusal := 'case_not_found'; return next; return; end if;
  if not v_case_test then refusal := 'case_not_designated_test'; return next; return; end if;

  -- THE ADDED CHECK. is_test_data says someone intended this case for testing.
  -- It does not say the contents are fictional. Only a registration does, and
  -- the register's trigger refuses any case that predates this control.
  if not exists (
    select 1 from public.synthetic_case_register r where r.case_id = p_case_id
  ) then
    refusal := 'case_not_positively_identified_synthetic'; return next; return; end if;

  for m in select * from jsonb_array_elements(p_members) loop
    v_uid  := (m->>'user_id')::uuid;
    v_role := m->>'team_role';
    v_sup  := nullif(m->>'supervisor_id', '')::uuid;

    if not exists (select 1 from public.profiles p where p.id = v_uid) then
      raise exception 'test cast: no profile exists for %', v_uid using errcode = 'check_violation';
    end if;

    update public.profiles set is_test_data = true
     where id = v_uid and is_test_data is distinct from true;

    insert into public.practitioners (id, display_name, status, is_active, is_test_data)
    values (v_uid, coalesce(m->>'display_name', 'NI Test'), 'active', true, true)
    on conflict (id) do update
      set is_test_data = true, is_active = true, status = 'active';

    if not exists (
      select 1 from public.client_practitioner_links l
       where l.client_id = v_client and l.practitioner_id = v_uid and l.ended_at is null
    ) then
      insert into public.client_practitioner_links (client_id, practitioner_id)
      values (v_client, v_uid);
    end if;

    if exists (
      select 1 from public.case_team_roles r
       where r.case_id = p_case_id and r.practitioner_id = v_uid and r.ended_at is null
    ) then
      v_skipped := v_skipped + 1;
    else
      insert into public.case_team_roles
        (case_id, practitioner_id, team_role, supervisor_id, assigned_by)
      values (p_case_id, v_uid, v_role, v_sup, v_actor);
      v_loaded := v_loaded + 1;
    end if;
  end loop;

  perform public.record_admin_audit(
    v_actor, 'admin', 'cockpit.test_cast.loaded', 'case_team_roles', p_case_id,
    jsonb_build_object('outcome','applied','loaded',v_loaded,'skipped',v_skipped,
                       'members', jsonb_array_length(p_members))
  );

  loaded := v_loaded; skipped := v_skipped;
  return next;
end
$$;

revoke execute on function public.load_test_cast(uuid, jsonb) from public;
revoke execute on function public.load_test_cast(uuid, jsonb) from anon;
grant  execute on function public.load_test_cast(uuid, jsonb) to authenticated;

comment on function public.load_test_cast(uuid, jsonb) is
  'Assembles the test cast on a case in ONE transaction. Requires an '
  'authenticated administrator, testing mode ON, the case designated for '
  'testing AND positively identified as synthetic in synthetic_case_register. '
  'The designation alone was never evidence that the contents are fictional — '
  'see 0085.';

-- ─── grants: the register has no direct write path for anyone ────────────────
--
-- Supabase grants every new public table to anon and authenticated the moment
-- it exists, through default privileges — so a new table is open unless a
-- migration closes it. 0083 learned this; the same applies here.
--
-- A table grant is consulted BEFORE any policy, so this is the primary wall and
-- the trigger above is defence in depth. SELECT is granted to authenticated so
-- the administrator policy is reachable at all; INSERT, UPDATE and DELETE are
-- granted to NOBODY, including service_role. The only way a row enters this
-- table is register_synthetic_case(), which runs as the owner — and even that
-- passes the trigger.
revoke all on public.synthetic_case_register from anon;
revoke all on public.synthetic_case_register from authenticated;
revoke all on public.synthetic_case_register from service_role;
grant select on public.synthetic_case_register to authenticated;
grant select on public.synthetic_case_register to service_role;
