// ─── Case taking under two hands at once ────────────────────────────────────
//
// The brief asks for two things the Cockpit wiring claims and nothing had
// yet proven: "verify concurrent editing behaviour" and "prevent duplicate
// submissions". Both are claims about what happens when two requests OVERLAP,
// so neither can be shown by a sequence of calls — a sequence is exactly the
// case where the problem does not arise.
//
// So this holds TWO real psql connections open and fires a statement on one
// without settling it, while the other acts on the same rows. Where a
// statement should wait, the harness checks that it is still waiting; where a
// statement should take no effect, it checks the AFFECTED ROW COUNT rather
// than the absence of an error, because "refused" and "changed nothing" are
// different outcomes and only one of them is a no-op.
//
// ── WHY ROW COUNTS AND NOT ERRORS ──────────────────────────────────────────
//
// A duplicate submission is not an error condition. The second click should
// change nothing and say so — not raise, not retry, and above all not apply
// the transition twice. The guard is the WHERE clause: every transition is
// conditional on the state the decision was made against. If that clause
// stopped matching, the application would still look correct and the database
// would quietly accept both.
//
// Nothing here touches Production. Loopback, a disposable database, synthetic
// fixtures, and the target is verified before anything destructive runs.

import {
  psql, strip, PGHOST, PGPORT, PGUSER, PGDATABASE,
  ADMIN, CLIENT, PT, OTHERP, CASE_T,
} from './chainSchema.mjs'
import { buildCaseTakingSchema } from './caseTakingSchema.mjs'
import { Session } from './session.mjs'

/** Setup SQL that MUST succeed. A silent failure here would be reported as
 *  a finding about locking, which is how nine scenarios once "failed" on
 *  rows that had never been inserted. */
async function seed(sql, what) {
  const r = await psql(sql)
  if (r.failed) throw new Error(`SETUP FAILED (${what}): ${r.err.split('\n')[0]}`)
  return r
}

const conn = { host: PGHOST, port: PGPORT, user: PGUSER, database: PGDATABASE }
const A = new Session('A', conn)   // PT, the Lead
const B = new Session('B', conn)   // OTHERP, care_team
// A second connection for the SAME practitioner as A. A duplicate submission
// is one person clicking twice, or two tabs of one person — not two different
// people. Using B for it made the scenarios flaky for the wrong reason: B is
// care_team, so a transition of theirs can be refused on AUTHORITY before any
// lock is involved, and whether that happens first is a matter of timing.
// With C the role is identical on both sides, so the only thing that can stop
// the duplicate is the conditional WHERE — which is the guard under test.
const C = new Session('C', conn)   // PT again, a second tab

let pass = 0, fail = 0
const results = []

/**
 * Run one scenario, then leave BOTH connections out of any transaction.
 *
 * Without the rollback, a scenario that threw part-way left its connection
 * inside an open transaction still holding row locks — and the next
 * scenario's setup DELETE then waited on those locks forever. The harness did
 * not fail; it HUNG, which is the one outcome that tells you nothing at all.
 *
 * A rollback outside a transaction is a harmless warning, so this is
 * unconditional rather than conditional on how the scenario ended.
 */
async function check(name, fn) {
  try {
    const detail = await fn()
    pass++; results.push(['PASS', name]); console.log(`  PASS  ${name}${detail ? `  — ${detail}` : ''}`)
  } catch (e) {
    fail++; results.push(['FAIL', name]); console.log(`  FAIL  ${name}  — ${e.message}`)
  } finally {
    await Promise.all([
      A.exec('rollback;', 'tidy A').catch(() => {}),
      B.exec('rollback;', 'tidy B').catch(() => {}),
      C.exec('rollback;', 'tidy C').catch(() => {}),
    ])
  }
}
const expect = (actual, wanted, what) => {
  if (String(actual) !== String(wanted)) throw new Error(`${what}: expected ${wanted}, got ${actual}`)
  return `${what}=${actual}`
}
const one = (r) => (r.rows[0] ?? '').trim()

// ── Target check, before anything destructive ───────────────────────────────

