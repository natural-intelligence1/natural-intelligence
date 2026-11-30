#!/usr/bin/env node
// ─── WP3 — the authority chain, end to end, under real enforcement ──────────
//
// Walks the whole intended operational sequence against a real PostgreSQL
// server with RLS genuinely on, each step performed by the actor who would
// really perform it:
//
//    1  provision a designated test identity
//    2  create the practitioner record
//    3  enable testing mode through the authorised operation
//    4  assign the canonical case role
//    5  establish the care link
//    6  verify applicable consent
//    7  exercise role-specific authority (actually sign)
//    8  end the assignment
//    9  clear the cast
//   10  disable testing mode
//
// Then it attacks the new 0074 policy from every direction that matters.
//
// WHY A SELF-ASSEMBLED SCHEMA
//
// The shared test scaffold enables RLS only on the case-taking tables, so it
// cannot answer a question about who may write a care link. This harness adds
// the REAL Production policies — copied verbatim from the live catalogue — on
// top of the scaffold and the real migrations 0071/0072/0073, so every refusal
// below comes from an actual policy or an actual trigger, never from a
// source-code assertion.
//
// `set local role` + `request.jwt.claim.sub` is how Supabase presents an
// authenticated user to Postgres, so wearing a hat here is the same thing the
// application does.
//
//   node packages/db/src/cockpit/concurrency/authorityChain.mjs
//   NI_APPLY_0074=1 ...   build WITH the proposed policy
//
// Loopback only, disposable database, synthetic fixtures. Production is never
// touched.

import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const MIGRATIONS = join(HERE, '../../../../../supabase/migrations')
const SCAFFOLD = join(HERE, '../__fixtures__/effectiveAuthorityScaffold.sql')

const PGHOST = process.env.PGHOST ?? '127.0.0.1'
const PGPORT = process.env.PGPORT ?? '55432'
const PGUSER = process.env.PGUSER ?? 'postgres'
const PGDATABASE = process.env.PGDATABASE ?? 'ni_chain'
const WITH_0074 = process.env.NI_APPLY_0074 === '1'

if (!['localhost', '127.0.0.1', '::1'].includes(PGHOST.toLowerCase())) {
  console.error(`REFUSED: PGHOST is "${PGHOST}". Loopback only.`); process.exit(1)
}
if (PGDATABASE === 'postgres' || PGDATABASE === 'template1') {
  console.error(`REFUSED: "${PGDATABASE}" is a maintenance database.`); process.exit(1)
}

const ADMIN   = '00000000-0000-4000-8000-00000000000a'
const CLIENT  = '00000000-0000-4000-8000-00000000000c'
const PT      = '00000000-0000-4000-8000-0000000000e2' // designated test practitioner
const OTHERP  = '00000000-0000-4000-8000-0000000000e7' // unrelated practitioner
const OUTSIDER= '00000000-0000-4000-8000-0000000000f1' // ordinary client
const CASE_T  = '00000000-0000-4000-8000-0000000000c1'

