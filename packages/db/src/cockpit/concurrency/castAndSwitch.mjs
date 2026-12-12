#!/usr/bin/env node
// ─── WP3 — atomic cast operations, and the switch behind an operation ───────
//
// Covers the parts of WP3 that 0075 exists for, all against a real server
// with RLS engaged:
//
//   A. the narrowed 0074 grants exactly three operations and no more
//   B. the master switch can no longer be attributed to anybody but the
//      authenticated administrator who changed it
//   C. the activation hold is a database fact an application cannot lift
//   D. loading the test cast is ALL-OR-NOTHING — deliberate failure is
//      injected at each stage and the absence of partial state is proven
//   E. loading twice changes nothing the second time
//   F. clearing ends and never deletes, preserves unrelated assignments,
//      and works with the switch OFF
//
//   node packages/db/src/cockpit/concurrency/castAndSwitch.mjs
//
// Loopback only, disposable database, synthetic fixtures. Production is never
// touched.

import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  MIGRATIONS, SCAFFOLD, PGHOST, PGPORT, PGUSER, PGDATABASE,
  ADMIN, CLIENT, PT, OTHERP, OUTSIDER, CASE_T,
  psql, as, strip, SHIM, PRODUCTION_RLS, FIXTURES,
  requireDatabase,
} from './chainSchema.mjs'

const ADMIN2 = '00000000-0000-4000-8000-00000000000b'
const CAST_A = '00000000-0000-4000-8000-0000000000a1'
const CAST_B = '00000000-0000-4000-8000-0000000000a2'
const GHOST  = '00000000-0000-4000-8000-0000000000ff' // no profile exists

const results = []
function check(group, title, pass, detail) {
  results.push({ group, title, pass })
  console.log(`  [${pass ? ' OK ' : 'FAIL'}] ${title}`)
  if (detail) console.log(`         ${detail}`)
}

/** Count everything the cast load could possibly have left behind. */
async function footprint() {
  const r = await psql(`select
      (select count(*) from public.case_team_roles where ended_at is null),
      (select count(*) from public.client_practitioner_links where ended_at is null),
      (select count(*) from public.profiles where is_test_data),
      (select count(*) from public.practitioners where is_test_data);`)
  return (r.rows[0] ?? '').split('|').map(Number)
}
const sameFootprint = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])

// An INSERT blocked by RLS raises; an UPDATE or DELETE blocked by RLS simply
// matches no rows and succeeds silently. Every mutation below carries
// `returning 1`, so the absence of that row is the refusal.
const refused = (r) => r.failed || !r.rows.includes('1')

const probe = spawn('psql', ['--version'])
if (!await new Promise((r) => { probe.on('error', () => r(false)); probe.on('exit', (c) => r(c === 0)) })) {
  console.error('psql not found. Start the portable server first (see README.md).'); process.exit(2)
}

console.log('WP3 — atomic cast operations and the switch operation')
console.log(`target: ${PGUSER}@${PGHOST}:${PGPORT}/${PGDATABASE}  (loopback, disposable)`)

// Refuse to run unless the intended database answers. A missing one used to
// look like a passing run: psql reports it lowercase, so every statement
// "succeeded" against nothing and the harness reported a confident finding.
await requireDatabase('cast and switch')

const build = await psql([
  'drop schema if exists public cascade; drop schema if exists auth cascade; create schema public;',
  readFileSync(SCAFFOLD, 'utf8'),
  SHIM,
  strip(join(MIGRATIONS, '0071_effective_test_authority.sql')),
  strip(join(MIGRATIONS, '0072_non_clinical_contributor.sql')),
  strip(join(MIGRATIONS, '0073_authority_withdrawal_serialisation.sql')),
  PRODUCTION_RLS,
  strip(join(MIGRATIONS, '0074_admin_may_create_care_link.sql')),
  strip(join(MIGRATIONS, '0075_attribution_must_be_earned.sql')),
  FIXTURES,
  // A second admin, and two cast identities whose accounts already exist —
  // the loader designates and assigns; it never creates an identity.
  `insert into public.profiles (id, role, is_test_data) values
     ('${ADMIN2}','admin',true), ('${CAST_A}','practitioner',false), ('${CAST_B}','practitioner',false)
     on conflict (id) do nothing;
   insert into public.test_eligibility (practitioner_id, case_role, eligible, blockers) values
     ('${CAST_A}','lead',false,'{credential_missing}'),
     ('${CAST_A}','care_team',false,'{credential_missing}'),
     ('${CAST_B}','care_team',false,'{credential_missing}'),
     ('${CAST_B}','student',false,'{credential_missing}')
     on conflict (practitioner_id, case_role) do update
       set eligible = excluded.eligible, blockers = excluded.blockers;
   grant execute on all functions in schema public to authenticated, service_role;`,
].join('\n'))
if (build.failed) { console.error('schema build failed:\n' + build.err); process.exit(1) }
console.log('schema ready (0071–0075).\n')

