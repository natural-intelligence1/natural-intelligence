#!/usr/bin/env node
// ─── WP3 §13 — multi-connection concurrency matrix ───────────────────────────
//
// WHY THIS EXISTS, AND WHY IT IS NOT A VITEST SUITE
//
// Every other database test in this repository runs on PGlite, which is a
// single in-process Postgres backend. PGlite cannot hold two transactions open
// at once, so it cannot produce a genuine interleaving — the 0071 suite says
// so in its own header and reports the race as an OPEN ITEM rather than
// claiming it closed. This harness is what closes it.
//
// It needs a real PostgreSQL server with several independent connections, so
// it is a standalone script rather than a test file: a vitest suite that fails
// merely because a server is absent would be noise in every other run.
//
//   node packages/db/src/cockpit/concurrency/matrix.mjs
//
// ISOLATION
//
// It connects ONLY to what PGHOST/PGPORT/PGDATABASE name, and it refuses to
// run against anything that looks like a hosted Supabase instance. It drops
// and rebuilds its own schema on every run. Production is never touched, and
// cannot be: see assertLocal() below.
//
// NO NEW DEPENDENCY
//
// It drives `psql` through pipes instead of adding node-postgres. A clinical
// codebase should not gain a runtime dependency for a verification script, and
// psql ships with the PostgreSQL install this needs anyway. Statements are
// synchronised with sentinels written to BOTH stdout and stderr, so a command
// is only considered finished when its output and any error text have both
// arrived.

import { spawn } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const MIGRATIONS = join(HERE, '../../../../../supabase/migrations')
const SCAFFOLD = join(HERE, '../__fixtures__/effectiveAuthorityScaffold.sql')

const PGHOST = process.env.PGHOST ?? 'localhost'
const PGPORT = process.env.PGPORT ?? '55432'
const PGUSER = process.env.PGUSER ?? 'postgres'
const PGDATABASE = process.env.PGDATABASE ?? 'ni_concurrency'

// Fixed identities, matching the PGlite suites so findings are comparable.
const ADMIN    = '00000000-0000-4000-8000-00000000000a'
const ADMIN2   = '00000000-0000-4000-8000-00000000000b'
const CLIENT_T = '00000000-0000-4000-8000-00000000000c'
const PE       = '00000000-0000-4000-8000-0000000000e1' // genuinely eligible
const PE2      = '00000000-0000-4000-8000-0000000000e6' // genuinely eligible, second
const PT       = '00000000-0000-4000-8000-0000000000e2' // test identity, absent evidence
const PS       = '00000000-0000-4000-8000-0000000000e5' // test identity, student
const CASE_T   = '00000000-0000-4000-8000-0000000000c1' // designated test case

// ─── Guard rails ─────────────────────────────────────────────────────────────

function assertLocal() {
  const host = PGHOST.toLowerCase()
  const localish = host === 'localhost' || host === '127.0.0.1' || host === '::1'
  if (!localish) {
    console.error(
      `REFUSED: PGHOST is "${PGHOST}". This harness drops and rebuilds its schema and will\n`
      + 'only run against localhost. It must never be pointed at a hosted database.',
    )
    process.exit(1)
  }
  if (/supabase|\.co$|\.com$|\.net$/.test(host)) {
    console.error('REFUSED: that host looks hosted. Local only.')
    process.exit(1)
  }
  if (PGDATABASE === 'postgres') {
    console.error(
      'REFUSED: refusing to use the "postgres" maintenance database. Set PGDATABASE to a\n'
      + 'throwaway name such as ni_concurrency.',
    )
    process.exit(1)
  }
}

