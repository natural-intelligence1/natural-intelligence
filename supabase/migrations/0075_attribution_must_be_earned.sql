-- ─── 0075: a named actor is not the same as an authenticated one ────────────
--
-- ✔ APPLIED to Production 30 November 2026 as version 20261130033127
--   (catalogue 74 → 75). DO NOT REAPPLY.
--
-- Consolidates every remaining authority and attribution correction into one
-- coherent migration, as instructed, rather than spreading them over several.
--
--   1. the master switch moves behind a narrow authenticated operation
--   2. the activation hold becomes a database fact, not an application one
--   3. a service-role caller can no longer change a designation
--   4. loading and clearing the test cast become atomic
--
-- ─── 1. WHY THE SWITCH NEEDS AN OPERATION, NOT A POLICY ─────────────────────
--
-- Demonstrated on PostgreSQL 17.6 before this was written: a service-role
-- caller enabled the switch and attributed the change to an ORDINARY
-- NON-ADMIN USER, and the trigger accepted it, because it checked only that
-- changed_by was not null. The audit row then faithfully recorded that
-- fiction.
--
-- Requiring changed_by to name an administrator narrows the lie but does not
-- end it: a service-role caller could still nominate ANY administrator and
-- the record would blame them. Attribution supplied by the caller is not
-- evidence of anything.
--
-- So the actor is no longer supplied. set_testing_mode() derives it from
-- auth.uid(), and the trigger refuses a service-role caller outright. There
-- is exactly one application path to the switch and it requires a real
-- authenticated administrator.
--
-- ─── 2. WHY THE ACTIVATION HOLD MOVES INTO THE DATABASE ─────────────────────
--
-- The hold lived in isDevOnlyEnvironment(), in the application. An
-- application-level hold is only as good as the application, and the switch
-- is the single most consequential flag in the system. `activation_allowed`
-- makes it a row: enabling is refused unless it is true, and it can only be
-- set with no JWT at all — that is, by a migration run as the table owner.
-- No application path can reach it, service role included.
--
-- Turning the switch OFF is never held. That asymmetry is deliberate and
-- matches the interface: the dangerous direction is gated, the safe
-- direction can never be blocked.

alter table public.testing_mode
  add column if not exists activation_allowed boolean not null default false;

comment on column public.testing_mode.activation_allowed is
  '0075: the activation hold, as a database fact. set_testing_mode() refuses '
  'to enable while this is false. Settable only by a caller with no JWT — a '
  'migration running as the table owner — so no application path, service '
  'role included, can lift its own hold.';

-- ─── The hardened attribution guard ─────────────────────────────────────────

create or replace function public.enforce_testing_mode_attribution()
returns trigger
language plpgsql
as $$
declare v_actor uuid := auth.uid();
begin
  if new.changed_by is null then
    raise exception 'testing mode: a change must name the admin making it (changed_by)'
      using errcode = 'check_violation';
  end if;

  if not exists (
    select 1 from public.profiles p where p.id = new.changed_by and p.role = 'admin'
  ) then
    raise exception 'testing mode: changed_by must name an administrator'
      using errcode = 'insufficient_privilege';
  end if;

  if v_actor is not null then
    -- 0075: the acting administrator may only name themselves. This is what
    -- stops one admin being recorded as the author of another's change.
    if new.changed_by is distinct from v_actor then
      raise exception 'testing mode: changed_by must be the acting administrator'
        using errcode = 'insufficient_privilege';
    end if;
  elsif auth.role() = 'service_role' then
    -- 0075: closes the impersonation hole completely. With no uid there is
    -- nothing to check a claim against, so the claim is not accepted at all.
    raise exception 'testing mode: a service-role caller may not change the switch; use set_testing_mode()'
      using errcode = 'insufficient_privilege';
  end if;

  -- The hold itself is migration-owner territory.
  if new.activation_allowed is distinct from old.activation_allowed
     and v_actor is not null then
    raise exception 'testing mode: the activation hold may only be changed by a migration'
      using errcode = 'insufficient_privilege';
  end if;

  perform public.lock_testing_authority();
  new.changed_at := now();
  return new;
end $$;

-- ─── The one authenticated operation on the switch ──────────────────────────

create or replace function public.set_testing_mode(
  p_enabled                boolean,
  p_new_cases_default_test boolean default null
)
returns table (enabled boolean, new_cases_default_test boolean, changed_by uuid, refusal text)
language plpgsql
volatile
security definer
set search_path to 'public'
as $$
declare
  v_actor   uuid := auth.uid();
  v_allowed boolean;
