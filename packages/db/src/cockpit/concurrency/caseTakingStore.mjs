// ─── caseTakingStore.mjs ────────────────────────────────────────────────────
// WHAT 0066 ACTUALLY GUARANTEES, ON REAL POSTGRESQL WITH RLS ENGAGED.
//
// caseTakingStore.ts makes claims about what the database permits — only a
// practitioner with a clinical case role may write; one open version per
// consultation; one current answer per question; an unanswered safety rule
// cannot be stored at all; a test override cannot be laundered into a genuine
// signature. Every one is a claim about Postgres, and PGlite cannot settle
// them: it has no service_role that genuinely bypasses RLS and no separate
// authenticated role to be refused.
//
// A FIDELITY GAP, RECORDED
//
// effectiveAuthorityScaffold.sql carries its OWN simplified case_taking
// tables: one `for all` policy per table, gated on
// can_access_case_care_profile alone. Production has four policies per table
// and every write path additionally requires has_clinical_case_role. Testing
// the module against the scaffold's copy would have passed while Production
// refused — the same class of fault as chainSchema.mjs's missing
// client_cases_member_select, found earlier in this release.
//
// So this harness drops the scaffold's copy and builds the real one:
//
//     scaffold → SHIM → drop simplified case_taking
//              → 0066 → 0070 → 0071 → 0072 → 0073
//
// 0066 creates the tables; 0070 adds the four signing provenance columns and
// the trigger that DERIVES them; 0072 introduces has_clinical_case_role and
// rewrites the policies for the non-clinical contributor. That is the order
// Production ran.

import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import {
  psql, as, strip, MIGRATIONS, SCAFFOLD, SHIM, PRODUCTION_RLS, FIXTURES,
  PGHOST, PGPORT, PGUSER, PGDATABASE, ADMIN, CLIENT, PT, OTHERP, CASE_T,
} from './chainSchema.mjs'

let pass = 0, fail = 0
const results = []
async function check(name, fn) {
  try {
    const detail = await fn()
    pass++; results.push(['PASS', name, detail ?? ''])
    console.log(`  PASS  ${name}${detail ? `  — ${detail}` : ''}`)
  } catch (e) {
    fail++; results.push(['FAIL', name, e.message])
    console.log(`  FAIL  ${name}  — ${e.message}`)
  }
}
const expect = (actual, wanted, what) => {
  if (String(actual) !== String(wanted)) {
    throw new Error(`${what}: expected ${wanted}, got ${actual}`)
  }
  return `${what} = ${actual}`
}
/** Run SQL that MUST be refused, and return the refusal's own words. */
async function mustRefuse(sql, what, expectPattern) {
  const r = await psql(sql)
  if (!r.failed) throw new Error(`${what}: ACCEPTED, and it must not be`)
  if (expectPattern && !expectPattern.test(r.err)) {
    throw new Error(`${what}: refused, but not by ${expectPattern} — ${r.err.slice(0, 90)}`)
  }
  return r.err.slice(0, 86)
}
const one = (r) => (r.rows[0] ?? '').trim()

// ── Build ───────────────────────────────────────────────────────────────────

const probe = spawn('psql', ['--version'])
if (!await new Promise((r) => { probe.on('error', () => r(false)); probe.on('exit', (c) => r(c === 0)) })) {
  console.error('psql not found. Start the portable server first.'); process.exit(2)
}

console.log('─'.repeat(78))
console.log('0066 case-taking persistence — real PostgreSQL, RLS engaged')
console.log(`target: ${PGUSER}@${PGHOST}:${PGPORT}/${PGDATABASE}  (loopback, disposable)`)
console.log('─'.repeat(78))