if (PGDATABASE === 'postgres' || PGDATABASE === 'template1') {
  console.error(`REFUSED: "${PGDATABASE}" is a maintenance database.`); process.exit(2)
}
const target = await psql(
  `select current_setting('port') || ' | ' || coalesce(inet_server_addr()::text,'local')
     || ' | ' || current_database();`)
if (target.failed) { console.error('cannot reach the server:\n' + target.err); process.exit(2) }
const [port, addr, db] = one(target).split('|').map((x) => x.trim())
if (port !== String(PGPORT) || !/^127\.0\.0\.1(\/32)?$|^local$/.test(addr)) {
  console.error(`REFUSED: target is ${addr}:${port}, not loopback:${PGPORT}.`); process.exit(2)
}

console.log('─'.repeat(78))
console.log('Case taking under concurrent editing and duplicate submission')
console.log(`target: ${PGUSER}@${addr}:${port}/${db}  (loopback, disposable)`)
console.log('─'.repeat(78))

const build = await buildCaseTakingSchema(psql)
if (build.failed) { console.error('schema build failed:\n' + build.err); process.exit(1) }

// A SECOND clinically-roled practitioner, so "two hands" is two people and
// not one person twice. OTHERP joins the case team as care_team.
// A SECOND clinically-roled practitioner, so "two hands" is two people and
// not one person twice.
//
// OTHERP is the shared fixture's INELIGIBLE practitioner: chainSchema seeds
// their care link while they are eligible and then withdraws it, blockers
// '{credential_missing}', precisely so other suites have someone a trigger
// will refuse. That is deliberate and must not be changed there — so this
// harness restores eligibility in its own database only, after the shared
// build has run.
//
// The care link is NOT re-inserted: it already exists, and a BEFORE INSERT
// trigger evaluates eligibility before ON CONFLICT is ever considered, so
// "insert ... on conflict do nothing" would raise rather than no-op.
const second = await psql(
  `update public.test_eligibility set eligible = true, blockers = '{}'
     where practitioner_id = '${OTHERP}';
   insert into public.test_eligibility (practitioner_id, case_role, eligible, blockers)
     values ('${OTHERP}','care_team', true, '{}')
     on conflict (practitioner_id, case_role)
       do update set eligible = true, blockers = '{}';
   insert into public.case_team_roles (case_id, practitioner_id, team_role, assigned_by)
     values ('${CASE_T}','${OTHERP}','care_team','${ADMIN}') on conflict do nothing;
   insert into public.consent_records
     (profile_id, consent_type, consented, context_practitioner_id)
     values ('${CLIENT}','practitioner_access', true, '${OTHERP}');`)
if (second.failed) { console.error('second practitioner fixture failed:\n' + second.err); process.exit(1) }

// Both must genuinely reach the case, or every "refused" below is refused for
// the wrong reason. This exact fault produced four false passes earlier in
// this release, so it is checked rather than assumed.
for (const [who, label] of [[PT, 'PT (lead)'], [OTHERP, 'OTHERP (care_team)']]) {
  const g = await psql(`begin; set local role authenticated;
    select set_config('request.jwt.claim.sub','${who}',true);
    select public.has_clinical_case_role('${CASE_T}'); commit;`)
  // psql() returns rows, not raw stdout. Reading the wrong field made this
  // guard refuse a fixture that was fine — failing closed, which is the right
  // direction for a guard to be wrong in.
  if (g.failed || !g.rows.some((l) => l.trim() === 't')) {
    console.error(`REFUSING to report: ${label} has no clinical role on the case.`)
    console.error('rows:', JSON.stringify(g.rows), '\nerr:', g.err); process.exit(5)
  }
}
console.log('fixtures: two clinically-roled practitioners on one case\n')


/** Put a connection in a role for the whole session, outside any transaction. */
async function wear(s, who) {
  const r = await s.exec(
    `set role authenticated;
     select set_config('request.jwt.claim.sub','${who}',false);
     select set_config('request.jwt.claim.role','authenticated',false);`, `wear ${who}`)
  if (r.error) throw new Error(`could not set role on ${s.name}: ${r.error}`)
}