const INSTALL_HELP = `
PostgreSQL was not found on PATH.

PRODUCTION RUNS PostgreSQL 17.6, so use the 17 series.

OPTION A — no administrator rights needed (recommended)
  The official Windows binaries are published as a plain ZIP: no installer, no
  Windows service, no registry entries, nothing to uninstall.
    1. Download the PostgreSQL 17 Windows x86-64 BINARIES zip from
       https://www.enterprisedb.com/download-postgresql-binaries
       (this is the distribution postgresql.org links to for Windows)
    2. Extract to C:\\pgsql17   (any folder you own is fine)
    3. Create and start an isolated cluster on a non-default port:
         C:\\pgsql17\\bin\\initdb.exe -D C:\\pgdata-ni -U postgres --auth=trust -E UTF8
         C:\\pgsql17\\bin\\pg_ctl.exe -D C:\\pgdata-ni -o "-p 55432" -l C:\\pgdata-ni\\log start
         C:\\pgsql17\\bin\\createdb.exe -h localhost -p 55432 -U postgres ni_concurrency
    4. Add C:\\pgsql17\\bin to PATH for this shell, then run this script.
  Remove it later by stopping pg_ctl and deleting the two folders.

OPTION B — winget, needs administrator approval
    winget install --id PostgreSQL.PostgreSQL.17 --source winget
  This installs a system-wide Windows service on port 5432 and prompts for a
  superuser password. Heavier, and not needed for this verification.

Nothing in this harness touches Production.
`

// ─── One psql session, held open ─────────────────────────────────────────────

let sentinelSeq = 0

class Session {
  constructor(name) {
    this.name = name
    this.proc = spawn('psql', [
      '-X',                      // no psqlrc
      '-q',                      // quiet
      '-A',                      // unaligned
      '-t',                      // tuples only
      '-F', '|',
      '-h', PGHOST, '-p', PGPORT, '-U', PGUSER, '-d', PGDATABASE,
    ], { stdio: ['pipe', 'pipe', 'pipe'] })

    this.out = ''
    this.err = ''
    this.proc.stdout.on('data', (d) => { this.out += d.toString() })
    this.proc.stderr.on('data', (d) => { this.err += d.toString() })
    this.dead = new Promise((r) => this.proc.on('exit', r))
  }

  /**
   * Run SQL and wait for it to finish.
   *
   * The sentinel is emitted on stdout (\echo) AND stderr (\warn), and both
   * must arrive. Waiting only for stdout would let an error message land after
   * the next command had already been issued, and the failure would then be
   * attributed to the wrong statement.
   */
  async exec(sql) {
    const token = `__NI_SENT_${++sentinelSeq}__`
    const startOut = this.out.length
    const startErr = this.err.length
    this.proc.stdin.write(`${sql}\n\\echo ${token}\n\\warn ${token}\n`)

    const deadline = Date.now() + 15000
    for (;;) {
      if (this.out.includes(token) && this.err.includes(token)) break
      if (Date.now() > deadline) {
        return { rows: [], error: `TIMEOUT waiting for ${this.name}: ${sql.slice(0, 80)}` }
      }
      await new Promise((r) => setTimeout(r, 4))
    }

    const outChunk = this.out.slice(startOut).split(token)[0]
    const errChunk = this.err.slice(startErr).split(token)[0]
    const rows = outChunk.split('\n').map((l) => l.trim()).filter(Boolean)
    const error = errChunk.trim() || null
    return { rows, error }
  }

  /**
   * Begin a statement WITHOUT waiting for it.
   *
   * This is what makes a real interleaving possible: the statement is left
   * blocking on a lock while another session proceeds. Returns a settle
   * function that waits for it to come back.
   */
  fire(sql) {
    const token = `__NI_SENT_${++sentinelSeq}__`
    const startOut = this.out.length
    const startErr = this.err.length
    this.proc.stdin.write(`${sql}\n\\echo ${token}\n\\warn ${token}\n`)

    return async (timeoutMs = 15000) => {
      const deadline = Date.now() + timeoutMs
      for (;;) {
        if (this.out.includes(token) && this.err.includes(token)) break
        if (Date.now() > deadline) return { rows: [], error: 'STILL BLOCKED', blocked: true }
        await new Promise((r) => setTimeout(r, 4))
      }
      const outChunk = this.out.slice(startOut).split(token)[0]
      const errChunk = this.err.slice(startErr).split(token)[0]
      return {
        rows: outChunk.split('\n').map((l) => l.trim()).filter(Boolean),
        error: errChunk.trim() || null,
        blocked: false,
      }
    }
  }