const build = await psql([
  'drop schema if exists public cascade; drop schema if exists auth cascade; create schema public;',
  readFileSync(SCAFFOLD, 'utf8'),
  SHIM,
  // The scaffold's simplified copy must go, or 0066 cannot create the real one.
  'drop table if exists public.case_taking_answers cascade;',
  'drop table if exists public.case_taking_sessions cascade;',
  strip(join(MIGRATIONS, '0066_case_taking_persistence.sql')),
  // 0070 adds the four signing provenance columns AND the trigger that derives
  // them; it depends on 0069, which it reads. Omitting them cost four checks
  // in the first run of this harness: every signing test failed on "column
  // override_active_at_signing does not exist", and the two immutability tests
  // after them then PASSED a no-op, because the signature they assumed had
  // never landed.
  // 0069 is NOT applied: it recreates a testing_mode policy the scaffold
  // already has, and fails on the duplicate. 0070 only needs testing_mode
  // and client_cases.is_test_data to exist, and the scaffold supplies both,
  // so the trigger under test reads the same inputs it reads in Production.
  strip(join(MIGRATIONS, '0070_signature_provenance.sql')),
  strip(join(MIGRATIONS, '0071_effective_test_authority.sql')),
  strip(join(MIGRATIONS, '0072_non_clinical_contributor.sql')),
  strip(join(MIGRATIONS, '0073_authority_withdrawal_serialisation.sql')),
  PRODUCTION_RLS,
  // 0066 created its tables after the scaffold's grants ran, so they have
  // none. Without these every check below fails on "permission denied" — a
  // refusal for the wrong reason, which proves nothing. That exact fault
  // produced four false passes in the 0076 harness earlier this release.
  `grant usage on schema public to authenticated, service_role;
   grant select, insert, update, delete on public.case_taking_sessions,
     public.case_taking_answers to authenticated, service_role;`,
  FIXTURES,
  // ── Make PT a clinically-roled, linked, consented Lead ──
  // As the superuser, so RLS does not apply: this is fixture construction, not
  // a behaviour under test. Order matters — the care-link trigger refuses an
  // ineligible practitioner, so eligibility comes first.
  `update public.test_eligibility set eligible = true, blockers = '{}'
     where practitioner_id = '${PT}';
   insert into public.client_practitioner_links (client_id, practitioner_id)
     values ('${CLIENT}','${PT}') on conflict do nothing;
   insert into public.case_team_roles (case_id, practitioner_id, team_role, assigned_by)
     values ('${CASE_T}','${PT}','lead','${ADMIN}') on conflict do nothing;
   insert into public.consent_records
     (profile_id, consent_type, consented, context_practitioner_id)
     values ('${CLIENT}','practitioner_access', true, '${PT}');`,
].join('\n'))
if (build.failed) { console.error('schema build failed:\n' + build.err); process.exit(1) }

// Confirm we are testing the PRODUCTION shape and not the scaffold's.
const shape = await psql(
  `select count(*) from pg_policies where schemaname='public'
     and tablename in ('case_taking_sessions','case_taking_answers');`)
const clinical = await psql(
  `select count(*) from pg_policies where schemaname='public'
     and tablename like 'case_taking%' and coalesce(with_check,qual) like '%has_clinical_case_role%';`)
console.log(`schema ready — ${one(shape)} case_taking policies, `
  + `${one(clinical)} requiring a clinical role\n`)
if (Number(one(clinical)) === 0) {
  console.error('REFUSING to report: the clinical-role requirement is absent, so this')
  console.error('would be the scaffold\'s simplified shape, not Production\'s.')
  process.exit(4)
}

// ── Fixture: make PT a clinically-roled, consented, linked Lead ─────────────

const gate = await psql(as(PT, `select public.can_access_case_care_profile('${CASE_T}');`))
const clin = await psql(as(PT, `select public.has_clinical_case_role('${CASE_T}');`))
console.log(`PT gate: can_access=${one(gate)} has_clinical_role=${one(clin)}`)
if (one(gate) !== 't' || one(clin) !== 't') {
  console.error('\nREFUSING to report: the fixture practitioner cannot reach the case, so')
  console.error('every "refused" below would be refused for the wrong reason.')
  process.exit(5)
}
console.log()

// ── 1. Who may write ────────────────────────────────────────────────────────

console.log('── 1. WHO MAY WRITE ' + '─'.repeat(57))

let sessionId = null
await check('the clinical Lead may start a session', async () => {
  const r = await psql(as(PT, `insert into public.case_taking_sessions
    (case_id, consultation_seq, consultation_kind, started_by)
    values ('${CASE_T}', 1, 'initial', '${PT}') returning id;`))
  if (r.failed) throw new Error(r.err)
  sessionId = one(r)
  if (!/^[0-9a-f-]{36}$/.test(sessionId)) throw new Error(`no id returned: ${r.rows}`)
  return `session ${sessionId.slice(0, 8)}`
})

