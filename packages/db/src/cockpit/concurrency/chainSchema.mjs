// ─── Shared schema and actors for the WP3 database harnesses ───────────────
//
// authorityChain.mjs and castAndSwitch.mjs must test against the SAME schema,
// or a pass in one says nothing about the other. Everything they share lives
// here: the connection, the synthetic actors, the Production RLS copied from
// the live catalogue, and the shim that supplies what the scaffold omits.

import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
export const HERE = dirname(fileURLToPath(import.meta.url))
export const MIGRATIONS = join(HERE, '../../../../../supabase/migrations')
export const SCAFFOLD = join(HERE, '../__fixtures__/effectiveAuthorityScaffold.sql')

export const PGHOST = process.env.PGHOST ?? '127.0.0.1'
export const PGPORT = process.env.PGPORT ?? '55432'
export const PGUSER = process.env.PGUSER ?? 'postgres'
export const PGDATABASE = process.env.PGDATABASE ?? 'ni_chain'
const WITH_0074 = process.env.NI_APPLY_0074 === '1'

if (!['localhost', '127.0.0.1', '::1'].includes(PGHOST.toLowerCase())) {
  console.error(`REFUSED: PGHOST is "${PGHOST}". Loopback only.`); process.exit(1)
}
if (PGDATABASE === 'postgres' || PGDATABASE === 'template1') {
  console.error(`REFUSED: "${PGDATABASE}" is a maintenance database.`); process.exit(1)
}

export const ADMIN   = '00000000-0000-4000-8000-00000000000a'
export const CLIENT  = '00000000-0000-4000-8000-00000000000c'
export const PT      = '00000000-0000-4000-8000-0000000000e2' // designated test practitioner
export const OTHERP  = '00000000-0000-4000-8000-0000000000e7' // unrelated practitioner
export const OUTSIDER = '00000000-0000-4000-8000-0000000000f1' // ordinary client
export const CASE_T  = '00000000-0000-4000-8000-0000000000c1'

export function psql(sql) {
  return new Promise((resolve) => {
    const p = spawn('psql', ['-X', '-q', '-A', '-t', '-F', '|', '-v', 'ON_ERROR_STOP=0',
      '-h', PGHOST, '-p', PGPORT, '-U', PGUSER, '-d', PGDATABASE],
      { stdio: ['pipe', 'pipe', 'pipe'] })
    let out = '', err = ''
    p.stdout.on('data', (d) => { out += d })
    p.stderr.on('data', (d) => { err += d })
    p.on('error', () => resolve({ rows: [], err: 'psql not found', failed: true }))
    p.on('close', () => {
      // A CONNECTION failure is also a failure. psql reports it lowercase as
      // "psql: error: connection to server ... failed", which an
      // ERROR:/FATAL:/PANIC: filter does not match — so every statement looked
      // like it had succeeded against a database that was never there.
      const failing = err.split('\n')
        .filter((l) => /^(ERROR|FATAL|PANIC):/.test(l.trim()) || /^psql: error:/i.test(l.trim()))
        .join('; ').replace(/^ERROR:\s*/, '')
      resolve({
        rows: out.trim().split('\n').map((l) => l.trim()).filter(Boolean),
        err: failing, failed: Boolean(failing),
      })
    })
    p.stdin.end(sql)
  })
}

/** Run a statement wearing a hat, under genuine RLS. */
// set_config() as a SELECT emits a result row of its own, which would be
// read as the answer to the statement under test. A DO block sets the claim
// silently, so rows[0] is always the real result.
export const as = (who, sql) => {
  const claim = who === 'service'
    ? ['', 'service_role'] : [who, 'authenticated']
  const hat = `set local role ${claim[1]};
    do $hat$ begin
      perform set_config('request.jwt.claim.sub', '${claim[0]}', true);
      perform set_config('request.jwt.claim.role', '${claim[1]}', true);
    end $hat$;`
  return `begin; ${hat} ${sql} commit;`
}

export const strip = (p) =>
  readFileSync(p, 'utf8').split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')

// ─── Production RLS, copied verbatim from the live catalogue ────────────────