  /** Is the fired statement still waiting? Used to prove a lock is held. */
  async isBlocked(settle) {
    const r = await settle(600)
    return r.blocked === true ? null : r
  }

  async close() {
    try { this.proc.stdin.write('\\q\n') } catch { /* already gone */ }
    this.proc.stdin.end()
    await Promise.race([this.dead, new Promise((r) => setTimeout(r, 2000))])
  }
}

// ─── Schema ──────────────────────────────────────────────────────────────────

function stripComments(src) {
  return src.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')
}

async function buildSchema(s) {
  const steps = [
    ['drop + recreate public', 'drop schema if exists public cascade; create schema public;'],
    ['drop auth', 'drop schema if exists auth cascade;'],
    ['scaffold', readFileSync(SCAFFOLD, 'utf8')],
    ['0071', stripComments(readFileSync(join(MIGRATIONS, '0071_effective_test_authority.sql'), 'utf8'))],
    ['0072', stripComments(readFileSync(join(MIGRATIONS, '0072_non_clinical_contributor.sql'), 'utf8'))],
  ]
  for (const [label, sql] of steps) {
    const r = await s.exec(sql)
    // The scaffold creates roles that may already exist from a prior run.
    const benign = /already exists|does not exist/i
    if (r.error && !benign.test(r.error)) {
      throw new Error(`schema step "${label}" failed:\n${r.error}`)
    }
  }

  // Identities and a designated test case. Nothing professional is fabricated:
  // PT and PS carry ABSENT evidence only, which is what the override covers.
  const seed = `
    select set_config('test.auth_uid', '', false);
    insert into profiles (id, role, is_test_data) values
      ('${ADMIN}','admin',true), ('${ADMIN2}','admin',true),
      ('${CLIENT_T}','user',true),
      ('${PE}','practitioner',false), ('${PE2}','practitioner',false),
      ('${PT}','practitioner',true), ('${PS}','practitioner',true)
    on conflict (id) do nothing;
    insert into client_cases (id, client_id, status, is_test_data)
      values ('${CASE_T}','${CLIENT_T}','active',true)
      on conflict (id) do nothing;
    update testing_mode set enabled = true, changed_by = '${ADMIN}';
  `
  const r = await s.exec(seed)
  if (r.error) throw new Error(`seed failed:\n${r.error}`)
}

/**
 * Seed the scaffold's table-driven eligibility stub (`test_eligibility`).
 *
 * PE and PE2 are genuinely eligible. PT and PS carry `credential_missing`
 * only — ABSENT evidence, which is inside the published override scope, so
 * testing mode can reach them honestly. No adverse finding is invented.
 */
async function seedEligibility(s) {
  const r = await s.exec(`
    insert into test_eligibility (practitioner_id, case_role, eligible, blockers) values
      ('${PE}','lead',true,'{}'), ('${PE}','care_team',true,'{}'), ('${PE}','student',true,'{}'),
      ('${PE2}','lead',true,'{}'), ('${PE2}','care_team',true,'{}'), ('${PE2}','student',true,'{}'),
      ('${PT}','lead',false,'{credential_missing}'),
      ('${PT}','care_team',false,'{credential_missing}'),
      ('${PS}','student',false,'{credential_missing}')
    on conflict (practitioner_id, case_role) do update
      set eligible = excluded.eligible, blockers = excluded.blockers;
  `)
  if (r.error) throw new Error(`eligibility stub seed failed:\n${r.error}`)
}

const resetTeam = (s) => s.exec(
  `select set_config('test.auth_uid','${ADMIN}',false);`
  + ` delete from case_team_roles where case_id = '${CASE_T}';`,
)

// ─── The matrix ──────────────────────────────────────────────────────────────

const results = []
function record(id, title, invariant, pass, evidence) {
  results.push({ id, title, invariant, pass, evidence })
  const mark = pass === true ? 'PASS' : pass === false ? 'FAIL' : 'INCONCLUSIVE'
  console.log(`\n[${id}] ${title}\n     invariant: ${invariant}\n     ${mark} — ${evidence}`)
}

