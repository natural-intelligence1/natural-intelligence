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
import { join } from 'node:path'

// The schema, the actors and the connection are shared with castAndSwitch.mjs
// so that a pass in one harness means the same thing in the other.
import {
  MIGRATIONS, SCAFFOLD, PGHOST, PGPORT, PGUSER, PGDATABASE,
  ADMIN, CLIENT, PT, OTHERP, OUTSIDER, CASE_T,
  psql, as, strip, SHIM, PRODUCTION_RLS, FIXTURES,
  requireDatabase,
} from './chainSchema.mjs'

const WITH_0074 = process.env.NI_APPLY_0074 === '1'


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

// Refuse to run unless the intended database answers. A missing one used to
// look like a passing run: psql reports it lowercase, so every statement
// "succeeded" against nothing and the harness reported a confident finding.
await requireDatabase('WP3 authority chain')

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
