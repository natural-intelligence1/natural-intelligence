-- ─── 0075: a named actor is not the same as an authenticated one ────────────
--
-- NOT APPLIED. Written and proven, awaiting Founder authorisation of the
-- migration number and scope.
--
-- WHY THIS EXISTS
--
-- Three attribution holes, all the same shape: the database accepts a claim
-- about who is acting instead of establishing it.
--
-- 1. TESTING MODE ATTRIBUTION IS SELF-ASSERTED
--
--    enforce_testing_mode_attribution() requires only that changed_by is not
--    null. Demonstrated on PostgreSQL 17.6: a service-role caller enabled the
--    switch and attributed the change to an ORDINARY NON-ADMIN USER, and the
--    trigger accepted it. The audit row then faithfully records that fiction.
--    A non-null actor identifier is not evidence of authenticated authority —
--    it is just a value somebody supplied.
--
-- 2. BOTH TEST-DESIGNATION GUARDS WAVE A NULL ACTOR THROUGH
--
--    guard_profile_test_designation() and guard_case_test_designation() each
--    enforce their administrator check only when auth.uid() is non-null:
--
--        if v_actor is not null then ...require admin... end if;
--
--    So a service-role caller skips the check entirely and the audit row
--    names nobody. The check is strongest exactly when it is least needed and
--    absent exactly when it matters.
--
-- WHAT THIS CHANGES, AND WHAT IT CAREFULLY DOES NOT
--
-- It does not forbid service-role writes in general — much of the platform
-- legitimately runs that way. It forbids a service-role caller from
-- **asserting an identity it has not proved**, and requires a named actor to
-- actually be an administrator.
--
-- Migrations are explicitly still allowed to designate. 0069 enumerated the
-- original test designations as the table owner, with no auth.uid(), and a
-- future migration may need to do the same. The distinction drawn here is
-- between a MIGRATION (running as the owner, no JWT at all) and a
-- SERVICE-ROLE REQUEST (an application holding the service key), which is a
-- difference auth.role() can see.
--
-- Application impact: none. A survey of every writer of is_test_data under
-- apps/ and packages/db found exactly one — the Admin Cockpit's test-cast
-- loader — and it already performs that write as the authenticated
-- administrator. Nothing else sets a designation.

-- ── 1. changed_by must name an administrator, and must be the actor ─────────

create or replace function public.enforce_testing_mode_attribution()
returns trigger
language plpgsql
as $$
begin
  if new.changed_by is null then
    raise exception 'testing mode: a change must name the admin making it (changed_by)'
      using errcode = 'check_violation';
  end if;

  -- 0075: the named actor must actually be an administrator. Previously any
  -- existing profile id was accepted, including an ordinary user's.
  if not exists (
    select 1 from public.profiles p where p.id = new.changed_by and p.role = 'admin'
  ) then
    raise exception 'testing mode: changed_by must name an administrator'
      using errcode = 'insufficient_privilege';
  end if;

  -- 0075: and where an authenticated actor exists, it must BE them. This is
  -- what stops an authenticated non-admin naming an admin, and an admin
  -- naming a different admin.
  if auth.uid() is not null and new.changed_by is distinct from auth.uid() then
    raise exception 'testing mode: changed_by must be the acting administrator'
      using errcode = 'insufficient_privilege';
  end if;

  perform public.lock_testing_authority();
  new.changed_at := now();
  return new;
end $$;

-- ── 2. A service-role caller may not change a test designation ──────────────
--
-- The guards keep their existing admin check for authenticated callers and
-- gain a refusal for the one case they previously skipped. A migration, which
-- runs as the table owner with no JWT, is unaffected: auth.role() returns no
-- service-role claim for it.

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
    -- 0075: previously fell through, skipping the check and auditing nobody.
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

comment on function public.enforce_testing_mode_attribution() is
  '0075: changed_by must name an administrator and, where an authenticated '
  'actor exists, must be that actor. A supplied identifier is not evidence of '
  'authority.';
