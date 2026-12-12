#!/usr/bin/env node
// ─── WP3 — Production test-cast architecture check ──────────────────────────
//
// Proves the care-link deadlock, and that migration 0074 resolves it.
//
// THE CLAIM UNDER TEST
//
// A designated test practitioner cannot be given the care link that every
// clinical authority path requires, because the two layers that guard it
// admit nobody between them:
//
//   service role    passes RLS (cpl_service_all) but fails
//                   enforce_practitioner_assignable(), which needs
//                   auth.uid() to be an admin
//   administrator   passes the trigger but fails RLS, because
//                   client_practitioner_links has no admin policy
//
// Each layer is individually correct. Together they lock the door.
//
// This builds the REAL policy and trigger shapes taken from Production, runs
// both insert attempts under genuine RLS (set role authenticated / set local
// request.jwt.claims), then applies 0074 and runs them again.
//
//   node packages/db/src/cockpit/concurrency/careLinkDeadlock.mjs
//
// Loopback only, disposable database, synthetic fixtures. Production is never
// touched.

import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const M0074 = join(HERE, '../../../../../supabase/migrations/0074_admin_may_create_care_link.sql')

const PGHOST = process.env.PGHOST ?? '127.0.0.1'
const PGPORT = process.env.PGPORT ?? '55432'
const PGUSER = process.env.PGUSER ?? 'postgres'
const PGDATABASE = process.env.PGDATABASE ?? 'ni_carelink'

if (!['localhost', '127.0.0.1', '::1'].includes(PGHOST.toLowerCase())) {
  console.error(`REFUSED: PGHOST is "${PGHOST}". Loopback only.`)
  process.exit(1)
}

const ADMIN = '00000000-0000-4000-8000-00000000000a'
const CLIENT = '00000000-0000-4000-8000-00000000000c'
const PT = '00000000-0000-4000-8000-0000000000e2' // test practitioner, ineligible