const assignSql = (practitioner, role, actor, supervisor = null) =>
  `insert into case_team_roles (case_id, practitioner_id, team_role, supervisor_id, assigned_by)`
  + ` values ('${CASE_T}','${practitioner}','${role}',`
  + `${supervisor ? `'${supervisor}'` : 'null'},'${actor}');`

const actAs = (uid) => `select set_config('test.auth_uid','${uid}',false);`

async function activeCount(s, role) {
  const r = await s.exec(
    `select count(*) from case_team_roles where case_id='${CASE_T}'`
    + `${role ? ` and team_role='${role}'` : ''} and ended_at is null;`,
  )
  return Number(r.rows[0] ?? -1)
}

async function scenarioA(s1, s2) {
  await resetTeam(s1)
  await s1.exec(`begin; ${actAs(ADMIN)}`)
  await s2.exec(`begin; ${actAs(ADMIN2)}`)

  const r1 = await s1.exec(assignSql(PE, 'lead', ADMIN))
  // Fired, not awaited: it must block on the partial unique index while S1
  // still holds its uncommitted row. That blocking IS the mechanism.
  const settle2 = s2.fire(assignSql(PE2, 'lead', ADMIN2))
  const stillWaiting = await s2.isBlocked(settle2)

  await s1.exec('commit;')
  const r2 = stillWaiting ?? await settle2()
  await s2.exec('commit;')

  const leads = await activeCount(s1, 'lead')
  const secondRefused = Boolean(r2.error) || r1.error !== null
  record(
    'A', 'Two administrators assign a Lead to one case at the same time',
    'exactly one active Lead survives (uniq_active_lead_per_case)',
    leads === 1 && secondRefused,
    `active leads=${leads}; second attempt ${r2.error ? 'refused: ' + r2.error.split('\n')[0] : 'succeeded'}`
    + `; blocked before commit=${stillWaiting === null}`,
  )
}

async function scenarioB(s1, s2) {
  await resetTeam(s1)
  await s1.exec(`begin; ${actAs(ADMIN)}`)
  await s2.exec(`begin; ${actAs(ADMIN2)}`)

  await s1.exec(assignSql(PE, 'care_team', ADMIN))
  const settle2 = s2.fire(assignSql(PE, 'care_team', ADMIN2))
  const waiting = await s2.isBlocked(settle2)
  await s1.exec('commit;')
  const r2 = waiting ?? await settle2()
  await s2.exec('commit;')

  const n = await activeCount(s1, 'care_team')
  record(
    'B', 'The same practitioner is assigned twice to one case concurrently',
    'one active role per person per case (uniq_active_role_per_practitioner_case)',
    n === 1 && Boolean(r2.error),
    `active roles for that person=${n}; second ${r2.error ? 'refused: ' + r2.error.split('\n')[0] : 'succeeded'}`,
  )
}

async function scenarioC(s1, s2) {
  await resetTeam(s1)
  await s1.exec(`${actAs(ADMIN)} update testing_mode set enabled=true, changed_by='${ADMIN}';`)

  await s1.exec(`begin; ${actAs(ADMIN)}`)
  // S1 observes that the override is active, but has not yet written.
  const seen = await s1.exec(
    `select override_active from effective_eligibility('${PT}','${CASE_T}','care_team');`,
  )

  // S2 withdraws the override and commits.
  const settleOff = s2.fire(
    `${actAs(ADMIN2)} update testing_mode set enabled=false, changed_by='${ADMIN2}';`,
  )
  const offBlocked = await s2.isBlocked(settleOff)
  const offResult = offBlocked ?? await settleOff()

  // S1 now tries to rely on the override it saw a moment ago.
  const r1 = await s1.exec(assignSql(PT, 'care_team', ADMIN))
  await s1.exec('commit;')
  if (offBlocked === null) await settleOff()

  const n = await activeCount(s1, 'care_team')
  const switchState = await s1.exec('select enabled from testing_mode;')
  const off = switchState.rows[0] === 'f'

  // The invariant is one-directional: if the switch is off at commit time, the
  // assignment must NOT exist. If S2 was made to wait by lock_testing_authority
  // then S1 legitimately wins and the role may exist — with the override still
  // active at that moment. Both are safe; an assignment surviving a WITHDRAWN
  // override is not.
  const safe = off ? n === 0 : true
  record(
    'C', 'The override is withdrawn while an assignment relying on it is in flight',
    'no assignment survives on the strength of an override already withdrawn',
    safe,
    `override seen as active=${seen.rows[0]}; switch-off ${offBlocked === null ? 'blocked until S1 finished' : 'committed immediately'}`
    + `; final switch=${off ? 'OFF' : 'ON'}; surviving roles=${n}`
    + `; assignment ${r1.error ? 'refused' : 'accepted'}`
    + (offResult?.error ? `; switch error: ${offResult.error.split('\n')[0]}` : ''),
  )
}