// ─── A. 0074 is exactly three operations ────────────────────────────────────

console.log('── A. the narrowed 0074 grants no more than it must ' + '─'.repeat(18))

// Section A is about the POLICY, not about eligibility, so the practitioner
// it uses is made genuinely eligible first. Otherwise the trigger refuses and
// the test would pass or fail for the wrong reason.
await psql(`update public.test_eligibility set eligible = true, blockers = '{}'
              where practitioner_id = '${OTHERP}';
            delete from public.client_practitioner_links where practitioner_id = '${OTHERP}';`)

const admInsert = await psql(as(ADMIN,
  `insert into public.client_practitioner_links (client_id, practitioner_id)
     values ('${CLIENT}','${OTHERP}') returning 1;`))
check('A', 'an administrator MAY insert a care link', !admInsert.failed,
  admInsert.failed ? admInsert.err.slice(0, 80) : 'accepted')

const admSelect = await psql(as(ADMIN, `select count(*) from public.client_practitioner_links;`))
check('A', 'an administrator MAY read care links', !admSelect.failed && Number(admSelect.rows[0]) > 0,
  `${admSelect.rows[0]} visible`)

const admUpdate = await psql(as(ADMIN,
  `update public.client_practitioner_links set ended_at = now()
     where practitioner_id = '${OTHERP}' and ended_at is null returning 1;`))
check('A', 'an administrator MAY end a care link', !admUpdate.failed && admUpdate.rows.includes('1'),
  admUpdate.failed ? admUpdate.err.slice(0, 80) : 'ended')

const admDelete = await psql(as(ADMIN,
  `delete from public.client_practitioner_links where practitioner_id = '${OTHERP}' returning 1;`))
const deleteRefused = admDelete.failed || !admDelete.rows.includes('1')
check('A', 'an administrator MAY NOT delete a care link', deleteRefused,
  deleteRefused ? 'refused — a care link is ended, never removed' : 'DELETED (bad)')

// ─── B & C. the switch ──────────────────────────────────────────────────────

console.log('\n── B/C. the switch: derived actor, and a hold no app can lift ' + '─'.repeat(8))

const holdOn = await psql(as(ADMIN, `select refusal from public.set_testing_mode(true);`))
check('B', 'enabling is refused while the activation hold stands',
  holdOn.rows[0] === 'activation_hold', `refusal=${holdOn.rows[0]}`)

const liftByAdmin = await psql(as(ADMIN,
  `update public.testing_mode set activation_allowed = true, changed_by='${ADMIN}' returning 1;`))
check('C', 'an administrator MAY NOT lift the activation hold', refused(liftByAdmin),
  refused(liftByAdmin)
    ? (liftByAdmin.failed ? liftByAdmin.err.slice(0, 70) : 'refused: RLS matched no rows')
    : 'LIFTED (bad)')

const liftBySvc = await psql(as('service',
  `update public.testing_mode set activation_allowed = true, changed_by='${ADMIN}' returning 1;`))
check('C', 'the service role MAY NOT lift the activation hold', refused(liftBySvc),
  refused(liftBySvc)
    ? (liftBySvc.failed ? liftBySvc.err.slice(0, 70) : 'refused: RLS matched no rows')
    : 'LIFTED (bad)')

// Only a migration owner — no JWT at all — may lift it.
const liftByMigration = await psql(
  `update public.testing_mode set activation_allowed = true, changed_by='${ADMIN}';`)
check('C', 'a migration MAY lift the activation hold', !liftByMigration.failed,
  liftByMigration.failed ? liftByMigration.err.slice(0, 70) : 'lifted by the table owner')

const svcSwitch = await psql(as('service',
  `update public.testing_mode set enabled = true, changed_by = '${ADMIN}' returning 1;`))
check('B', 'the service role MAY NOT change the switch directly', refused(svcSwitch),
  refused(svcSwitch)
    ? (svcSwitch.failed ? svcSwitch.err.slice(0, 80) : 'refused: RLS matched no rows')
    : 'CHANGED (bad)')

const svcRpc = await psql(as('service', `select refusal from public.set_testing_mode(true);`))
check('B', 'the service role gets nowhere through the operation either',
  svcRpc.rows[0] === 'no_authenticated_actor', `refusal=${svcRpc.rows[0]}`)