function psql(sql) {
  return new Promise((resolve) => {
    const p = spawn('psql', ['-X', '-q', '-A', '-t', '-F', '|', '-v', 'ON_ERROR_STOP=0',
      '-h', PGHOST, '-p', PGPORT, '-U', PGUSER, '-d', PGDATABASE],
      { stdio: ['pipe', 'pipe', 'pipe'] })
    let out = '', err = ''
    p.stdout.on('data', (d) => { out += d })
    p.stderr.on('data', (d) => { err += d })
    p.on('error', () => resolve({ rows: [], err: 'psql not found', failed: true }))
    p.on('close', () => {
      const failing = err.split('\n').filter((l) => /^(ERROR|FATAL|PANIC):/.test(l.trim()))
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
const as = (who, sql) => {
  const claim = who === 'service'
    ? ['', 'service_role'] : [who, 'authenticated']
  const hat = `set local role ${claim[1]};
    do $hat$ begin
      perform set_config('request.jwt.claim.sub', '${claim[0]}', true);
      perform set_config('request.jwt.claim.role', '${claim[1]}', true);
    end $hat$;`
  return `begin; ${hat} ${sql} commit;`
}

const strip = (p) =>
  readFileSync(p, 'utf8').split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')

// ─── Production RLS, copied verbatim from the live catalogue ────────────────

const SHIM = `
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

const PRODUCTION_RLS = `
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

const FIXTURES = `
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

// ─── Reporting ──────────────────────────────────────────────────────────────

const results = []
function step(n, title, pass, detail) {
  results.push({ n, title, pass, detail })
  const mark = pass === true ? ' OK ' : pass === false ? 'FAIL' : '????'
  console.log(`  [${mark}] ${n}. ${title}`)
  if (detail) console.log(`         ${detail}`)
}

// ─── Run ────────────────────────────────────────────────────────────────────

const probe = spawn('psql', ['--version'])
if (!await new Promise((r) => { probe.on('error', () => r(false)); probe.on('exit', (c) => r(c === 0)) })) {
  console.error('psql not found. Start the portable server first (see README.md).'); process.exit(2)
}

console.log('WP3 — authority chain under real database enforcement')
console.log(`target: ${PGUSER}@${PGHOST}:${PGPORT}/${PGDATABASE}  (loopback, disposable)`)
console.log(WITH_0074 ? 'schema: WITH proposed migration 0074' : 'schema: WITHOUT 0074 (baseline)')

const build = await psql([
  'drop schema if exists public cascade; drop schema if exists auth cascade; create schema public;',
  readFileSync(SCAFFOLD, 'utf8'),
  SHIM,
  strip(join(MIGRATIONS, '0071_effective_test_authority.sql')),
  strip(join(MIGRATIONS, '0072_non_clinical_contributor.sql')),
  strip(join(MIGRATIONS, '0073_authority_withdrawal_serialisation.sql')),
  PRODUCTION_RLS,
  WITH_0074 ? strip(join(MIGRATIONS, '0074_admin_may_create_care_link.sql')) : '',
  FIXTURES,
].join('\n'))
if (build.failed) { console.error('schema build failed:\n' + build.err); process.exit(1) }
console.log('schema ready.\n')

console.log('── THE TEN-STEP SEQUENCE ' + '─'.repeat(45))

// 1. Provision a designated test identity — the designation is the ADMIN's.
const s1 = await psql(as(ADMIN, `update public.profiles set is_test_data = true where id = '${PT}';`))
const s1chk = await psql(`select is_test_data from public.profiles where id='${PT}';`)
const s1audit = await psql(
  `select actor_id from public.audit_logs where action='profile.test_designation_changed' order by created_at desc limit 1;`)
step(1, 'Provision designated test identity', !s1.failed && s1chk.rows[0] === 't' && s1audit.rows[0] === ADMIN,
  s1.failed ? s1.err : `designated=${s1chk.rows[0]}, audited actor=${(s1audit.rows[0] ?? 'NULL').slice(0, 8)}`)

// 2. Practitioner record — service role; practitioners is service_role-only.
const s2 = await psql(as('service', `update public.practitioners set is_test_data = true where id = '${PT}';`))
const s2chk = await psql(`select is_test_data from public.practitioners where id='${PT}';`)
step(2, 'Create / verify practitioner record', !s2.failed && s2chk.rows[0] === 't',
  s2.failed ? s2.err : 'practitioner designated test')

// 3. Enable testing mode through the authorised operation.
const s3 = await psql(as('service',
  `update public.testing_mode set enabled = true, changed_by = '${ADMIN}';`))
const s3chk = await psql(`select enabled from public.testing_mode;`)
step(3, 'Enable testing mode (authorised operation)', !s3.failed && s3chk.rows[0] === 't',
  s3.failed ? s3.err : 'switch ON, attributed via changed_by')

// 4. Assign the canonical case role — as the ADMIN, which is what 0071 requires.
const s4 = await psql(as(ADMIN,
  `insert into public.case_team_roles (case_id, practitioner_id, team_role, assigned_by)
     values ('${CASE_T}','${PT}','lead','${ADMIN}');`))
const s4audit = await psql(
  `select actor_id from public.audit_logs where action='case_team_role.assigned' order by created_at desc limit 1;`)
step(4, 'Assign canonical case role', !s4.failed && s4audit.rows[0] === ADMIN,
  s4.failed ? s4.err : `assigned, audited actor=${(s4audit.rows[0] ?? 'NULL').slice(0, 8)}`)

// 5. Establish the care link — the step 0074 exists for.
const s5 = await psql(as(ADMIN,
  `insert into public.client_practitioner_links (client_id, practitioner_id)
     values ('${CLIENT}','${PT}');`))
step(5, 'Establish required care link', !s5.failed,
  s5.failed ? s5.err : 'care link created by the administrator')

// 6. Consent.
const s6 = await psql(as(ADMIN,
  `insert into public.consent_records (profile_id, consent_type, consented, context_practitioner_id)
     values ('${CLIENT}','practitioner_access', true, '${PT}');`))
const s6chk = await psql(`select public.has_practitioner_access_consent('${CLIENT}','${PT}');`)
step(6, 'Verify applicable consent', !s6.failed && s6chk.rows[0] === 't',
  s6.failed ? s6.err : 'consent present and readable by the spine')

// 7. Exercise role-specific authority — actually sign, as the practitioner.
const mk = await psql(as(PT,
  `insert into public.case_taking_sessions
     (case_id, consultation_seq, consultation_kind, started_by, state)
     values ('${CASE_T}', 1, 'initial', '${PT}', 'ready_for_sign_off');`))
const sid = (await psql(`select id, revision from public.case_taking_sessions limit 1;`)).rows[0] ?? ''
const [sessionId, revision] = sid.split('|')
let s7 = { failed: true, err: 'no session' }
let signed = '-'
if (sessionId) {
  s7 = await psql(as(PT,
    `select signed, coalesce(refusal,'-'), coalesce(override_used::text,'-')
       from public.sign_case_taking_session('${sessionId}', ${revision});`))
  signed = s7.rows[0] ?? '-'
}
const s7ok = !s7.failed && signed.startsWith('t')
const s7prov = await psql(
  `select override_used_at_signing, is_test_output, effective_role, signed_off_by
     from public.case_taking_sessions where id='${sessionId}';`)
step(7, 'Exercise role-specific authority (sign)', s7ok,
  s7ok ? `signed; provenance ${s7prov.rows[0]}`
       : `${mk.failed ? 'session: ' + mk.err + '; ' : ''}sign: ${signed} ${s7.err ?? ''}`)

// 8. End the assignment — attributed to the administrator by the trigger.
const s8 = await psql(as(ADMIN,
  `update public.case_team_roles set ended_at = now(), end_reason = 'walkthrough complete'
     where case_id='${CASE_T}' and practitioner_id='${PT}' and ended_at is null;`))
const s8audit = await psql(
  `select actor_id from public.audit_logs where action='case_team_role.ended' order by created_at desc limit 1;`)
step(8, 'End assignment', !s8.failed && s8audit.rows[0] === ADMIN,
  s8.failed ? s8.err : `ended, audited actor=${(s8audit.rows[0] ?? 'NULL').slice(0, 8)} (not NULL)`)

// 9. Clear the cast — ends roles, never deletes history.
const s9 = await psql(as(ADMIN,
  `update public.case_team_roles set ended_at = now(), end_reason = 'test cast cleared'
     where practitioner_id in (select id from public.practitioners where is_test_data)
       and ended_at is null;`))
const s9hist = await psql(`select count(*) from public.case_team_roles;`)
const s9sig = await psql(`select count(*) from public.case_taking_sessions where signed_off_at is not null;`)
step(9, 'Clear cast (history preserved)', !s9.failed && Number(s9hist.rows[0]) > 0 && Number(s9sig.rows[0]) === 1,
  s9.failed ? s9.err : `${s9hist.rows[0]} role row(s) retained, ${s9sig.rows[0]} signature retained`)

// 10. Disable testing mode.
const s10 = await psql(as('service',
  `update public.testing_mode set enabled = false, changed_by = '${ADMIN}';`))
const s10chk = await psql(`select enabled from public.testing_mode;`)
step(10, 'Disable testing mode', !s10.failed && s10chk.rows[0] === 'f',
  s10.failed ? s10.err : 'switch OFF; override authority withdrawn')

// ─── 0074 policy scope ──────────────────────────────────────────────────────

console.log('\n── 0074 POLICY SCOPE: can anyone else reach a care link? ' + '─'.repeat(13))

await psql(as(ADMIN, `update public.testing_mode set enabled = true, changed_by = '${ADMIN}';`))

// An INSERT blocked by RLS raises; an UPDATE or DELETE blocked by RLS simply
// matches no rows and succeeds silently. Reading only the error would score
// that silence as success, so mutations are made to RETURN their rows and a
// zero-row result counts as refused.
const neg = async (label, who, sql, expectRefused = true) => {
  const counted = /^s*(update|delete)/i.test(sql.trim())
    ? sql.trim().replace(/;s*$/, ' returning 1;')
    : sql
  const r = await psql(as(who, counted))
  const changed = r.rows.filter((x) => x === '1').length
  const refused = r.failed || (/^s*(update|delete)/i.test(sql.trim()) && changed === 0)
  const ok = expectRefused ? refused : !refused
  step('·', label, ok,
    r.failed ? `refused: ${r.err.slice(0, 80)}`
             : refused ? 'refused: RLS matched no rows'
                       : `ACCEPTED (${changed} row(s) changed)`)
  return ok
}

await neg('ordinary client cannot create a care link', OUTSIDER,
  `insert into public.client_practitioner_links (client_id, practitioner_id)
     values ('${CLIENT}','${PT}');`)

await neg('a practitioner cannot create their own care link', PT,
  `insert into public.client_practitioner_links (client_id, practitioner_id)
     values ('${CLIENT}','${PT}');`)

await neg('an unrelated practitioner cannot end somebody else\'s care link', OTHERP,
  `update public.client_practitioner_links set ended_at = now()
     where practitioner_id = '${PT}';`)

await neg('an ordinary client cannot delete a care link', OUTSIDER,
  `delete from public.client_practitioner_links where practitioner_id = '${OTHERP}';`)

await neg('the service role still cannot make a test assignment (no uid)', 'service',
  `insert into public.case_team_roles (case_id, practitioner_id, team_role, assigned_by)
     values ('${CASE_T}','${PT}','care_team','${ADMIN}');`)

// An admin must still NOT be able to link an ineligible practitioner who is
// not designated test — the policy grants reach, not authority.
await psql(`update public.profiles set is_test_data = false where id = '${OTHERP}';
             delete from public.client_practitioner_links where practitioner_id = '${OTHERP}';`)
await neg('an admin cannot link an ineligible, NON-test practitioner', ADMIN,
  `insert into public.client_practitioner_links (client_id, practitioner_id)
     values ('${CLIENT}','${OTHERP}');`)

await neg('an ordinary user cannot grant themselves test identity', OUTSIDER,
  `update public.profiles set is_test_data = true where id = '${OUTSIDER}';`)

await neg('an ordinary user cannot designate a case as test data', OUTSIDER,
  `update public.client_cases set is_test_data = true where id = '${CASE_T}';`)

await neg('an ordinary user cannot flip the testing switch', OUTSIDER,
  `update public.testing_mode set enabled = false, changed_by = '${OUTSIDER}';`)

// ─── Summary ────────────────────────────────────────────────────────────────

const chain = results.filter((r) => typeof r.n === 'number')
const scope = results.filter((r) => r.n === '·')
const chainPass = chain.filter((r) => r.pass === true).length
const scopePass = scope.filter((r) => r.pass === true).length

console.log('\n' + '═'.repeat(70))
console.log(`ten-step chain : ${chainPass}/${chain.length}`)
console.log(`0074 scope     : ${scopePass}/${scope.length}`)
console.log('═'.repeat(70))
if (chainPass < chain.length) {
  console.log('\nA FAILED STEP means the intended operational sequence cannot be completed.')
  for (const r of chain.filter((x) => x.pass !== true)) {
    console.log(`  ${r.n}. ${r.title} — ${r.detail}`)
  }
}
process.exit(chainPass === chain.length && scopePass === scope.length ? 0 : 1)