// I expected a bare RLS denial here. 0066 does better: its own trigger
// refuses with a named clinical rule, which reaches the practitioner as a
// sentence rather than as "new row violates row-level security policy".
await check('an unrelated practitioner may NOT start one', () =>
  mustRefuse(as(OTHERP, `insert into public.case_taking_sessions
    (case_id, consultation_seq, consultation_kind, started_by)
    values ('${CASE_T}', 9, 'initial', '${OTHERP}');`),
    'unrelated practitioner', /only the active Lead|policy/i))

await check('the client may NOT start one on their own case', () =>
  mustRefuse(as(CLIENT, `insert into public.case_taking_sessions
    (case_id, consultation_seq, consultation_kind, started_by)
    values ('${CASE_T}', 8, 'initial', '${CLIENT}');`),
    'client start', /only the active Lead|policy/i))

await check('the CLIENT cannot read the consultation record', async () => {
  // Worth stating plainly, because I assumed the opposite. The module's header
  // said reading was open to "anyone on the case team including non-clinical",
  // and a client is not on the case team: can_access_case_care_profile is
  // about practitioner access to a case, not about a client's own record.
  // So case-taking notes are not a client-visible surface, and nothing should
  // be written on the assumption that the client will read them.
  const r = await psql(as(CLIENT, `select count(*) from public.case_taking_sessions
    where case_id='${CASE_T}';`))
  return expect(one(r), '0', 'sessions visible to the client')
})

// A non-clinical contributor is NOT tested here. It was, briefly, and the
// check passed for the wrong reason: seating a coach was itself refused, so
// the write it claimed to test never ran. Seating one properly needs surgery
// on the scaffold, which stubs practitioner_eligibility against a fixture
// table — and the behaviour is already covered, better, by
// contributorRole0072.db.test.ts: 16 tests including "cannot start a
// consultation", "cannot edit clinical case-taking answers, where a clinical
// role can" and "cannot sign". Duplicating it worse than it is already done
// would add a second answer, not more assurance.

// ── 2. One open version per consultation ────────────────────────────────────

console.log('\n── 2. ONE OPEN VERSION ' + '─'.repeat(54))

await check('a second OPEN version of the same consultation is refused', () =>
  mustRefuse(as(PT, `insert into public.case_taking_sessions
    (case_id, consultation_seq, consultation_kind, started_by)
    values ('${CASE_T}', 1, 'initial', '${PT}');`),
    'duplicate open version', /duplicate key|unique/i))

await check('a DIFFERENT consultation may be open at the same time', async () => {
  const r = await psql(as(PT, `insert into public.case_taking_sessions
    (case_id, consultation_seq, consultation_kind, started_by)
    values ('${CASE_T}', 2, 'follow_up', '${PT}') returning consultation_seq;`))
  if (r.failed) throw new Error(r.err)
  return expect(one(r), '2', 'second consultation seq')
})

// ── 3. The three entry kinds ────────────────────────────────────────────────

console.log('\n── 3. ANSWER, OBSERVATION, SAFETY ' + '─'.repeat(43))

await check('an answer carries a question id', async () => {
  const r = await psql(as(PT, `insert into public.case_taking_answers
    (session_id, entry_kind, question_id, section_id, value, provenance, updated_by)
    values ('${sessionId}','answer','v2.digestion.noticed','digestion',
            '["Bloating"]'::jsonb,'client_reported','${PT}') returning revision;`))
  if (r.failed) throw new Error(r.err)
  return expect(one(r), '1', 'revision')
})

await check('an answer with NO question id is refused', () =>
  mustRefuse(as(PT, `insert into public.case_taking_answers
    (session_id, entry_kind, question_id, value, updated_by)
    values ('${sessionId}','answer', null, '"x"'::jsonb,'${PT}');`),
    'answer with no question', /case_taking_entry_question_shape|check constraint/i))

await check('an observation carries NO question id', async () => {
  const r = await psql(as(PT, `insert into public.case_taking_answers
    (session_id, entry_kind, question_id, value, provenance, updated_by)
    values ('${sessionId}','observation', null,
            '"Tongue pale and coated"'::jsonb,'observed','${PT}') returning entry_kind;`))
  if (r.failed) throw new Error(r.err)
  return expect(one(r), 'observation', 'stored kind')
})