async function scenarioD(s1, s2) {
  const before = await s1.exec("select count(*) from audit_logs where action='testing_mode.changed';")
  await s1.exec(`begin; ${actAs(ADMIN)}`)
  await s2.exec(`begin; ${actAs(ADMIN2)}`)

  await s1.exec(`update testing_mode set enabled=true, changed_by='${ADMIN}';`)
  const settle2 = s2.fire(`update testing_mode set enabled=false, changed_by='${ADMIN2}';`)
  const waiting = await s2.isBlocked(settle2)
  await s1.exec('commit;')
  const r2 = waiting ?? await settle2()
  await s2.exec('commit;')

  const after = await s1.exec("select count(*) from audit_logs where action='testing_mode.changed';")
  const added = Number(after.rows[0]) - Number(before.rows[0])
  const final = await s1.exec('select enabled from testing_mode;')
  record(
    'D', 'Two administrators flip the master switch simultaneously',
    'the writes serialise, the final state is deterministic, and BOTH are audited',
    waiting === null && added === 2 && (final.rows[0] === 't' || final.rows[0] === 'f'),
    `second flip ${waiting === null ? 'blocked until the first committed' : 'did NOT block'}`
    + `; audit rows added=${added} (expected 2); final switch=${final.rows[0]}`
    + (r2.error ? `; error: ${r2.error.split('\n')[0]}` : ''),
  )
}

async function scenarioE(s1, s2) {
  await resetTeam(s1)
  await s1.exec(`${actAs(ADMIN)} ${assignSql(PE, 'lead', ADMIN)}`)
  const roleId = (await s1.exec(
    `select id from case_team_roles where case_id='${CASE_T}' and team_role='lead' and ended_at is null;`,
  )).rows[0]

  if (!roleId) {
    record('E', 'Replacing a Lead: end and assign race each other',
      'never two active Leads, and never zero when a replacement was accepted',
      null, 'could not seat an initial Lead — eligibility stub may be absent')
    return
  }

  await s1.exec(`begin; ${actAs(ADMIN)}`)
  await s2.exec(`begin; ${actAs(ADMIN2)}`)

  // S2 tries to seat the incoming Lead BEFORE the outgoing one is ended.
  const settle2 = s2.fire(assignSql(PE2, 'lead', ADMIN2))
  // S1 ends the outgoing Lead.
  await s1.exec(
    `update case_team_roles set ended_at = now(), end_reason='replaced' where id='${roleId}';`,
  )
  const waiting = await s2.isBlocked(settle2)
  await s1.exec('commit;')
  const r2 = waiting ?? await settle2()
  await s2.exec('commit;')

  const leads = await activeCount(s1, 'lead')
  record(
    'E', 'Replacing a Lead: end and assign race each other',
    'never two active Leads at any committed point',
    leads <= 1,
    `active leads after the race=${leads}; incoming ${r2.error ? 'refused: ' + r2.error.split('\n')[0] : 'accepted'}`,
  )
}