export const SHIM = `
  -- The scaffold's auth.uid() reads test.auth_uid. Supabase sets
  -- request.jwt.claim.sub, which is what this harness uses so that
  -- setting the role to authenticated exercises RLS the way production does.
  -- Accept either, so the scaffold's own helpers keep working too.
  create or replace function auth.uid() returns uuid language sql stable as $au$
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      nullif(current_setting('test.auth_uid', true), ''))::uuid $au$;
  create or replace function auth.role() returns text language sql stable as $ar$
    select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
                    'authenticated') $ar$;

  alter table public.practitioners
    add column if not exists display_name                    text,
    add column if not exists registration_status             text,
    add column if not exists credentials_verification_status text,
    add column if not exists scope_status                    text,
    add column if not exists indemnity_required              boolean,
    add column if not exists insurance_expiry                date,
    add column if not exists insurance_provider              text,
    add column if not exists category                        text;

  create table if not exists public.consent_records (
    id uuid primary key default gen_random_uuid(),
    profile_id uuid, consent_type text not null, consented boolean,
    consented_at timestamptz default now(), withdrawn_at timestamptz,
    context_practitioner_id uuid, created_at timestamptz not null default now());

  create or replace function public.has_practitioner_access_consent(
    p_member_id uuid, p_practitioner_id uuid)
  returns boolean language sql stable security definer set search_path to 'public' as $hc$
    select exists (select 1 from public.consent_records c
      where c.profile_id = p_member_id and c.consent_type = 'practitioner_access'
        and c.context_practitioner_id = p_practitioner_id
        and c.consented is true and c.withdrawn_at is null) $hc$;
`

export const PRODUCTION_RLS = `
  create or replace function public.is_admin() returns boolean
    language sql stable security definer as $ia$
    select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $ia$;

  alter table public.profiles                  enable row level security;
  alter table public.practitioners             enable row level security;
  alter table public.client_cases              enable row level security;
  alter table public.case_team_roles           enable row level security;
  alter table public.client_practitioner_links enable row level security;
  alter table public.consent_records           enable row level security;
  alter table public.testing_mode              enable row level security;

  create policy "Admin full access to profiles" on public.profiles
    for all using (public.is_admin());
  create policy "Users can update own profile" on public.profiles
    for update using (auth.uid() = id);
  create policy profiles_read_self on public.profiles
    for select using (auth.uid() = id);

  create policy practitioners_service_all on public.practitioners
    for all using (auth.role() = 'service_role');
  create policy client_cases_service_all on public.client_cases
    for all using (auth.role() = 'service_role');
  -- Production also has this, and this copy was missing it. A client reading
  -- their own case row is the clause 0076's client INSERT policy depends on,
  -- so without it every legitimate client write was refused. The existing
  -- harnesses never noticed because they test practitioner access.
  create policy client_cases_member_select on public.client_cases
    for select using (auth.uid() = client_id);

  create policy "Admin manage case team roles" on public.case_team_roles
    for all using (public.is_admin());
  create policy "Practitioner reads own case roles" on public.case_team_roles
    for select to authenticated
    using ((practitioner_id = auth.uid()) or (supervisor_id = auth.uid()));

  create policy cpl_service_all on public.client_practitioner_links
    for all using (auth.role() = 'service_role');
  create policy cpl_practitioner_select_active on public.client_practitioner_links
    for select using (practitioner_id = auth.uid() and ended_at is null);

  create policy "Admin full access to consent records" on public.consent_records
    for all using (public.is_admin());
  create policy "Users can view own consent records" on public.consent_records
    for select using (profile_id = auth.uid());

  create policy "Admins read testing mode" on public.testing_mode
    for select using (exists (select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'));

  -- Supabase's service_role genuinely bypasses RLS; a plain Postgres role
  -- does not. Without this the harness would show policy refusals that
  -- production never experiences, and every service-role step would fail
  -- silently by matching zero rows.
  alter role service_role bypassrls;
  grant usage on schema public to authenticated, service_role;
  grant select, insert, update, delete on public.profiles, public.practitioners,
    public.client_cases, public.case_team_roles, public.client_practitioner_links,
    public.consent_records, public.testing_mode to authenticated, service_role;
`