begin
  enabled := null; new_cases_default_test := null; changed_by := null; refusal := null;

  -- The actor is DERIVED, never supplied. There is no parameter for it.
  if v_actor is null then
    refusal := 'no_authenticated_actor'; return next; return;
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_actor and p.role = 'admin') then
    refusal := 'not_an_administrator'; return next; return;
  end if;

  -- Same lock every signer and every withdrawal path takes, so a switch
  -- change serialises against them rather than racing them.
  perform public.lock_testing_authority();

  select t.activation_allowed into v_allowed from public.testing_mode t;

  -- Enabling is held; disabling never is.
  if p_enabled and not coalesce(v_allowed, false) then
    refusal := 'activation_hold'; return next; return;
  end if;

  update public.testing_mode t
     set enabled                = p_enabled,
         new_cases_default_test = coalesce(p_new_cases_default_test, t.new_cases_default_test),
         changed_by             = v_actor
   returning t.enabled, t.new_cases_default_test, t.changed_by
      into enabled, new_cases_default_test, changed_by;

  -- The audit row is written by trg_testing_mode_audit inside this same
  -- transaction, from changed_by, which is now provably the acting admin.
  return next;
end $$;

revoke execute on function public.set_testing_mode(boolean, boolean) from public;
revoke execute on function public.set_testing_mode(boolean, boolean) from anon;
grant  execute on function public.set_testing_mode(boolean, boolean) to authenticated;

comment on function public.set_testing_mode(boolean, boolean) is
  '0075: the only application path to the master switch. Derives the actor '
  'from auth.uid(), requires an administrator, honours the activation hold, '
  'takes lock_testing_authority(), and updates the switch and its attribution '
  'in one statement. Caller-supplied attribution is impossible: there is no '
  'parameter for it.';

-- ─── 3. A service-role caller may not change a test designation ─────────────
--
-- Both guards kept their admin check for authenticated callers and skipped it
-- entirely when auth.uid() was null — strongest where least needed, absent
-- where it mattered. A migration, which runs as the owner with no JWT, is
-- deliberately still permitted: that is maintenance, not an application path.

create or replace function public.guard_profile_test_designation()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_actor uuid := auth.uid();
begin
  if new.is_test_data is not distinct from old.is_test_data then return new; end if;

  if v_actor is not null then
    if not exists (select 1 from public.profiles p where p.id = v_actor and p.role = 'admin') then
      raise exception 'test designation: only an administrator may change a test designation'
        using errcode = 'insufficient_privilege';
    end if;
  elsif auth.role() = 'service_role' then
    raise exception 'test designation: a service-role caller may not change a test designation without an authenticated administrator'
      using errcode = 'insufficient_privilege';
  end if;

  perform public.lock_testing_authority();

  perform public.record_admin_audit(
    v_actor, 'admin', 'profile.test_designation_changed', 'profiles', new.id,
    jsonb_build_object('outcome','applied','before',old.is_test_data,'after',new.is_test_data)
  );
  return new;
end $$;

create or replace function public.guard_case_test_designation()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_actor uuid := auth.uid();
begin
  if new.is_test_data is not distinct from old.is_test_data then return new; end if;

  if v_actor is not null then
    if not exists (select 1 from public.profiles p where p.id = v_actor and p.role = 'admin') then
      raise exception 'test designation: only an administrator may change a case test designation'
        using errcode = 'insufficient_privilege';
    end if;
  elsif auth.role() = 'service_role' then
    raise exception 'test designation: a service-role caller may not change a case test designation without an authenticated administrator'
      using errcode = 'insufficient_privilege';
  end if;

  perform public.lock_testing_authority();
  perform public.lock_case(new.id);

  perform public.record_admin_audit(
    v_actor, 'admin', 'case.test_designation_changed', 'client_cases', new.id,
    jsonb_build_object('outcome','applied','before',old.is_test_data,'after',new.is_test_data)
  );
  return new;
end $$;