function psql(sql) {
  return new Promise((resolve) => {
    const p = spawn('psql', [
      '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=0',
      '-h', PGHOST, '-p', PGPORT, '-U', PGUSER, '-d', PGDATABASE,
    ], { stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    p.stdout.on('data', (d) => { out += d })
    p.stderr.on('data', (d) => { err += d })
    p.on('error', () => resolve({ out: '', err: 'psql not found', failed: true }))
    p.on('close', () => {
      const failing = err.split('\n').filter((l) => /^(ERROR|FATAL|PANIC):/.test(l.trim())).join('; ')
      resolve({ out: out.trim(), err: failing, failed: Boolean(failing) })
    })
    p.stdin.end(sql)
  })
}

/**
 * The real shapes, lifted from Production:
 *   · cpl_service_all           FOR ALL USING (auth.role() = 'service_role')
 *   · cpl_practitioner_select   SELECT, own active links
 *   · enforce_practitioner_assignable() — the 0072 version
 * plus the minimum tables they touch. auth.uid()/auth.role() read the JWT
 * claims, exactly as Supabase does, so `set role authenticated` genuinely
 * exercises RLS rather than bypassing it.
 */
const SCHEMA = `
drop schema if exists public cascade; drop schema if exists auth cascade;
create schema public; create schema auth;
do $$ begin
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
end $$;
grant usage on schema public to authenticated, service_role, anon;

create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create or replace function auth.role() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'authenticated')
$$;

create table public.profiles (
  id uuid primary key, role text not null default 'user', is_test_data boolean not null default false);
create table public.practitioners (
  id uuid primary key references public.profiles(id), is_test_data boolean not null default false);
create table public.testing_mode (
  id boolean primary key default true, enabled boolean not null default false);
insert into public.testing_mode (id, enabled) values (true, true);

create table public.client_practitioner_links (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id),
  practitioner_id uuid not null references public.profiles(id),
  ended_at timestamptz);

create or replace function public.is_admin() returns boolean
  language sql stable security definer as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;

-- Ineligible by construction: the stub always refuses, which is the state a
-- freshly created test identity is in.
create or replace function public.practitioner_assignment_eligibility(p_practitioner_id uuid)
returns table (eligible boolean, reasons text[]) language sql stable as $$
  select false, array['credential_missing']::text[] $$;
create or replace function public.contributor_eligibility(p_practitioner_id uuid)
returns table (eligible boolean, blockers text[]) language sql stable as $$
  select false, array['scope_missing']::text[] $$;

-- The 0072 trigger, verbatim in substance.
create or replace function public.enforce_practitioner_assignable()
returns trigger language plpgsql security definer set search_path to 'public' as $$
DECLARE
  v_eligible BOOLEAN; v_reasons TEXT[]; v_contrib BOOLEAN;
  v_actor UUID := auth.uid(); v_switch BOOLEAN; v_p_test BOOLEAN; v_c_test BOOLEAN;
BEGIN
  SELECT e.eligible, e.reasons INTO v_eligible, v_reasons
    FROM public.practitioner_assignment_eligibility(NEW.practitioner_id) e;
  IF v_eligible IS NOT TRUE THEN
    SELECT c.eligible INTO v_contrib FROM public.contributor_eligibility(NEW.practitioner_id) c;
    v_eligible := coalesce(v_contrib, false);
  END IF;
  IF v_eligible IS NOT TRUE THEN
    SELECT t.enabled INTO v_switch FROM public.testing_mode t;
    SELECT p.is_test_data INTO v_p_test FROM public.profiles p WHERE p.id = NEW.practitioner_id;
    SELECT p.is_test_data INTO v_c_test FROM public.profiles p WHERE p.id = NEW.client_id;
    IF NOT (coalesce(v_switch,false) AND coalesce(v_p_test,false) AND coalesce(v_c_test,false)
            AND v_actor IS NOT NULL
            AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_actor AND p.role = 'admin'))
    THEN
      RAISE EXCEPTION 'practitioner not assignable: %', array_to_string(v_reasons, ', ')
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;

create trigger trg_practitioner_assignable
  before insert on public.client_practitioner_links
  for each row execute function public.enforce_practitioner_assignable();

alter table public.client_practitioner_links enable row level security;
create policy cpl_service_all on public.client_practitioner_links
  for all using (auth.role() = 'service_role');
create policy cpl_practitioner_select_active on public.client_practitioner_links
  for select using (practitioner_id = auth.uid() and ended_at is null);

grant select, insert, update, delete on public.client_practitioner_links to authenticated, service_role;
grant select on public.profiles, public.practitioners, public.testing_mode to authenticated, service_role;

insert into public.profiles (id, role, is_test_data) values
  ('${ADMIN}','admin',true), ('${CLIENT}','user',true), ('${PT}','practitioner',true);
insert into public.practitioners (id, is_test_data) values ('${PT}', true);
`

/** Attempt the insert wearing a particular hat, under genuine RLS. */
const attempt = (who) => `
  begin;
  ${who === 'admin'
    ? `set local role authenticated;
       set local request.jwt.claim.sub = '${ADMIN}';
       set local request.jwt.claim.role = 'authenticated';`
    : `set local role service_role;
       set local request.jwt.claim.sub = '';
       set local request.jwt.claim.role = 'service_role';`}
  insert into public.client_practitioner_links (client_id, practitioner_id)
    values ('${CLIENT}','${PT}');
  commit;
  select count(*) from public.client_practitioner_links;
`

function classify(r) {
  if (!r.failed) return { ok: true, why: 'accepted' }
  if (/row-level security|violates row-level/i.test(r.err)) return { ok: false, why: 'REFUSED BY RLS' }
  if (/not assignable/i.test(r.err)) return { ok: false, why: 'REFUSED BY TRIGGER (no admin uid)' }
  return { ok: false, why: r.err.slice(0, 90) }
}

async function round(label) {
  const a = classify(await psql(attempt('admin')))
  await psql('truncate public.client_practitioner_links;')
  const s = classify(await psql(attempt('service')))
  await psql('truncate public.client_practitioner_links;')
  console.log(`\n${label}`)
  console.log(`  as an administrator : ${a.ok ? 'ACCEPTED' : a.why}`)
  console.log(`  as the service role : ${s.ok ? 'ACCEPTED' : s.why}`)
  return { admin: a.ok, service: s.ok }
}

const probe = spawn('psql', ['--version'])
if (!await new Promise((r) => { probe.on('error', () => r(false)); probe.on('exit', (c) => r(c === 0)) })) {
  console.error('psql not found. Start the portable server first (see README.md).')
  process.exit(2)
}

console.log('WP3 — Production test-cast architecture check: the care link')
console.log(`target: ${PGUSER}@${PGHOST}:${PGPORT}/${PGDATABASE}  (loopback, disposable)`)

// ── IS THE DATABASE ACTUALLY THERE? ───────────────────────────────────────
//
// It must be asked, because the answer is not visible in the output
// otherwise. A missing database makes psql print "psql: error: connection
// to server ... failed" — lowercase, and not the "ERROR:" prefix the failure
// detector below looks for. So every statement "succeeded", the schema built
// into nothing, both insert rounds returned their defaults, and this harness
// printed "the deadlock did NOT reproduce. The finding does not stand as
// described" — about a migration already applied to Production.
//
// Creating it here would hide the same mistake. It reports and stops.
const reach = await psql(`select current_database();`)
if (reach.failed || reach.out.trim() !== PGDATABASE) {
  console.error(`\nCannot reach ${PGDATABASE} on ${PGHOST}:${PGPORT}.`)
  console.error('Create it first:')
  console.error(`  createdb -h ${PGHOST} -p ${PGPORT} -U ${PGUSER} ${PGDATABASE}`)
  // A connection failure never reaches reach.err, because the detector above
  // only keeps lines starting ERROR/FATAL/PANIC and psql writes
  // "psql: error: connection ... failed". Hence comparing the DATABASE NAME
  // rather than trusting the failure flag.
  if (reach.err) console.error(`\npsql said: ${reach.err.trim().split('\n')[0]}`)
  process.exit(2)
}

const built = await psql(SCHEMA)
if (built.failed) { console.error('schema build failed:\n' + built.err); process.exit(1) }

const before = await round('BEFORE 0074 — the deadlock')

const applied = await psql(
  readFileSync(M0074, 'utf8').split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n'),
)
if (applied.failed) { console.error('0074 failed to apply:\n' + applied.err); process.exit(1) }

const after = await round('AFTER 0074 — an administrator may create the link')

const deadlockProven = !before.admin && !before.service
const resolved = after.admin

console.log('\n' + '═'.repeat(70))
console.log(`deadlock reproduced before 0074 : ${deadlockProven ? 'YES' : 'no'}`)
console.log(`resolved by 0074                : ${resolved ? 'YES' : 'no'}`)
console.log(`service role still refused      : ${after.service ? 'NO - unexpected' : 'yes (trigger unchanged)'}`)
console.log('═'.repeat(70))

if (!deadlockProven) console.log('\nThe deadlock did NOT reproduce. The finding does not stand as described.')
if (deadlockProven && !resolved) console.log('\n0074 does NOT resolve it. Do not apply.')

process.exit(deadlockProven && resolved ? 0 : 1)