async function scenarioF(s1, s2) {
  const exists = await s1.exec(
    "select 1 from information_schema.tables where table_schema='public' and table_name='case_taking_sessions';",
  )
  if (!exists.rows.length) {
    record('F', 'Two sessions sign the same case-taking record at once',
      'exactly one signature is recorded', null,
      'case_taking_sessions is not present in the scaffold')
    return
  }

  await resetTeam(s1)
  await s1.exec(`${actAs(ADMIN)} ${assignSql(PE, 'lead', ADMIN)}`)
  const mk = await s1.exec(
    `insert into case_taking_sessions`
    + ` (case_id, consultation_seq, consultation_kind, started_by, state)`
    + ` values ('${CASE_T}', 1, 'initial', '${PE}', 'ready_for_sign_off') returning id;`,
  )
  const sessionId = mk.rows[0]
  if (!sessionId || mk.error) {
    record('F', 'Two sessions sign the same case-taking record at once',
      'exactly one signature is recorded', null,
      `could not create a signable session: ${mk.error?.split('\n')[0] ?? 'no id returned'}`)
    return
  }

  // sign_case_taking_session RETURNS a verdict rather than raising, so the
  // refusal arrives as signed=false with a reason — not as an error. Reading
  // only stderr here would have scored a silent double-signature as a pass.
  const sign = (sess) =>
    sess.fire(`select signed, coalesce(refusal,'-') from sign_case_taking_session('${sessionId}', 1);`)

  await s1.exec(`begin; ${actAs(PE)}`)
  await s2.exec(`begin; ${actAs(PE)}`)
  const settle1 = sign(s1)
  const settle2 = sign(s2)
  const r1 = await settle1()
  const r2 = await settle2()
  await s1.exec('commit;')
  await s2.exec('commit;')

  const verdict = (r) => {
    if (r.error) return { signed: false, why: r.error.split('\n')[0] }
    const [signed, why] = (r.rows[0] ?? 'f|no row').split('|')
    return { signed: signed === 't', why }
  }
  const v1 = verdict(r1)
  const v2 = verdict(r2)

  const signed = await s1.exec(
    `select count(*) from case_taking_sessions where id='${sessionId}' and signed_off_at is not null;`,
  )
  const signedRows = Number(signed.rows[0])
  const exactlyOneClaimed = (v1.signed ? 1 : 0) + (v2.signed ? 1 : 0) === 1
  record(
    'F', 'Two sessions sign the same case-taking record at once',
    'exactly one signature is recorded; the second is refused with a reason',
    signedRows === 1 && exactlyOneClaimed,
    `stored signatures=${signedRows}; S1 signed=${v1.signed} (${v1.why}); `
    + `S2 signed=${v2.signed} (${v2.why})`,
  )
}

async function scenarioG(s1, s2) {
  await s1.exec(`${actAs(ADMIN)} update testing_mode set new_cases_default_test=true, changed_by='${ADMIN}';`)
  const newCase = '00000000-0000-4000-8000-0000000000d9'
  await s1.exec(`delete from client_cases where id='${newCase}';`)

  await s1.exec(`begin; ${actAs(ADMIN)}`)
  await s2.exec(`begin; ${actAs(ADMIN2)}`)

  // S1 creates a case; its designation comes from the trigger reading the flag.
  const ins = s1.fire(
    `insert into client_cases (id, client_id, status) values ('${newCase}','${CLIENT_T}','active');`,
  )
  // S2 flips the default underneath it.
  const flip = s2.fire(
    `update testing_mode set new_cases_default_test=false, changed_by='${ADMIN2}';`,
  )
  const r1 = await ins()
  await s1.exec('commit;')
  const r2 = await flip()
  await s2.exec('commit;')

  const got = await s1.exec(`select is_test_data from client_cases where id='${newCase}';`)
  const designation = got.rows[0]
  // The column is NOT NULL, so the only unacceptable outcome is an absent or
  // unreadable designation. Either committed value is correct.
  record(
    'G', 'A case is created while the new-case designation default is flipped',
    'every case commits with a definite designation — never NULL, never torn',
    designation === 't' || designation === 'f',
    `designation=${designation ?? 'MISSING'}; insert ${r1.error ? 'refused: ' + r1.error.split('\n')[0] : 'accepted'}`
    + `; flip ${r2.error ? 'refused' : 'accepted'}`,
  )
}

