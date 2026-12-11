-- ─── 0076: a client may record their own update, and only their own ─────────
--
-- Replaces the unapplied 0062_case_events_client_authorship against the
-- current schema. NOT a copy: 0062 was written before 0069–0075, and one of
-- its decisions does not survive what 0075 established.
--
-- WHY A REPLACEMENT RATHER THAN APPLYING 0062
--
-- 0062 is good work and most of it stands. Its client INSERT policy already
-- requires actor_user_id = auth.uid(), so a client cannot attribute an update
-- to anyone else — it reached the conclusion 0075 later had to reach the hard
-- way. Two defects its own tests found (an append-only guard that refused its
-- own ON DELETE SET NULL, and an actor-coherence CHECK that would have blocked
-- erasing a person) are fixed here exactly as 0062 fixed them.
--
-- What does not survive is the service-role path. In 0062, a service-role
-- caller may insert a row with actor_capacity = 'client' and actor_user_id set
-- to ANY profile. The row would then read, to a practitioner and in the audit
-- trail, as something the client said. That is precisely the weakness 0075
-- removed from the testing switch: a named actor is not the same as an
-- authenticated one, and a mechanism that can attribute an action to an
-- arbitrary person is not fixed by being hard to reach.
--
-- THE RULE THIS ADDS
--
-- A named capacity — client, practitioner or admin_support — must be authored
-- by the authenticated person it names. A service-role caller cannot write one
-- at all.
--
-- That is deliberately stricter than 0062 and it has a real cost: a future
-- server action wanting to record a practitioner event must write as the
-- practitioner rather than as the service role. WP3 already established that
-- shape for case_team_roles, where the Cockpit writes as the acting
-- administrator, so this is the existing pattern rather than a new burden.
--
-- NOTHING EXISTING BREAKS. Every column added here is nullable with no
-- default, and every new constraint and trigger branch passes for a NULL
-- capacity. The existing service-role writer (complete_practitioner_work)
-- predates these columns and sets no capacity, so it is untouched — which is
-- also why the strict rule above costs nothing today. NO BACKFILL: historical
-- rows genuinely have no known actor, and inventing one would manufacture
-- provenance for records nobody can vouch for.
--
-- WHAT THIS DOES NOT DO
--
-- It does not let a client amend or withdraw an update; case_events stays
-- append-only, and a correction is a new event. It does not give a client any
-- new read. It does not touch consent, eligibility or the testing switch, and
-- it adds no clinical meaning to an event — a client's report is stored as
-- their report and is never promoted to a practitioner observation.

-- ─── 1. Attribution, as first-class columns ─────────────────────────────────
-- ON DELETE SET NULL, not CASCADE: erasing a person must not delete the
-- clinical record of what happened on a case. The row survives, unattributed,
-- which is the truth after an erasure.

alter table public.case_events
  add column if not exists actor_user_id uuid references public.profiles(id) on delete set null;

alter table public.case_events
  add column if not exists actor_capacity text;

-- occurred_at is when it HAPPENED; created_at is when NI received it. For a
-- client report those genuinely differ and conflating them would misdate the
-- clinical picture.
alter table public.case_events
  add column if not exists occurred_at timestamptz;

do $do$
begin
  if not exists (select 1 from pg_constraint where conname = 'case_events_actor_capacity_check') then
    alter table public.case_events
      add constraint case_events_actor_capacity_check
      check (actor_capacity in ('client', 'practitioner', 'admin_support', 'system'));
  end if;

  -- A system event has no human behind it. Naming one would be a fiction.
  if not exists (select 1 from pg_constraint where conname = 'case_events_system_has_no_actor') then
    alter table public.case_events
      add constraint case_events_system_has_no_actor
      check (actor_capacity is distinct from 'system' or actor_user_id is null);
  end if;
end $do$;

comment on column public.case_events.actor_user_id is
  'The authenticated human who created this event. NULL for system and NI events, '
  'and for rows predating 0076. Not necessarily the clinical author of the content.';
comment on column public.case_events.actor_capacity is
  'The capacity the actor was acting in. NULL for rows predating 0076 and for '
  'existing service-role writers that set no capacity.';
comment on column public.case_events.occurred_at is
  'When the event happened — client-stated for a client report. Distinct from '
  'created_at, which is when NI received it. NULL where not recorded.';