const outsiderRpc = await psql(as(OUTSIDER, `select refusal from public.set_testing_mode(true);`))
check('B', 'an ordinary user cannot use the operation',
  outsiderRpc.rows[0] === 'not_an_administrator', `refusal=${outsiderRpc.rows[0]}`)

const adminOn = await psql(as(ADMIN, `select enabled, changed_by from public.set_testing_mode(true);`))
const onRow = (adminOn.rows[0] ?? '').split('|')
check('B', 'an administrator enables it, attributed to themselves',
  onRow[0] === 't' && onRow[1] === ADMIN, `enabled=${onRow[0]} changed_by=${(onRow[1] ?? '').slice(0, 8)}`)

// Impersonation: ADMIN2 acting, naming ADMIN. There is no parameter for the
// actor, so the only way to try is a direct write — which the guard refuses.
const impersonate = await psql(as(ADMIN2,
  `update public.testing_mode set enabled = false, changed_by = '${ADMIN}' returning 1;`))
check('B', 'one administrator cannot be recorded as another\'s author',
  refused(impersonate),
  refused(impersonate)
    ? (impersonate.failed ? impersonate.err.slice(0, 70) : 'refused: RLS matched no rows')
    : 'ACCEPTED (bad)')

const admin2Off = await psql(as(ADMIN2, `select enabled, changed_by from public.set_testing_mode(false);`))
const offRow = (admin2Off.rows[0] ?? '').split('|')
check('B', 'disabling is never held, and names the actual actor',
  offRow[0] === 'f' && offRow[1] === ADMIN2, `enabled=${offRow[0]} changed_by=${(offRow[1] ?? '').slice(0, 8)}`)

await psql(as(ADMIN, `select public.set_testing_mode(true);`))

// ─── D. the cast load is all-or-nothing ─────────────────────────────────────

console.log('\n── D. cast load: deliberate failure at each stage ' + '─'.repeat(21))

const members = (extra = []) => JSON.stringify([
  { user_id: CAST_A, display_name: 'NI Test — Specialist', team_role: 'care_team' },
  ...extra,
])

const before = await footprint()

// Stage 1 — an identity that does not exist.
const f1 = await psql(as(ADMIN,
  `select refusal from public.load_test_cast('${CASE_T}', '${members([
    { user_id: GHOST, display_name: 'Ghost', team_role: 'care_team' },
  ])}'::jsonb);`))
const a1 = await footprint()
check('D', 'failure at the identity stage leaves nothing behind',
  f1.failed && sameFootprint(before, a1),
  `${f1.failed ? 'refused' : 'ACCEPTED'}; footprint ${before.join(',')} -> ${a1.join(',')}`)

// Stage 2 — an invalid team role, which the table constraint refuses.
const f2 = await psql(as(ADMIN,
  `select refusal from public.load_test_cast('${CASE_T}', '${members([
    { user_id: CAST_B, display_name: 'Bad role', team_role: 'sorcerer' },
  ])}'::jsonb);`))
const a2 = await footprint()
check('D', 'failure at the role stage leaves nothing behind',
  f2.failed && sameFootprint(before, a2),
  `${f2.failed ? 'refused' : 'ACCEPTED'}; footprint ${before.join(',')} -> ${a2.join(',')}`)

// Stage 3 — a student with no supervisor, which 0071's trigger refuses.
const f3 = await psql(as(ADMIN,
  `select refusal from public.load_test_cast('${CASE_T}', '${members([
    { user_id: CAST_B, display_name: 'Unsupervised', team_role: 'student' },
  ])}'::jsonb);`))
const a3 = await footprint()
check('D', 'failure at the supervision stage leaves nothing behind',
  f3.failed && sameFootprint(before, a3),
  `${f3.failed ? 'refused' : 'ACCEPTED'}; footprint ${before.join(',')} -> ${a3.join(',')}`)

// Stage 4 — a case that is not designated test. A clean refusal, not a raise.
const f4 = await psql(as(ADMIN,
  `select refusal from public.load_test_cast('${CASE_T}', '${members()}'::jsonb);`))
await psql(`update public.client_cases set is_test_data = false where id = '${CASE_T}';`)
const f4b = await psql(as(ADMIN,
  `select refusal from public.load_test_cast('${CASE_T}', '${members()}'::jsonb);`))
await psql(`update public.client_cases set is_test_data = true where id = '${CASE_T}';`)
check('D', 'a non-test case is refused by name, not by exception',
  f4b.rows[0] === 'case_not_designated_test', `refusal=${f4b.rows[0]}`)

// ─── E. idempotence ─────────────────────────────────────────────────────────

console.log('\n── E. loading twice ' + '─'.repeat(50))