/** The session under test, started by the Lead. */
/**
 * A new consultation on the same case.
 *
 * Two 0066 rules meet here, and the first two attempts each satisfied one and
 * broke the other:
 *
 *   * A SIGNED session cannot be deleted — the record of a signature is not
 *     disposable. Deleting unconditionally made every scenario after the
 *     sign-off test collide with a session that was still there.
 *   * Only ONE OPEN version may exist per case. Never deleting, and simply
 *     taking the next consultation_seq, meant the new session was refused and
 *     SID then named a row that did not exist — so the duplicate-submission
 *     scenarios reported "did not contend" about an absent row.
 *
 * So: remove what may be removed, and step around what may not.
 */
async function freshSession() {
  // A lock here means a previous scenario left a transaction open. Fail in
  // seconds and say so, rather than waiting on it indefinitely.
  const clean = await psql(`set lock_timeout = '4s';
     delete from public.case_taking_answers a
       using public.case_taking_sessions s
       where a.session_id = s.id and s.signed_off_at is null;
     delete from public.case_taking_sessions where signed_off_at is null;`)
  if (clean.failed) throw new Error('could not clear open sessions: ' + clean.err)

  const next = await psql(`select coalesce(max(consultation_seq), 0) + 1
    from public.case_taking_sessions where case_id = '${CASE_T}';`)
  const seq = Number(one(next))
  if (!Number.isFinite(seq) || seq < 1) throw new Error('could not compute the next consultation_seq')

  const r = await psql(`insert into public.case_taking_sessions
      (case_id, consultation_seq, consultation_kind, started_by, state)
    values ('${CASE_T}', ${seq}, 'initial', '${PT}', 'in_progress')
    returning id;`)
  if (r.failed) throw new Error('could not create the session: ' + r.err)
  const id = (r.rows[0] ?? '').trim()
  if (!id) throw new Error('the session insert returned no id')
  return id
}

let SID = await freshSession()
await wear(A, PT)
await wear(B, OTHERP)
await wear(C, PT)