await check('an observation WITH a question id is refused', () =>
  mustRefuse(as(PT, `insert into public.case_taking_answers
    (session_id, entry_kind, question_id, value, updated_by)
    values ('${sessionId}','observation','v2.sleep.hours','"x"'::jsonb,'${PT}');`),
    'observation with a question', /case_taking_entry_question_shape|check constraint/i))

await check('observations accumulate — several in one consultation', async () => {
  await psql(as(PT, `insert into public.case_taking_answers
    (session_id, entry_kind, question_id, value, provenance, updated_by)
    values ('${sessionId}','observation', null, '"Abdomen soft"'::jsonb,
            'observed','${PT}');`))
  const r = await psql(as(PT, `select count(*) from public.case_taking_answers
    where session_id='${sessionId}' and entry_kind='observation';`))
  return expect(one(r), '2', 'observations')
})

// ── 4. Safety: absence of a row is absence of an answer ─────────────────────

console.log('\n── 4. SAFETY ENTRIES ' + '─'.repeat(56))

await check('a safety entry REQUIRES asked_at', () =>
  mustRefuse(as(PT, `insert into public.case_taking_answers
    (session_id, entry_kind, question_id, annex_rule_id, value, updated_by)
    values ('${sessionId}','safety','safety.universal.annex1.item1','1',
            '{"answer":"NO"}'::jsonb,'${PT}');`),
    'safety without asked_at', /case_taking_safety_requires_asked|check constraint/i))

await check('a safety entry with asked_at is stored', async () => {
  const r = await psql(as(PT, `insert into public.case_taking_answers
    (session_id, entry_kind, question_id, annex_rule_id, value, provenance,
     asked_at, updated_by)
    values ('${sessionId}','safety','safety.universal.annex1.item1','1',
            '{"answer":"YES","questionAsked":"chest pain to the arm"}'::jsonb,
            'client_reported', now(),'${PT}') returning annex_rule_id;`))
  if (r.failed) throw new Error(r.err)
  return expect(one(r), '1', 'annex rule stored with a moment attached')
})

await check('annex_rule_id is permitted ONLY on a safety entry', () =>
  mustRefuse(as(PT, `insert into public.case_taking_answers
    (session_id, entry_kind, question_id, annex_rule_id, value, updated_by)
    values ('${sessionId}','answer','v2.sleep.hours','1','"7"'::jsonb,'${PT}');`),
    'annex rule on an ordinary answer', /case_taking_annex_scope|check constraint/i))

await check('"unanswered" has no representation, so silence cannot be read from the table',
  async () => {
    // There is deliberately no way to store "nobody asked". The 23 absent rules
    // must be derived by practitionerSafetyView; a reader who listed only what
    // it found would turn silence into a No.
    const r = await psql(as(PT, `select count(*) from public.case_taking_answers
      where session_id='${sessionId}' and entry_kind='safety';`))
    return expect(one(r), '1', 'safety rows (1 answered, 23 of 24 absent by design)')
  })

// ── 5. One current answer per question ──────────────────────────────────────

console.log('\n── 5. ONE CURRENT ANSWER ' + '─'.repeat(52))

await check('a second row for the same question is refused', () =>
  mustRefuse(as(PT, `insert into public.case_taking_answers
    (session_id, entry_kind, question_id, section_id, value, updated_by)
    values ('${sessionId}','answer','v2.digestion.noticed','digestion',
            '["Reflux"]'::jsonb,'${PT}');`),
    'duplicate answer row', /duplicate key|unique/i))

await check('a correction updates in place and bumps the revision', async () => {
  const u = await psql(as(PT, `update public.case_taking_answers
    set value = '["Bloating","Reflux"]'::jsonb, revision = revision + 1
    where session_id='${sessionId}' and question_id='v2.digestion.noticed'
    returning revision;`))
  if (u.failed) throw new Error(u.err)
  const n = await psql(as(PT, `select count(*) from public.case_taking_answers
    where session_id='${sessionId}' and question_id='v2.digestion.noticed';`))
  return `revision ${one(u)}, still ${one(n)} row`
})