const good = JSON.stringify([
  { user_id: CAST_A, display_name: 'NI Test — Specialist', team_role: 'care_team' },
])
await psql(as(ADMIN, `select public.clear_test_cast();`))
const load1 = await psql(as(ADMIN, `select loaded, skipped, coalesce(refusal,'-') from public.load_test_cast('${CASE_T}', '${good}'::jsonb);`))
const load2 = await psql(as(ADMIN, `select loaded, skipped, coalesce(refusal,'-') from public.load_test_cast('${CASE_T}', '${good}'::jsonb);`))
const dup = await psql(
  `select count(*) from public.case_team_roles
    where case_id='${CASE_T}' and practitioner_id='${CAST_A}' and ended_at is null;`)
check('E', 'the first load assigns, the second changes nothing',
  load1.rows[0]?.startsWith('1|0') && load2.rows[0]?.startsWith('0|1') && dup.rows[0] === '1',
  `first=${load1.rows[0]} second=${load2.rows[0]} active roles=${dup.rows[0]}`)

const linkDup = await psql(
  `select count(*) from public.client_practitioner_links
    where practitioner_id='${CAST_A}' and ended_at is null;`)
check('E', 'and does not duplicate the care link', linkDup.rows[0] === '1',
  `${linkDup.rows[0]} active link(s)`)

// ─── F. clearing ────────────────────────────────────────────────────────────

console.log('\n── F. clearing: ends, never deletes ' + '─'.repeat(34))

// An unrelated, NON-test practitioner holding a real role must survive.
await psql(`update public.test_eligibility set eligible = true, blockers='{}'
              where practitioner_id = '${OTHERP}';
            update public.profiles set is_test_data = false where id='${OTHERP}';
            update public.practitioners set is_test_data = false where id='${OTHERP}';`)
await psql(as(ADMIN,
  `insert into public.case_team_roles (case_id, practitioner_id, team_role, assigned_by)
     values ('${CASE_T}','${OTHERP}','lead','${ADMIN}');`))

await psql(as(ADMIN, `select public.set_testing_mode(false);`))
const offState = await psql(`select enabled from public.testing_mode;`)

const cleared = await psql(as(ADMIN,
  `select roles_ended, links_ended, coalesce(refusal,'-') from public.clear_test_cast();`))
check('F', 'clear works with the switch OFF',
  offState.rows[0] === 'f' && !cleared.failed && !cleared.rows[0]?.endsWith('|-') === false,
  `switch=${offState.rows[0]} result=${cleared.rows[0]}`)

const survivors = await psql(
  `select count(*) from public.case_team_roles
    where practitioner_id='${OTHERP}' and ended_at is null;`)
check('F', 'an unrelated non-test assignment survives', survivors.rows[0] === '1',
  `${survivors.rows[0]} unrelated active role(s)`)

const history = await psql(`select count(*) from public.case_team_roles;`)
const endedRows = await psql(`select count(*) from public.case_team_roles where ended_at is not null;`)
check('F', 'history is preserved, not deleted',
  Number(history.rows[0]) > 0 && Number(endedRows.rows[0]) > 0,
  `${history.rows[0]} total row(s), ${endedRows.rows[0]} ended`)

const castActive = await psql(
  `select count(*) from public.case_team_roles
    where practitioner_id='${CAST_A}' and ended_at is null;`)
check('F', 'the test cast holds no active role afterwards', castActive.rows[0] === '0',
  `${castActive.rows[0]} active cast role(s)`)

const audit = await psql(
  `select action, coalesce(actor_id::text,'NULL') from public.audit_logs
    where action in ('cockpit.test_cast.loaded','cockpit.test_cast.cleared')
    order by created_at desc limit 2;`)
const attributed = audit.rows.length > 0 && audit.rows.every((r) => r.endsWith(ADMIN))
check('F', 'both cast operations are audited to the acting administrator', attributed,
  audit.rows.map((r) => r.split('|')[0]).join(', ') || 'no rows')

// ─── Summary ────────────────────────────────────────────────────────────────

const pass = results.filter((r) => r.pass).length
console.log('\n' + '═'.repeat(70))
for (const g of ['A', 'B', 'C', 'D', 'E', 'F']) {
  const grp = results.filter((r) => r.group === g)
  if (grp.length) console.log(`  ${g}: ${grp.filter((r) => r.pass).length}/${grp.length}`)
}
console.log(`  total: ${pass}/${results.length}`)
console.log('═'.repeat(70))
for (const r of results.filter((x) => !x.pass)) console.log(`  FAILED — ${r.title}`)
process.exit(pass === results.length ? 0 : 1)