-- ─── 4. Atomic test-cast operations ─────────────────────────────────────────
--
-- The loader used to be a TypeScript loop issuing one write per member. A
-- failure halfway left some identities designated, some practitioner rows
-- created and some roles assigned, with no single record of what had actually
-- happened. All-or-nothing is not achievable from the client, because the
-- Supabase client has no transaction: it has to be one database call.
--
-- These functions introduce NO new testing authority. Every write inside them
-- still passes the ordinary triggers — enforce_case_team_role_rules(),
-- enforce_practitioner_assignable(), guard_profile_test_designation() — and
-- any refusal aborts the whole call. They are a transaction boundary, not a
-- bypass.
--
-- Creating auth accounts is not SQL and stays with the application. What is
-- atomic here is everything that grants or shapes authority: designation,
-- practitioner record, care link and case role.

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

  if v_actor is null then
    refusal := 'no_authenticated_actor'; return next; return;
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_actor and p.role = 'admin') then
    refusal := 'not_an_administrator'; return next; return;
  end if;

  perform public.lock_testing_authority();
  perform public.lock_case(p_case_id);

  select t.enabled into v_switch from public.testing_mode t;
  if not coalesce(v_switch, false) then
    refusal := 'testing_mode_off'; return next; return;
  end if;

  select c.is_test_data, c.client_id into v_case_test, v_client
    from public.client_cases c where c.id = p_case_id;
  if v_case_test is null then
    refusal := 'case_not_found'; return next; return;
  end if;
  if not v_case_test then
    refusal := 'case_not_designated_test'; return next; return;
  end if;

  for m in select * from jsonb_array_elements(p_members) loop
    v_uid  := (m->>'user_id')::uuid;
    v_role := m->>'team_role';
    v_sup  := nullif(m->>'supervisor_id', '')::uuid;

    -- The account must already exist: this function designates and assigns,
    -- it does not create identities.
    if not exists (select 1 from public.profiles p where p.id = v_uid) then
      raise exception 'test cast: no profile exists for %', v_uid
        using errcode = 'check_violation';
    end if;

    -- Designation. The guard audits it, attributed to v_actor.
    update public.profiles set is_test_data = true
     where id = v_uid and is_test_data is distinct from true;

    -- Practitioner record. No fabricated professional evidence: no category,
    -- registration, DBS, indemnity or scope approval.
    insert into public.practitioners (id, display_name, status, is_active, is_test_data)
    values (v_uid, coalesce(m->>'display_name', 'NI Test'), 'active', true, true)
    on conflict (id) do update
      set is_test_data = true, is_active = true, status = 'active';

    -- Care link, idempotent: repeated loading adds nothing.
    if not exists (
      select 1 from public.client_practitioner_links l
       where l.client_id = v_client and l.practitioner_id = v_uid and l.ended_at is null
    ) then
      insert into public.client_practitioner_links (client_id, practitioner_id)
      values (v_client, v_uid);
    end if;

    -- Case role, idempotent. An existing active role is left exactly as it is
    -- and counted as skipped, so a second run never duplicates an assignment
    -- and never silently rewrites one.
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
end $$;

revoke execute on function public.load_test_cast(uuid, jsonb) from public;
revoke execute on function public.load_test_cast(uuid, jsonb) from anon;
grant  execute on function public.load_test_cast(uuid, jsonb) to authenticated;

-- Clearing ENDS; it never deletes. It is also deliberately available with the
-- switch OFF: withdrawing authority must never depend on the thing being
-- withdrawn.

create or replace function public.clear_test_cast(
  p_case_id uuid default null
)
returns table (roles_ended integer, links_ended integer, refusal text)
language plpgsql
volatile
security definer
set search_path to 'public'
as $$
declare
  v_actor uuid := auth.uid();
  v_roles integer := 0;
  v_links integer := 0;
begin
  roles_ended := 0; links_ended := 0; refusal := null;

  if v_actor is null then
    refusal := 'no_authenticated_actor'; return next; return;
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_actor and p.role = 'admin') then
    refusal := 'not_an_administrator'; return next; return;
  end if;

  perform public.lock_testing_authority();
  if p_case_id is not null then perform public.lock_case(p_case_id); end if;

  -- Only designated TEST practitioners. An unrelated assignment belonging to
  -- a real practitioner is never touched.
  update public.case_team_roles r
     set ended_at = now(), end_reason = 'test cast cleared'
   where r.ended_at is null
     and (p_case_id is null or r.case_id = p_case_id)
     and r.practitioner_id in (select p.id from public.practitioners p where p.is_test_data);
  get diagnostics v_roles = row_count;

  update public.client_practitioner_links l
     set ended_at = now()
   where l.ended_at is null
     and l.practitioner_id in (select p.id from public.practitioners p where p.is_test_data);
  get diagnostics v_links = row_count;

  perform public.record_admin_audit(
    v_actor, 'admin', 'cockpit.test_cast.cleared', 'case_team_roles', p_case_id,
    jsonb_build_object('outcome','applied','roles_ended',v_roles,'links_ended',v_links,
                       'note','ended, never deleted; identities and history retained')
  );

  roles_ended := v_roles; links_ended := v_links;
  return next;
end $$;

revoke execute on function public.clear_test_cast(uuid) from public;
revoke execute on function public.clear_test_cast(uuid) from anon;
grant  execute on function public.clear_test_cast(uuid) to authenticated;

comment on function public.load_test_cast(uuid, jsonb) is
  '0075: all-or-nothing cast load. Derives the actor from auth.uid(), requires '
  'an administrator, the switch ON and a designated test case, takes the '
  'standard locks, and is idempotent — an existing active role is skipped, '
  'never duplicated. Introduces no testing authority: every write still faces '
  'the ordinary triggers and any refusal aborts the whole call.';

comment on function public.clear_test_cast(uuid) is
  '0075: all-or-nothing cast clear. Ends roles and care links for designated '
  'test practitioners only, never deletes, and works with the switch OFF — '
  'withdrawing authority must not depend on the thing being withdrawn.';