export const FIXTURES = `
  select set_config('request.jwt.claim.sub','',true);
  insert into public.profiles (id, role, is_test_data) values
    ('${ADMIN}','admin',true), ('${CLIENT}','user',true),
    ('${PT}','practitioner',false), ('${OTHERP}','practitioner',false),
    ('${OUTSIDER}','user',false)
    on conflict (id) do nothing;
  insert into public.practitioners (id, status, is_active, is_test_data) values
    ('${PT}','active',true,false), ('${OTHERP}','active',true,false)
    on conflict (id) do nothing;
  insert into public.client_cases (id, client_id, status, is_test_data)
    values ('${CASE_T}','${CLIENT}','active',true) on conflict (id) do nothing;
  -- PT is NOT professionally eligible: absent evidence only, which is what a
  -- freshly provisioned test identity looks like.
  insert into public.test_eligibility (practitioner_id, case_role, eligible, blockers) values
    ('${PT}','lead',false,'{credential_missing}'),
    ('${OTHERP}','lead',false,'{credential_missing}')
    on conflict (practitioner_id, case_role) do update
      set eligible = excluded.eligible, blockers = excluded.blockers;
  -- An unrelated, already-established care link, used to prove 0074 does not
  -- let anybody reach somebody else's.
  -- Seeded while OTHERP is still eligible, then withdrawn: the trigger is
  -- real and would refuse an ineligible link, which is the point.
  update public.test_eligibility set eligible = true, blockers = '{}'
    where practitioner_id = '${OTHERP}';
  insert into public.client_practitioner_links (client_id, practitioner_id)
    values ('${CLIENT}','${OTHERP}');
  update public.test_eligibility set eligible = false, blockers = '{credential_missing}'
    where practitioner_id = '${OTHERP}';
`

// ─── Verification integrity ─────────────────────────────────────────────────
//
// Three failures used to look exactly like a passing run, and each one cost a
// false reading that was reported as fact:
//
//   * the database was missing, so every statement "succeeded" against nothing
//   * a fixture insert was refused, so scenarios drew conclusions about
//     locking from rows that had never been inserted
//   * a write matched no rows, so a guard appeared to hold when in truth there
//     was nothing there to guard
//
// These three helpers make each of them loud. They belong here, in the module
// every harness already imports, so none of them can forget.

/**
 * Refuse to run unless the INTENDED database answers. Never creates it: that
 * would hide the same mistake behind a convenience.
 */
export async function requireDatabase(label = 'harness') {
  const reach = await psql('select current_database();')
  const got = reach.rows[0]?.trim()
  if (reach.failed || got !== PGDATABASE) {
    console.error(`\n${label}: cannot reach ${PGDATABASE} on ${PGHOST}:${PGPORT}.`)
    if (reach.err) console.error(`psql said: ${reach.err.split(';')[0].trim()}`)
    else if (got) console.error(`connected to "${got}" instead — wrong target.`)
    console.error(`\nStart the server, then create it:\n  pg_ctl -D C:/pg-ni/data -o "-p ${PGPORT}" -l C:/pg-ni/log/pg.log start\n  createdb -h ${PGHOST} -p ${PGPORT} -U ${PGUSER} ${PGDATABASE}\n`)
    process.exit(2)
  }
  return got
}

/** Set-up that must work. A refused fixture is not a test result. */
export async function seed(sql, what) {
  const r = await psql(sql)
  if (r.failed) {
    console.error(`\nFIXTURE FAILED — ${what}\n  ${r.err}\n`)
    console.error('Every scenario after this would report on rows that do not exist.')
    process.exit(3)
  }
  return r
}

/**
 * A write whose row count is part of the claim. "No error" is not success
 * when the statement was supposed to change something: a conditional WHERE
 * that stopped matching looks identical to a guard working correctly.
 */
export function mustAffect(result, expected, what) {
  const n = Number(String(result.rows[0] ?? '').trim())
  if (result.failed) return { ok: false, why: `${what}: refused — ${result.err}` }
  if (!Number.isFinite(n)) return { ok: false, why: `${what}: no row count returned` }
  if (n !== expected) return { ok: false, why: `${what}: affected ${n} rows, expected ${expected}` }
  return { ok: true, why: `${what}: ${n} row(s), as expected` }
}