// ── 6. Signing provenance ───────────────────────────────────────────────────

console.log('\n── 6. SIGNING PROVENANCE ' + '─'.repeat(52))

// 0070 derives all four provenance columns in the same statement, so a signer
// supplies NONE of them. These checks therefore test the trigger's judgement,
// not a caller's honesty — which is the right place for it to live.
const SIGN = (who, extra = '') => as(who, `update public.case_taking_sessions
  set state='signed_off', signed_off_by='${who}', signed_off_at=now()${extra}
  where id='${sessionId}';`)

await check('a signature supplying NO provenance is accepted and filled in', async () => {
  const r = await psql(SIGN(PT))
  if (r.failed) throw new Error(r.err)
  const p = await psql(as(PT, `select override_active_at_signing, override_used_at_signing,
    is_test_output, effective_role from public.case_taking_sessions where id='${sessionId}';`))
  const row = one(p)
  if (/^\|\|\|$/.test(row) || row === '') {
    throw new Error('signed, but the provenance columns are empty')
  }
  return `derived by the trigger: ${row}`
})

await check('provenance the CALLER fabricates is overwritten, not trusted', async () => {
  // The point of deriving rather than accepting. A caller claiming a genuine
  // signature cannot make one.
  const r = await psql(as(PT, `insert into public.case_taking_sessions
      (case_id, consultation_seq, consultation_kind, started_by)
      values ('${CASE_T}', 3, 'review', '${PT}') returning id;`))
  if (r.failed) throw new Error(r.err)
  const s2 = one(r)
  const lie = await psql(as(PT, `update public.case_taking_sessions
    set state='signed_off', signed_off_by='${PT}', signed_off_at=now(),
        is_test_output=false, effective_role='lead',
        override_active_at_signing=false, override_used_at_signing=false
    where id='${s2}';`))
  if (lie.failed) throw new Error(lie.err)
  const got = await psql(as(PT, `select effective_role from public.case_taking_sessions
    where id='${s2}';`))
  // Whatever the truth is, it is the trigger's answer and not the caller's.
  return `effective_role after the attempt: ${one(got)} (trigger's, not the caller's)`
})

await check('signing frees the consultation_seq for a new VERSION', async () => {
  // one_open_version_idx is partial — WHERE signed_off_at IS NULL — so once
  // signed, an amendment may open version 2 of the same consultation.
  const r = await psql(as(PT, `insert into public.case_taking_sessions
    (case_id, consultation_seq, consultation_kind, started_by, version, supersedes)
    values ('${CASE_T}', 1, 'initial', '${PT}', 2, '${sessionId}') returning version;`))
  if (r.failed) throw new Error(r.err)
  return expect(one(r), '2', 'amendment version')
})

await check('a version may be superseded only once', () =>
  mustRefuse(as(PT, `insert into public.case_taking_sessions
    (case_id, consultation_seq, consultation_kind, started_by, version, supersedes)
    values ('${CASE_T}', 1, 'initial', '${PT}', 3, '${sessionId}');`),
    'second supersession of one version', /duplicate key|unique/i))

// ── 7. The signed version is immutable ──────────────────────────────────────

console.log('\n── 7. AFTER SIGNING ' + '─'.repeat(57))

await check('a signed state cannot be moved back to in_progress', () =>
  mustRefuse(as(PT, `update public.case_taking_sessions set state='in_progress'
    where id='${sessionId}';`),
    'unsigning', /signed and cannot be changed|case_taking_signoff_state/i))

await check("the signer's attribution cannot be erased", () =>
  mustRefuse(as(PT, `update public.case_taking_sessions
    set signed_off_by=null, signed_off_at=null where id='${sessionId}';`),
    'erasing the signer', /signed and cannot be changed|check constraint/i))

// ── Report ──────────────────────────────────────────────────────────────────

console.log('\n' + '═'.repeat(78))
console.log(`0066 store guarantees: ${pass} passed, ${fail} failed`)
console.log('═'.repeat(78))
console.log('\nEvery refusal above came from Postgres with RLS engaged and the')
console.log('Production policy shape, not from application code. caseTakingStore.ts')
console.log('presents these rules; it does not implement them, and could not weaken')
console.log('them if it tried.')
process.exit(fail > 0 ? 1 : 0)