async function scenarioH(s1, s2) {
  const have = await s1.exec(
    "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace"
    + " where n.nspname='public' and p.proname in ('lock_case','lock_testing_authority');",
  )
  if (Number(have.rows[0]) < 2) {
    record('H', 'Crossed lock ordering between two sessions',
      'no deadlock, or a clean error rather than a hang', null,
      'lock_case / lock_testing_authority not both present')
    return
  }

  await s1.exec(`begin; ${actAs(ADMIN)}`)
  await s2.exec(`begin; ${actAs(ADMIN2)}`)

  // Deliberately opposite acquisition orders — the classic deadlock shape.
  await s1.exec(`select lock_case('${CASE_T}');`)
  await s2.exec('select lock_testing_authority();')

  const s1Second = s1.fire('select lock_testing_authority();')
  const s2Second = s2.fire(`select lock_case('${CASE_T}');`)

  const r1 = await s1Second(8000)
  const r2 = await s2Second(8000)
  await s1.exec('rollback;')
  await s2.exec('rollback;')

  const hung = r1.blocked === true && r2.blocked === true
  const deadlockDetected = /deadlock/i.test(r1.error ?? '') || /deadlock/i.test(r2.error ?? '')
  record(
    'H', 'Crossed lock ordering between two sessions',
    'the system never hangs indefinitely: it either serialises or reports a deadlock',
    !hung,
    hung
      ? 'BOTH sessions were still blocked after 8s — a genuine deadlock that Postgres did not break'
      : deadlockDetected
        ? 'PostgreSQL detected and broke the cycle, returning a deadlock error — safe, but the '
          + 'two lock helpers are reachable in opposite orders and that ordering should be fixed'
        : 'both acquisitions completed; the helpers serialise without a cycle',
  )
}

// ─── Run ─────────────────────────────────────────────────────────────────────

async function main() {
  assertLocal()

  if (!existsSync(SCAFFOLD)) {
    console.error(`Scaffold not found at ${SCAFFOLD}`)
    process.exit(1)
  }

  const probe = spawn('psql', ['--version'])
  const ok = await new Promise((r) => {
    probe.on('error', () => r(false))
    probe.on('exit', (code) => r(code === 0))
  })
  if (!ok) { console.error(INSTALL_HELP); process.exit(2) }

  console.log(`WP3 §13 concurrency matrix`)
  console.log(`target: ${PGUSER}@${PGHOST}:${PGPORT}/${PGDATABASE}  (local only, schema rebuilt)`)

  const s1 = new Session('S1')
  const s2 = new Session('S2')

  try {
    const alive = await s1.exec('select 1;')
    if (alive.error) {
      console.error(`\nCould not query the server:\n${alive.error}\n${INSTALL_HELP}`)
      process.exit(2)
    }

    console.log('\nbuilding an isolated schema (scaffold + 0071 + 0072)…')
    await buildSchema(s1)
    await seedEligibility(s1)
    console.log('schema ready.')

    await scenarioA(s1, s2)
    await scenarioB(s1, s2)
    await scenarioC(s1, s2)
    await scenarioD(s1, s2)
    await scenarioE(s1, s2)
    await scenarioF(s1, s2)
    await scenarioG(s1, s2)
    await scenarioH(s1, s2)
  } finally {
    await s1.close()
    await s2.close()
  }

  const pass = results.filter((r) => r.pass === true).length
  const fail = results.filter((r) => r.pass === false).length
  const inc = results.filter((r) => r.pass === null).length

  console.log('\n' + '─'.repeat(78))
  console.log(`A–H concurrency matrix: ${pass} pass, ${fail} fail, ${inc} inconclusive`)
  for (const r of results) {
    const mark = r.pass === true ? 'PASS' : r.pass === false ? 'FAIL' : '????'
    console.log(`  ${mark}  ${r.id}  ${r.title}`)
  }
  console.log('─'.repeat(78))
  if (inc > 0) {
    console.log('An INCONCLUSIVE result is not a pass. It means the scenario could not be set up,')
    console.log('and the invariant it covers remains unverified.')
  }
  process.exit(fail > 0 ? 1 : 0)
}

main().catch((e) => { console.error('\nharness error:', e.message); process.exit(1) })