-- ─── 2. The client's one write ──────────────────────────────────────────────
-- Narrow on every axis at once: one event type, their own case, themselves as
-- actor, and a time that has already happened.

drop policy if exists case_events_client_insert on public.case_events;
create policy case_events_client_insert on public.case_events
  for insert to authenticated
  with check (
    event_type      = 'follow_up_answer'
    and actor_capacity = 'client'
    and actor_user_id  = auth.uid()
    and occurred_at is not null
    and occurred_at <= now()
    and exists (
      select 1 from public.client_cases cc
      where cc.id = public.case_events.case_id
        and cc.client_id = auth.uid()
    )
  );

-- ─── 3. Attribution must be earned, not supplied ────────────────────────────
-- The correction over 0062. A policy constrains `authenticated`; it says
-- nothing to the service role, which bypasses RLS entirely. So the rule lives
-- in a trigger, where every caller meets it.

create or replace function public.enforce_case_event_authorship()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- A named capacity must name somebody.
  if new.actor_capacity in ('client', 'practitioner', 'admin_support')
     and new.actor_user_id is null then
    raise exception
      'a case event created in the % capacity must name its actor', new.actor_capacity
      using errcode = 'check_violation';
  end if;

  -- THE 0075 RULE. A named capacity must be authored by the person it names.
  -- Checked for every caller including the service role, which is the only
  -- reason it is here rather than in the policy.
  if new.actor_capacity in ('client', 'practitioner', 'admin_support') then
    if auth.uid() is null then
      raise exception
        'a case event in the % capacity requires an authenticated actor; '
        'a service-role caller cannot author one', new.actor_capacity
        using errcode = 'insufficient_privilege';
    end if;
    if new.actor_user_id is distinct from auth.uid() then
      raise exception
        'a case event may only be attributed to its own author'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  -- A client cannot choose when NI received their report, only when the thing
  -- they are reporting happened.
  if new.actor_capacity = 'client' then
    new.created_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_case_event_authorship on public.case_events;
create trigger trg_enforce_case_event_authorship
  before insert on public.case_events
  for each row execute function public.enforce_case_event_authorship();

-- ─── 4. Append-only, structurally ───────────────────────────────────────────
-- For every role, service_role included. A clinical event log that a caller
-- can rewrite is not an event log.

create or replace function public.block_case_event_rewrite()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    -- THE ONE PERMITTED UPDATE, and the defect 0062's own tests caught: the
    -- actor_user_id FK is ON DELETE SET NULL, so erasing a person makes
    -- PostgreSQL issue exactly this UPDATE. An unconditional guard would
    -- refuse it and make a person impossible to erase. Every other column
    -- must be unchanged, so this cannot be used to launder a rewrite.
    if old.actor_user_id is not null
       and new.actor_user_id is null
       and new.case_id        is not distinct from old.case_id
       and new.event_type     is not distinct from old.event_type
       and new.source_table   is not distinct from old.source_table
       and new.source_id      is not distinct from old.source_id
       and new.event_payload  is not distinct from old.event_payload
       and new.created_at     is not distinct from old.created_at
       and new.occurred_at    is not distinct from old.occurred_at
       and new.actor_capacity is not distinct from old.actor_capacity
    then
      return new;
    end if;
    raise exception
      'case_events is append-only: record a new event instead of rewriting one'
      using errcode = 'check_violation';
  end if;

  -- DELETE. Refused while the case exists; permitted when the case itself is
  -- going, so deleting a case is not blocked by its own history.
  if exists (select 1 from public.client_cases cc where cc.id = old.case_id) then
    raise exception
      'case_events is append-only: an event cannot be deleted while its case exists'
      using errcode = 'check_violation';
  end if;
  return old;
end;
$$;

drop trigger if exists trg_block_case_event_rewrite on public.case_events;
create trigger trg_block_case_event_rewrite
  before update or delete on public.case_events
  for each row execute function public.block_case_event_rewrite();

comment on function public.enforce_case_event_authorship() is
  'Attribution must be earned. A named capacity (client, practitioner, '
  'admin_support) requires an authenticated actor and may only name that '
  'actor — enforced for the service role too, which RLS does not reach. '
  'Replaces the unapplied 0062, whose service-role path could attribute an '
  'event to an arbitrary person. See migration 0075 for the same rule on the '
  'testing switch.';