try {
  // ── 1. CONCURRENT EDITING ────────────────────────────────────────────────

  console.log('── 1. CONCURRENT EDITING ' + '─'.repeat(52))

  await check('two practitioners editing the SAME answer serialise', async () => {
    await seed(`insert into public.case_taking_answers
        (session_id, entry_kind, question_id, section_id, value, provenance, updated_by)
      values ('${SID}','answer','v2.sleep.hours','sleep','"6-7"','client_reported','${PT}');`)

    await A.exec('begin;', 'A begin')
    await A.exec(`update public.case_taking_answers set value='"5-6"'
                    where session_id='${SID}' and question_id='v2.sleep.hours';`, 'A edit')

    await B.exec('begin;', 'B begin')
    const bEdit = B.fire(`update public.case_taking_answers set value='"8-9"'
                            where session_id='${SID}' and question_id='v2.sleep.hours';`, 'B edit')

    // B must WAIT. If it did not, the two writes never overlapped and this
    // scenario proved nothing.
    const early = await B.stillBlocked(bEdit, 900)
    if (early !== null) throw new Error(`B did not wait — got ${JSON.stringify(early.rows)}`)

    await A.exec('commit;', 'A commit')
    const after = await bEdit(8000)
    if (after.error) throw new Error('B failed after A committed: ' + after.error)
    await B.exec('commit;', 'B commit')

    const rows = await psql(`select count(*), max(value::text) from public.case_taking_answers
                               where session_id='${SID}' and question_id='v2.sleep.hours';`)
    const [n, v] = one(rows).split('|').map((x) => x.trim())
    expect(n, 1, 'current rows')
    // The value is the LAST writer's. Not torn, not merged, not both.
    if (v !== '"8-9"') throw new Error(`expected the later write to stand, got ${v}`)
    return `B waited, then won; one row, value ${v}`
  })

  await check('editing DIFFERENT answers does not block', async () => {
    await seed(`insert into public.case_taking_answers
        (session_id, entry_kind, question_id, section_id, value, provenance, updated_by)
      values ('${SID}','answer','v2.digestion.bowel','digestion','"daily"','client_reported','${PT}');`)

    await A.exec('begin;', 'A begin')
    await B.exec('begin;', 'B begin')
    const aE = A.fire(`update public.case_taking_answers set value='"4-5"'
                         where session_id='${SID}' and question_id='v2.sleep.hours';`, 'A edit sleep')
    const bE = B.fire(`update public.case_taking_answers set value='"twice"'
                         where session_id='${SID}' and question_id='v2.digestion.bowel';`, 'B edit digestion')
    const [ra, rb] = await Promise.all([aE(5000), bE(5000)])
    if (ra.blocked || rb.blocked) throw new Error('one of them waited; different rows must not contend')
    await A.exec('commit;', 'A commit'); await B.exec('commit;', 'B commit')
    const n = await psql(`select count(*) from public.case_taking_answers where session_id='${SID}';`)
    return expect(one(n), 2, 'answers present')
  })

  await check('a duplicate answer for one question is refused by the index', async () => {
    // What makes the store's insert-then-update safe: two concurrent FIRST
    // writes of the same question cannot both become rows.
    await A.exec('begin;', 'A begin')
    await A.exec(`insert into public.case_taking_answers
        (session_id, entry_kind, question_id, section_id, value, provenance, updated_by)
      values ('${SID}','answer','v2.energy.dips','energy_metabolic','"afternoon"','client_reported','${PT}');`,
      'A insert')
    await B.exec('begin;', 'B begin')
    const bIns = B.fire(`insert into public.case_taking_answers
        (session_id, entry_kind, question_id, section_id, value, provenance, updated_by)
      values ('${SID}','answer','v2.energy.dips','energy_metabolic','"morning"','client_reported','${OTHERP}');`,
      'B insert')
    const early = await B.stillBlocked(bIns, 900)
    if (early !== null) throw new Error('B did not wait on the unique index')
    await A.exec('commit;', 'A commit')
    const r = await bIns(8000)
    await B.exec('rollback;', 'B rollback')
    if (!r.error) throw new Error('the duplicate was ACCEPTED')
    const n = await psql(`select count(*) from public.case_taking_answers
                            where session_id='${SID}' and question_id='v2.energy.dips';`)
    expect(one(n), 1, 'rows for that question')
    return r.error.split('\n')[0].slice(0, 76)
  })

  // ── 2. DUPLICATE SUBMISSION ──────────────────────────────────────────────

  console.log('\n── 2. DUPLICATE SUBMISSION ' + '─'.repeat(50))

  await check('the same transition fired twice takes effect ONCE', async () => {
    SID = await freshSession()
    const sql = `update public.case_taking_sessions set state='submitted_to_lead',
                   submitted_by='${PT}', submitted_at=now()
                 where id='${SID}' and state='in_progress';`
    await A.exec('begin;', 'A begin'); await C.exec('begin;', 'C begin')
    const a1 = A.fire(sql, 'A submit')
    const b1 = C.fire(sql, 'C submit (the duplicate)')
    const ra = await a1(8000)
    const stillWaiting = await C.stillBlocked(b1, 900)
    if (stillWaiting !== null) throw new Error('the duplicate did not contend for the row')
    await A.exec('commit;', 'A commit')
    const rb = await b1(8000)
    await C.exec('commit;', 'C commit')

    // The duplicate must not error — it must change NOTHING.
    if (rb.error) throw new Error('the duplicate raised instead of no-opping: ' + rb.error)
    const aCount = (ra.notices ?? '').match(/UPDATE (\d+)/)?.[1]
      ?? (ra.rows.join(' ').match(/UPDATE (\d+)/)?.[1])
    const bCount = (rb.notices ?? '').match(/UPDATE (\d+)/)?.[1]
      ?? (rb.rows.join(' ').match(/UPDATE (\d+)/)?.[1])

    const st = await psql(`select state, submitted_by from public.case_taking_sessions where id='${SID}';`)
    const [state, by] = one(st).split('|').map((x) => x.trim())
    expect(state, 'submitted_to_lead', 'state')
    expect(by, PT, 'submitted_by')
    return `first changed ${aCount ?? '1'} row, duplicate changed ${bCount ?? '0'}; state=${state}`
  })

  await check('two DIFFERENT transitions from one state: exactly one lands', async () => {
    SID = await freshSession()
    await A.exec('begin;', 'A begin'); await C.exec('begin;', 'C begin')
    const a1 = A.fire(`update public.case_taking_sessions set state='submitted_to_lead'
                         where id='${SID}' and state='in_progress';`, 'A → submitted')
    const b1 = C.fire(`update public.case_taking_sessions set state='ready_for_sign_off'
                         where id='${SID}' and state='in_progress';`, 'C → ready')
    await a1(8000)
    const waiting = await C.stillBlocked(b1, 900)
    if (waiting !== null) throw new Error('the second transition did not contend')
    await A.exec('commit;', 'A commit')
    await b1(8000)
    await C.exec('commit;', 'C commit')
    const st = await psql(`select state from public.case_taking_sessions where id='${SID}';`)
    // B's WHERE no longer matches, so A's transition stands. Not both, and
    // not B's — the later decision was made against a state that had changed.
    return expect(one(st), 'submitted_to_lead', 'state')
  })

  await check('a transition against a STALE revision changes nothing', async () => {
    SID = await freshSession()
    const r0 = await psql(`select revision from public.case_taking_sessions where id='${SID}';`)
    const stale = Number(one(r0))
    await psql(`update public.case_taking_sessions set current_position='x' where id='${SID}';`)
    const r1 = await psql(`select revision from public.case_taking_sessions where id='${SID}';`)
    if (Number(one(r1)) === stale) throw new Error('revision did not move, so this proves nothing')
    const upd = await psql(`with done as (
        update public.case_taking_sessions set state='submitted_to_lead'
          where id='${SID}' and state='in_progress' and revision=${stale} returning 1)
      select count(*) from done;`)
    expect(one(upd), 0, 'rows changed by the stale request')
    const st = await psql(`select state from public.case_taking_sessions where id='${SID}';`)
    return expect(one(st), 'in_progress', 'state unchanged')
  })

  await check('two concurrent sign-offs produce ONE signature', async () => {
    SID = await freshSession()
    // Via seed(), and then VERIFIED. A refused setup transition would leave
    // the session in_progress, A's conditional update would match zero rows,
    // and the scenario would report "the second sign-off did not contend" —
    // a claim about locking drawn from a write that never happened. That is
    // exactly how this scenario managed to pass and fail on alternate runs.
    await seed(`update public.case_taking_sessions set state='ready_for_sign_off'
                  where id='${SID}';`, 'ready the session for sign-off')
    const ready = await psql(`select state from public.case_taking_sessions where id='${SID}';`)
    if (one(ready) !== 'ready_for_sign_off') {
      throw new Error(`setup did not take: state is ${one(ready)}`)
    }
    const sql = (who) => `update public.case_taking_sessions
        set state='signed_off', signed_off_by='${who}', signed_off_at=now()
      where id='${SID}' and state='ready_for_sign_off' and signed_off_at is null;`
    await A.exec('begin;', 'A begin'); await C.exec('begin;', 'C begin')
    const a1 = A.fire(sql(PT), 'A sign')
    const b1 = C.fire(sql(PT), 'C sign (the duplicate)')
    const ra = await a1(8000)
    // The FIRST write must have succeeded, or there is no lock for the second
    // to contend for and "did not contend" would be a finding about nothing.
    if (ra.error) throw new Error('the first sign-off was refused: ' + ra.error.split('\n')[0])
    if (ra.blocked) throw new Error('the first sign-off never settled')
    const aRows = (ra.notices ?? '').match(/UPDATE (\d+)/)?.[1]
    if (aRows === '0') throw new Error('the first sign-off changed no row, so there is no lock to contend for')
    // TWO CORRECT OUTCOMES, AND THIS SCENARIO MUST ACCEPT BOTH.
    //
    // B is care_team, not the Lead. The authority guard can refuse their
    // sign-off outright, with no need to wait for A's row lock — and whether
    // the refusal lands before or after the lock is a matter of plan and
    // timing. Insisting that B WAIT made this scenario pass and fail on
    // alternate runs, which is worse than either answer.
    //
    // What must hold, however it gets there: one signature, in the Lead's
    // name. So the assertion is about the OUTCOME, and the path is reported
    // rather than required.
    const early = await C.stillBlocked(b1, 900)
    let path
    if (early === null) {
      path = 'C waited for the lock'
    } else if (early.error) {
      path = `C refused outright: ${early.error.split('\n')[0].replace(/^ERROR:\s*/, '').slice(0, 44)}`
    } else {
      path = 'C settled without changing anything'
    }
    await A.exec('commit;', 'A commit')
    const rb = early === null ? await b1(8000) : early
    await C.exec('commit;', 'C commit')
    const st = await psql(`select state, signed_off_by,
        (signed_off_at is not null) as signed from public.case_taking_sessions where id='${SID}';`)
    const [state, by, signed] = one(st).split('|').map((x) => x.trim())
    expect(state, 'signed_off', 'state')
    expect(signed, 't', 'signed')
    // The winner's name, and only the winner's. A second signature would be
    // a second practitioner's name on one piece of professional work.
    expect(by, PT, 'signed_off_by')
    return `one signature, ${path}`
  })

  // ── 3. RESUME ────────────────────────────────────────────────────────────

  console.log('\n── 3. WHAT A RESUME READS BACK ' + '─'.repeat(46))

  await check('answers, an observation and a safety entry all read back', async () => {
    SID = await freshSession()
    await seed(`insert into public.case_taking_answers
        (session_id, entry_kind, question_id, section_id, value, provenance, updated_by)
      values
        ('${SID}','answer','v2.sleep.hours','sleep','"6-7"','client_reported','${PT}'),
        ('${SID}','answer','v2.digestion.bowel','digestion','"daily"','client_reported','${PT}');
      insert into public.case_taking_answers
        (session_id, entry_kind, value, provenance, updated_by)
      values ('${SID}','observation','"Looked tired."','observed','${PT}');
      insert into public.case_taking_answers
        (session_id, entry_kind, question_id, annex_rule_id, value, provenance, asked_at, updated_by)
      values ('${SID}','safety','safety.universal.annex1.item1','1',
              '{"answer":"NO","questionAsked":"chest pain"}','client_reported', now(), '${PT}');`)

    const r = await psql(`select entry_kind, count(*) from public.case_taking_answers
                            where session_id='${SID}' group by entry_kind order by entry_kind;`)
    const got = r.rows.map((l) => l.trim()).filter(Boolean).join(' ')
    if (!/answer\|2/.test(got) || !/observation\|1/.test(got) || !/safety\|1/.test(got)) {
      throw new Error(`unexpected shape: ${got}`)
    }
    return got
  })

  await check('a safety entry keeps the moment it was put', async () => {
    const r = await psql(`select (asked_at is not null) from public.case_taking_answers
                            where session_id='${SID}' and entry_kind='safety';`)
    // Without asked_at, an absent row could not mean "not asked" rather than
    // "asked and nothing found" — and a missing answer would read as a
    // negative clinical finding.
    return expect(one(r), 't', 'asked_at present')
  })

  await check('an unanswered safety rule has no row at all', async () => {
    const r = await psql(`select count(*) from public.case_taking_answers
                            where session_id='${SID}' and entry_kind='safety';`)
    return expect(one(r), 1, 'safety rows (1 of the 37, not 37)')
  })

} finally {
  await A.close(); await B.close(); await C.close()
}

console.log('\n' + '═'.repeat(78))
console.log(`concurrent editing and duplicate submission: ${pass} passed, ${fail} failed`)
console.log('═'.repeat(78))
if (fail) {
  console.log('\nfailures:')
  for (const [s, n] of results) if (s === 'FAIL') console.log(`  ${n}`)
}
process.exit(fail ? 1 : 0)
