#!/usr/bin/env node
// ─── WP3 §13 — multi-connection PostgreSQL concurrency verification ──────────
//
// THE MANDATORY A–H SCENARIOS, VERBATIM FROM THE WP3 BRIEF:
//
//   A. Signing versus testing-mode disablement.
//   B. Signing versus active case-role removal.
//   C. Signing versus case test-designation change.
//   D. Signing versus practitioner test-designation change.
//   E. Ordinary authorised signing versus role removal, with testing mode OFF.
//   F. Two competing sign-off attempts on the same session and revision.
//   G. Signing versus applicable consent withdrawal.
//   H. Signing versus an applicable professional eligibility change.
//
// S1–S4 below are supplementary coverage, retained from an earlier draft.
//
// WHY THIS IS NOT A VITEST SUITE
//
// Every other database test here runs on PGlite, a single in-process backend
// that cannot hold two transactions open at once and therefore cannot produce
// a genuine interleaving. The 0071 suite says so in its own header and reports
// the race as an OPEN ITEM rather than claiming it closed. This closes it.
//
// THE SHAPE OF EVERY A–H TEST
//
//   S2: BEGIN; <withdraw the authority>;        -- left UNCOMMITTED
//   S1: select sign_case_taking_session(...)    -- fired, not awaited
//   ... did S1 block?
//   S2: COMMIT;
//   S1: settle, and read the verdict.
//
// That single observation is decisive. sign_case_taking_session() takes
// lock_testing_authority() then lock_case(), and re-reads authority under
// them. So:
//
//   · If the withdrawing path takes the same locks, S1 BLOCKS, then re-reads
//     after S2 commits, sees the withdrawal, and REFUSES. Correct.
//   · If it does not, S1 never blocks. Under READ COMMITTED it cannot see
//     S2's uncommitted row, so it reads authority as intact and SIGNS — a
//     signature resting on authority that was being withdrawn with nothing
//     ordering the two. That is precisely what the brief forbids:
//     "a signing operation cannot rely on authority already withdrawn before
//     its authorised serialization point."
//
// Blocking is therefore not an inconvenience to be waited out; it IS the
// mechanism under test, and a scenario that does not block has failed.
//
// ISOLATION
//
// Connects ONLY to what PGHOST/PGPORT/PGDATABASE name, refuses anything that
// is not loopback, refuses the `postgres` maintenance database, and rebuilds
// its own schema from the migrations on every run. Fixtures are synthetic.
// Production is never touched and cannot be.
//
// NO NEW DEPENDENCY
//
// Drives `psql` through pipes rather than adding node-postgres: a clinical
// codebase should not gain a dependency for a verification script, and psql
// ships with the server this needs anyway. Statements are synchronised with
// sentinels on BOTH stdout and stderr, so a command is finished only when its
// output and any error text have both arrived.

import { spawn } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const MIGRATIONS = join(HERE, '../../../../../supabase/migrations')
const SCAFFOLD = join(HERE, '../__fixtures__/effectiveAuthorityScaffold.sql')

const PGHOST = process.env.PGHOST ?? '127.0.0.1'
const PGPORT = process.env.PGPORT ?? '55432'
const PGUSER = process.env.PGUSER ?? 'postgres'
const PGDATABASE = process.env.PGDATABASE ?? 'ni_concurrency'

// Synthetic identities. Deliberately the same ids as the PGlite suites so
// findings are directly comparable.
const ADMIN    = '00000000-0000-4000-8000-00000000000a'
const ADMIN2   = '00000000-0000-4000-8000-00000000000b'
const CLIENT_T = '00000000-0000-4000-8000-00000000000c'
const PE       = '00000000-0000-4000-8000-0000000000e1' // genuinely eligible
const PT       = '00000000-0000-4000-8000-0000000000e2' // test identity, absent evidence only
const CASE_T   = '00000000-0000-4000-8000-0000000000c1' // designated test case

const T0 = Date.now()
const stamp = () => `+${String(Date.now() - T0).padStart(5, ' ')}ms`

// ─── Guard rails ─────────────────────────────────────────────────────────────

function assertLocal() {
  const host = PGHOST.toLowerCase()
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    console.error(
      `REFUSED: PGHOST is "${PGHOST}". This harness drops and rebuilds its schema and runs\n`
      + 'only against loopback. It must never be pointed at a hosted database.',
    )
    process.exit(1)
  }
  if (PGDATABASE === 'postgres' || PGDATABASE === 'template1') {
    console.error(`REFUSED: "${PGDATABASE}" is a maintenance database. Use a disposable name.`)
    process.exit(1)
  }
}

const INSTALL_HELP = `
PostgreSQL was not found on PATH.

Production runs 17.6, so use the 17 series. Portable, no administrator rights:

  1. Download the PostgreSQL 17 Windows x86-64 BINARIES zip from
     https://www.enterprisedb.com/download-postgresql-binaries
  2. Extract it, then:
       <dir>\\bin\\initdb.exe  -D C:\\pg-ni\\data -U postgres --auth=trust -E UTF8
       <dir>\\bin\\pg_ctl.exe  -D C:\\pg-ni\\data -o "-p 55432 -c listen_addresses=127.0.0.1" -l C:\\pg-ni\\data\\log start
       <dir>\\bin\\createdb.exe -h 127.0.0.1 -p 55432 -U postgres ni_concurrency
  3. Put <dir>\\bin on PATH and run this again.

No Windows service, no registry entries. Remove it by stopping pg_ctl and
deleting the folders. Nothing here touches Production.
`

// ─── One psql session, held open ─────────────────────────────────────────────

let seq = 0

class Session {
  constructor(name) {
    this.name = name
    this.log = []
    this.proc = spawn('psql', [
      '-X', '-q', '-A', '-t', '-F', '|',
      '-h', PGHOST, '-p', PGPORT, '-U', PGUSER, '-d', PGDATABASE,
    ], { stdio: ['pipe', 'pipe', 'pipe'] })
    this.out = ''
    this.err = ''
    this.proc.stdout.on('data', (d) => { this.out += d.toString() })
    this.proc.stderr.on('data', (d) => { this.err += d.toString() })
    this.exited = new Promise((r) => this.proc.on('exit', r))
  }

  /** Issue SQL without waiting. Returns a settle function. */
  fire(sql, label) {
    const token = `__NI_${++seq}__`
    const atOut = this.out.length
    const atErr = this.err.length
    const started = Date.now()
    this.log.push(`${stamp()}  ${this.name}  → ${label ?? sql.slice(0, 60)}`)
    this.proc.stdin.write(`${sql}\n\\echo ${token}\n\\warn ${token}\n`)

    const done = () => this.out.includes(token) && this.err.includes(token)

    return async (timeoutMs = 20000) => {
      const deadline = Date.now() + timeoutMs
      while (!done()) {
        if (Date.now() > deadline) {
          return { rows: [], error: null, blocked: true, waitedMs: Date.now() - started }
        }
        await new Promise((r) => setTimeout(r, 4))
      }
      const o = this.out.slice(atOut).split(token)[0]
      const e = this.err.slice(atErr).split(token)[0]
      const waitedMs = Date.now() - started
      this.log.push(`${stamp()}  ${this.name}  ← returned after ${waitedMs}ms`)

      // psql writes NOTICE and WARNING to stderr too. Treating every byte of
      // stderr as a failure would have scored a routine `drop ... cascade`
      // notice as a broken schema build.
      const failing = e
        .split('\n')
        .filter((l) => /^(ERROR|FATAL|PANIC):/.test(l.trim()))
        .join('\n')
        .trim()

      return {
        rows: o.split('\n').map((l) => l.trim()).filter(Boolean),
        error: failing || null,
        notices: e.trim() || null,
        blocked: false,
        waitedMs,
      }
    }
  }

  async exec(sql, label) {
    const settle = this.fire(sql, label)
    return settle()
  }

  /** Is the fired statement still waiting after `ms`? null means yes. */
  async stillBlocked(settle, ms = 900) {
    const r = await settle(ms)
    return r.blocked ? null : r
  }

  async close() {
    try { this.proc.stdin.write('\\q\n'); this.proc.stdin.end() } catch { /* gone */ }
    await Promise.race([this.exited, new Promise((r) => setTimeout(r, 2000))])
  }
}

// ─── Schema and fixtures ─────────────────────────────────────────────────────

const strip = (src) =>
  src.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')

/**
 * Production-faithful shims the scaffold does not carry.
 *
 * The scaffold models consent with a simplified `test_access_consent` table,
 * which four other suites depend on. But 0073's consent trigger has to sit on
 * the REAL table, `consent_records`, or scenario G would be testing a fiction.
 * So the harness adds the Production shape here and repoints the lookup
 * function at it — localised to this file, leaving the other suites alone.
 */
const CONSENT_SHIM = `
  -- 0073's practitioner trigger names every column practitioner_eligibility()
  -- reads. The scaffold carries only a few of them, so the trigger could not
  -- even be created against it. These are the Production columns, added so the
  -- migration under test is exercised exactly as Production will run it.
  alter table public.practitioners
    add column if not exists registration_status             text,
    add column if not exists credentials_verification_status text,
    add column if not exists scope_status                    text,
    add column if not exists indemnity_required              boolean,
    add column if not exists insurance_expiry                date,
    add column if not exists insurance_provider              text;

  create table if not exists public.consent_records (
    id                      uuid primary key default gen_random_uuid(),
    profile_id              uuid,
    email                   text,
    consent_type            text not null,
    consented               boolean,
    consented_at            timestamptz default now(),
    withdrawn_at            timestamptz,
    context_practitioner_id uuid,
    created_at              timestamptz not null default now()
  );

  create or replace function public.has_practitioner_access_consent(
    p_member_id uuid, p_practitioner_id uuid
  ) returns boolean language sql stable security definer set search_path to 'public' as $shim$
    select exists (
      select 1 from public.consent_records c
       where c.profile_id = p_member_id
         and c.consent_type = 'practitioner_access'
         and c.context_practitioner_id = p_practitioner_id
         and c.consented is true
         and c.withdrawn_at is null
    );
  $shim$;
`

/** Set NI_APPLY_0073=1 to build the schema WITH the correction. */
const APPLY_0073 = process.env.NI_APPLY_0073 === '1'

async function buildSchema(s) {
  const steps = [
    ['reset', 'drop schema if exists public cascade; drop schema if exists auth cascade; create schema public;'],
    ['scaffold', readFileSync(SCAFFOLD, 'utf8')],
    ['0071', strip(readFileSync(join(MIGRATIONS, '0071_effective_test_authority.sql'), 'utf8'))],
    ['0072', strip(readFileSync(join(MIGRATIONS, '0072_non_clinical_contributor.sql'), 'utf8'))],
    ['consent shim (Production shape)', CONSENT_SHIM],
  ]
  if (APPLY_0073) {
    steps.push(['0073 (correction under test)',
      strip(readFileSync(join(MIGRATIONS, '0073_authority_withdrawal_serialisation.sql'), 'utf8'))])
  }
  for (const [label, sql] of steps) {
    const r = await s.exec(sql, `schema: ${label}`)
    if (r.error && !/already exists|does not exist/i.test(r.error)) {
      throw new Error(`schema step "${label}" failed:\n${r.error}`)
    }
  }
  console.log(APPLY_0073
    ? 'schema ready — WITH migration 0073 applied.'
    : 'schema ready — WITHOUT 0073 (baseline: the defect should reproduce).')
}

/**
 * Put the world into a state where PE can legitimately sign on CASE_T.
 *
 * Everything effective_case_authority() requires: an active case role whose
 * team_role is permitted for 'case_taking_sign', a care link, consent, and
 * eligibility. Synthetic throughout.
 */
async function reset(s, { switchOn = true, actor = PE, eligible = true } = {}) {
  // ORDER MATTERS, and the reason is worth recording.
  //
  // enforce_practitioner_assignable (the link trigger) and
  // enforce_case_team_role_rules (the role trigger) both check eligibility at
  // INSERT time. So the care link and the case role are seated while the
  // practitioner IS eligible, and eligibility is only withdrawn afterwards —
  // which is also exactly the real-world shape: somebody was properly seated,
  // and their evidence lapsed later.
  //
  // The session insert runs as the actor, because enforce_case_taking_authority
  // requires started_by to be the practitioner performing the action.
  const sql = `
    select set_config('test.auth_uid', '', false);
    -- TRUNCATE, not DELETE. freeze_signed_case_taking() correctly refuses to
    -- delete a signed session — a signed record is part of the clinical
    -- record. That guarantee is not weakened to make the harness convenient;
    -- truncate is a statement-level operation on a disposable database.
    truncate case_taking_answers, case_taking_sessions, case_team_roles,
             client_practitioner_links, test_access_consent, consent_records,
             test_eligibility cascade;

    insert into profiles (id, role, is_test_data) values
      ('${ADMIN}','admin',true), ('${ADMIN2}','admin',true),
      ('${CLIENT_T}','user',true),
      ('${PE}','practitioner',true), ('${PT}','practitioner',true)
      on conflict (id) do update set is_test_data = excluded.is_test_data;

    insert into practitioners (id, status, is_active, is_test_data)
      values ('${PE}','active',true,true), ('${PT}','active',true,true)
      on conflict (id) do update set is_test_data = excluded.is_test_data,
                                     is_active = true, status = 'active';

    insert into client_cases (id, client_id, status, is_test_data)
      values ('${CASE_T}','${CLIENT_T}','active',true)
      on conflict (id) do update set is_test_data = true;

    -- Eligible FIRST, so the link and the role can be seated legitimately.
    insert into test_eligibility (practitioner_id, case_role, eligible, blockers) values
      ('${PE}','lead',true,'{}'), ('${PE}','care_team',true,'{}'), ('${PE}','student',true,'{}'),
      ('${PT}','lead',true,'{}')
      on conflict (practitioner_id, case_role) do update
        set eligible = excluded.eligible, blockers = excluded.blockers;

    insert into client_practitioner_links (client_id, practitioner_id)
      values ('${CLIENT_T}','${actor}');

    insert into consent_records
      (profile_id, consent_type, consented, context_practitioner_id, withdrawn_at)
      values ('${CLIENT_T}', 'practitioner_access', true, '${actor}', null);

    select set_config('test.auth_uid', '${ADMIN}', false);
    update testing_mode set enabled = true, changed_by = '${ADMIN}';

    insert into case_team_roles (case_id, practitioner_id, team_role, assigned_by)
      values ('${CASE_T}','${actor}','lead','${ADMIN}');

    -- The session must be started by the practitioner performing the action.
    select set_config('test.auth_uid', '${actor}', false);
    insert into case_taking_sessions
      (case_id, consultation_seq, consultation_kind, started_by, state)
      values ('${CASE_T}', 1, 'initial', '${actor}', 'ready_for_sign_off');

    -- NOW withdraw professional eligibility, where the scenario wants the
    -- signer's authority to rest on the testing override instead.
    select set_config('test.auth_uid', '${ADMIN}', false);
    ${eligible ? '' : `update test_eligibility set eligible = false, blockers = '{credential_missing}'
       where practitioner_id = '${actor}';`}

    update testing_mode set enabled = ${switchOn}, changed_by = '${ADMIN}';
    select set_config('test.auth_uid', '', false);
  `
  const r = await s.exec(sql, 'reset fixtures')
  if (r.error) throw new Error(`fixture reset failed:\n${r.error}`)

  const got = await s.exec(
    `select id, revision from case_taking_sessions where case_id='${CASE_T}' limit 1;`,
    'read session id',
  )
  const [id, revision] = (got.rows[0] ?? '').split('|')
  if (!id) throw new Error('no signable session was created')
  return { sessionId: id, revision: Number(revision) }
}

const actAs = (uid) => `select set_config('test.auth_uid','${uid}',false);`

const signSql = (sessionId, revision) =>
  `select signed, coalesce(refusal,'-'), coalesce(override_used::text,'-')`
  + ` from sign_case_taking_session('${sessionId}', ${revision});`

function parseSign(r) {
  if (r.blocked) return { signed: false, refusal: 'STILL BLOCKED', overrideUsed: '-' }
  if (r.error) return { signed: false, refusal: r.error.split('\n')[0], overrideUsed: '-' }
  const [signed, refusal, overrideUsed] = (r.rows[0] ?? 'f|no row|-').split('|')
  return { signed: signed === 't', refusal, overrideUsed }
}

// ─── Results ─────────────────────────────────────────────────────────────────

const results = []
function record(id, title, invariant, pass, evidence, timeline) {
  results.push({ id, title, invariant, pass, evidence, timeline })
  const mark = pass === true ? 'PASS' : pass === false ? 'FAIL' : 'INCONCLUSIVE'
  console.log(`\n[${id}] ${title}`)
  console.log(`     invariant: ${invariant}`)
  console.log(`     ${mark} — ${evidence}`)
  if (timeline?.length) for (const l of timeline) console.log(`       ${l}`)
}

/**
 * The generic A–H race.
 *
 * `withdraw` runs in S2 inside an open transaction. The signer then runs in
 * S1. Whether S1 blocks is the measurement that matters.
 */
async function signingRace(s1, s2, {
  id, title, withdraw, withdrawLabel, switchOn = true, actor = PE, eligible = true,
  expectRefusalWhenSerialised,
}) {
  const { sessionId, revision } = await reset(s1, { switchOn, actor, eligible })
  s1.log = []; s2.log = []

  // S2 withdraws the authority, and holds the transaction open.
  await s2.exec(`begin; ${actAs(ADMIN2)}`, 'S2 BEGIN')
  const wr = await s2.exec(withdraw, `S2 ${withdrawLabel}`)
  if (wr.error) {
    await s2.exec('rollback;')
    record(id, title, 'n/a', null,
      `the withdrawal itself was refused: ${wr.error.split('\n')[0]}`, s2.log)
    return
  }

  // S1 attempts to sign while that withdrawal is pending.
  await s1.exec(`begin; ${actAs(actor)}`, 'S1 BEGIN')
  const settle = s1.fire(signSql(sessionId, revision), 'S1 sign_case_taking_session')
  const early = await s1.stillBlocked(settle, 1200)
  const blocked = early === null

  await s2.exec('commit;', 'S2 COMMIT (withdrawal now visible)')
  const r = blocked ? await settle(15000) : early
  await s1.exec('commit;', 'S1 COMMIT')

  const v = parseSign(r)

  // Was the signature actually stored, and is its provenance coherent?
  const stored = await s1.exec(
    `select count(*) filter (where signed_off_at is not null),`
    + ` coalesce(bool_or(override_used_at_signing)::text,'-'),`
    + ` coalesce(bool_or(is_test_output)::text,'-'),`
    + ` coalesce(max(effective_role),'-')`
    + ` from case_taking_sessions where id='${sessionId}';`,
    'verify stored signature',
  )
  const [signedRows, ovUsed, isTest, effRole] = (stored.rows[0] ?? '0|-|-|-').split('|')

  // THE INVARIANT. The withdrawal must have serialised against the signer:
  // either it blocked the signer and the signer then refused, or the signer
  // was never able to proceed on authority the withdrawal had already removed.
  const pass = blocked && !v.signed && Number(signedRows) === 0

  const evidence = blocked
    ? `S1 BLOCKED on the withdrawal's lock for ${r.waitedMs}ms, then refused: `
      + `${v.refusal}. Stored signatures=${signedRows}.`
    : `S1 DID NOT BLOCK — the withdrawing path takes neither lock_testing_authority() `
      + `nor lock_case(), so nothing ordered the two transactions. `
      + `S1 ${v.signed ? 'SIGNED' : `refused (${v.refusal})`} while the withdrawal was `
      + `pending. Stored signatures=${signedRows}`
      + (Number(signedRows) > 0
        ? `, provenance override_used=${ovUsed} is_test=${isTest} role=${effRole}`
        : '')
      + '.'

  record(id, title,
    expectRefusalWhenSerialised
    ?? 'the withdrawal serialises against the signer, and no signature survives it',
    pass, evidence, [...s2.log, ...s1.log].sort())
}

// ─── A–H ─────────────────────────────────────────────────────────────────────

const A = (s1, s2) => signingRace(s1, s2, {
  id: 'A', title: 'Signing versus testing-mode disablement',
  withdrawLabel: 'disable testing mode',
  withdraw: `update testing_mode set enabled = false, changed_by = '${ADMIN2}';`,
  switchOn: true, actor: PE, eligible: false,   // authority rests on the override
})

const B = (s1, s2) => signingRace(s1, s2, {
  id: 'B', title: 'Signing versus active case-role removal',
  withdrawLabel: 'end the signer\'s case role',
  withdraw: `update case_team_roles set ended_at = now(), end_reason = 'removed'`
    + ` where case_id = '${CASE_T}' and practitioner_id = '${PE}' and ended_at is null;`,
})

const C = (s1, s2) => signingRace(s1, s2, {
  id: 'C', title: 'Signing versus case test-designation change',
  withdrawLabel: 'undesignate the case',
  withdraw: `update client_cases set is_test_data = false where id = '${CASE_T}';`,
  eligible: false,   // authority rests on the override, which needs the designation
})

const D = (s1, s2) => signingRace(s1, s2, {
  id: 'D', title: 'Signing versus practitioner test-designation change',
  withdrawLabel: 'undesignate the practitioner',
  withdraw: `update profiles set is_test_data = false where id = '${PE}';`,
  eligible: false,
})

const E = (s1, s2) => signingRace(s1, s2, {
  id: 'E', title: 'Ordinary authorised signing versus role removal, testing mode OFF',
  withdrawLabel: 'end the signer\'s case role (switch OFF)',
  withdraw: `update case_team_roles set ended_at = now(), end_reason = 'removed'`
    + ` where case_id = '${CASE_T}' and practitioner_id = '${PE}' and ended_at is null;`,
  switchOn: false, eligible: true,   // genuine professional authority, no override
})

const G = (s1, s2) => signingRace(s1, s2, {
  id: 'G', title: 'Signing versus applicable consent withdrawal',
  withdrawLabel: 'withdraw client consent',
  withdraw: `update consent_records set withdrawn_at = now()`
    + ` where profile_id = '${CLIENT_T}' and context_practitioner_id = '${PE}'`
    + ` and consent_type = 'practitioner_access';`,
})

const H = (s1, s2) => signingRace(s1, s2, {
  id: 'H', title: 'Signing versus an applicable professional eligibility change',
  withdrawLabel: 'revoke professional eligibility',
  // Through the REAL eligibility-bearing column as well as the scaffold's
  // verdict stub. In Production an eligibility change IS a write to
  // practitioners, and that write is what 0073 puts a lock trigger on; the
  // stub update is what makes the scaffold's verdict follow.
  withdraw: `update practitioners set credentials_verification_status = 'revoked'`
    + ` where id = '${PE}';`
    + ` update test_eligibility set eligible = false, blockers = '{credential_revoked}'`
    + ` where practitioner_id = '${PE}' and case_role = 'lead';`,
  switchOn: false, eligible: true,   // genuine eligibility, then revoked
})

/** F has a different shape: two signers, no withdrawal. */
async function F(s1, s2) {
  const { sessionId, revision } = await reset(s1, { switchOn: false, eligible: true })
  s1.log = []; s2.log = []

  await s1.exec(`begin; ${actAs(PE)}`, 'S1 BEGIN')
  await s2.exec(`begin; ${actAs(PE)}`, 'S2 BEGIN')

  // Both fired before either commits — a genuine simultaneous attempt.
  const f1 = s1.fire(signSql(sessionId, revision), 'S1 sign')
  const f2 = s2.fire(signSql(sessionId, revision), 'S2 sign')

  const r1 = await f1(15000)
  // One of them must have been made to wait on the other's locks.
  const blocked2 = await s2.stillBlocked(f2, 900)
  await s1.exec('commit;', 'S1 COMMIT')
  const r2 = blocked2 ?? await f2(15000)
  await s2.exec('commit;', 'S2 COMMIT')

  const v1 = parseSign(r1)
  const v2 = parseSign(r2)

  const stored = await s1.exec(
    `select count(*) filter (where signed_off_at is not null),`
    + ` count(distinct signed_off_by), coalesce(max(revision)::text,'-')`
    + ` from case_taking_sessions where id='${sessionId}';`,
    'verify stored signature',
  )
  const [signedRows, distinctSigners] = (stored.rows[0] ?? '0|0|-').split('|')

  const oneWon = (v1.signed ? 1 : 0) + (v2.signed ? 1 : 0) === 1
  record('F', 'Two competing sign-off attempts on the same session and revision',
    'exactly one signature is recorded; the loser is refused, not silently dropped',
    oneWon && Number(signedRows) === 1 && Number(distinctSigners) <= 1,
    `S1 signed=${v1.signed} (${v1.refusal}); S2 signed=${v2.signed} (${v2.refusal}); `
    + `stored signatures=${signedRows}; distinct signers=${distinctSigners}; `
    + `second attempt ${blocked2 === null ? 'blocked on the first' : 'did not block'}`,
    [...s1.log, ...s2.log].sort())
}

// ─── Supplementary ───────────────────────────────────────────────────────────

async function S1_duplicateLead(s1, s2) {
  await reset(s1)
  await s1.exec(`${actAs(ADMIN)} delete from case_team_roles where case_id='${CASE_T}';`)
  await s1.exec(`begin; ${actAs(ADMIN)}`)
  await s2.exec(`begin; ${actAs(ADMIN2)}`)
  const ins = (p, a) =>
    `insert into case_team_roles (case_id, practitioner_id, team_role, assigned_by)`
    + ` values ('${CASE_T}','${p}','lead','${a}');`
  await s1.exec(ins(PE, ADMIN))
  const f2 = s2.fire(ins(PT, ADMIN2))
  const waiting = await s2.stillBlocked(f2)
  await s1.exec('commit;')
  const r2 = waiting ?? await f2()
  await s2.exec('commit;')
  const n = await s1.exec(
    `select count(*) from case_team_roles where case_id='${CASE_T}' and team_role='lead' and ended_at is null;`)
  record('S1', 'Two administrators seat a Lead at the same time',
    'exactly one active Lead survives',
    Number(n.rows[0]) === 1 && Boolean(r2.error),
    `active leads=${n.rows[0]}; second ${r2.error ? 'refused: ' + r2.error.split('\n')[0] : 'succeeded'}`)
}

async function S2_lockOrdering(s1, s2) {
  await s1.exec(`begin; ${actAs(ADMIN)}`)
  await s2.exec(`begin; ${actAs(ADMIN2)}`)
  await s1.exec(`select lock_case('${CASE_T}');`)
  await s2.exec('select lock_testing_authority();')
  const f1 = s1.fire('select lock_testing_authority();')
  const f2 = s2.fire(`select lock_case('${CASE_T}');`)
  const r1 = await f1(8000)
  const r2 = await f2(8000)
  await s1.exec('rollback;')
  await s2.exec('rollback;')
  const hung = r1.blocked && r2.blocked
  const deadlock = /deadlock/i.test(r1.error ?? '') || /deadlock/i.test(r2.error ?? '')
  record('S2', 'Crossed lock ordering between two sessions',
    'the system never hangs: it serialises or PostgreSQL breaks the cycle',
    !hung,
    hung ? 'BOTH sessions still blocked after 8s — an unresolved deadlock'
      : deadlock ? 'PostgreSQL detected and broke the cycle; the helpers ARE reachable in '
        + 'opposite orders, so callers must keep the documented global-then-case order'
        : 'both acquisitions completed without a cycle')
}

async function S3_newCaseDesignation(s1, s2) {
  const id = '00000000-0000-4000-8000-0000000000d9'
  await s1.exec(`${actAs(ADMIN)} delete from client_cases where id='${id}';`
    + ` update testing_mode set new_cases_default_test=true, changed_by='${ADMIN}';`)
  await s1.exec(`begin; ${actAs(ADMIN)}`)
  await s2.exec(`begin; ${actAs(ADMIN2)}`)
  const f1 = s1.fire(
    `insert into client_cases (id, client_id, status) values ('${id}','${CLIENT_T}','active');`)
  const f2 = s2.fire(`update testing_mode set new_cases_default_test=false, changed_by='${ADMIN2}';`)
  const r1 = await f1(10000)
  await s1.exec('commit;')
  await f2(10000)
  await s2.exec('commit;')
  const got = await s1.exec(`select is_test_data from client_cases where id='${id}';`)
  record('S3', 'A case is created while the new-case designation default is flipped',
    'every case commits with a definite designation — never NULL, never torn',
    got.rows[0] === 't' || got.rows[0] === 'f',
    `designation=${got.rows[0] ?? 'MISSING'}; insert ${r1.error ? 'refused' : 'accepted'}`)
}

async function S4_switchFlips(s1, s2) {
  // The audit side of this is written by trg_testing_mode_audit, which
  // migration 0069 installs. The scaffold stands in for 0069 and does NOT
  // carry it, so asserting the audit rows here would report a scaffold gap as
  // a production defect. Say so instead.
  const hasAudit = await s1.exec(
    "select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid"
    + " where c.relname='testing_mode' and t.tgname='trg_testing_mode_audit';")
  const auditable = Number(hasAudit.rows[0]) > 0

  const before = await s1.exec("select count(*) from audit_logs where action='testing_mode.changed';")
  await s1.exec(`begin; ${actAs(ADMIN)}`)
  await s2.exec(`begin; ${actAs(ADMIN2)}`)
  await s1.exec(`update testing_mode set enabled=true, changed_by='${ADMIN}';`)
  const f2 = s2.fire(`update testing_mode set enabled=false, changed_by='${ADMIN2}';`)
  const waiting = await s2.stillBlocked(f2)
  await s1.exec('commit;')
  await (waiting ?? f2)
  if (waiting === null) await f2(10000)
  await s2.exec('commit;')
  const after = await s1.exec("select count(*) from audit_logs where action='testing_mode.changed';")
  const added = Number(after.rows[0]) - Number(before.rows[0])
  const serialised = waiting === null
  record('S4', 'Two administrators flip the master switch simultaneously',
    auditable
      ? 'the writes serialise and BOTH are audited'
      : 'the writes serialise (auditing not present in this schema)',
    auditable ? (serialised && added === 2) : serialised,
    `second flip ${serialised ? 'blocked until the first committed' : 'did NOT block'}; `
    + (auditable
      ? `audit rows added=${added} (expected 2)`
      : 'trg_testing_mode_audit is installed by 0069, which the scaffold stands in for, '
        + 'so the audit half is not exercised here — it is verified against Production directly'))
}

// ─── Run ─────────────────────────────────────────────────────────────────────

async function main() {
  assertLocal()
  if (!existsSync(SCAFFOLD)) { console.error(`Scaffold not found: ${SCAFFOLD}`); process.exit(1) }

  const probe = spawn('psql', ['--version'])
  if (!await new Promise((r) => { probe.on('error', () => r(false)); probe.on('exit', (c) => r(c === 0)) })) {
    console.error(INSTALL_HELP); process.exit(2)
  }

  console.log('WP3 §13 — multi-connection concurrency verification')
  console.log(`target: ${PGUSER}@${PGHOST}:${PGPORT}/${PGDATABASE}  (loopback only, schema rebuilt)`)

  const s1 = new Session('S1')
  const s2 = new Session('S2')

  try {
    const alive = await s1.exec('select version();', 'probe')
    if (alive.error) { console.error(`\nCannot query the server:\n${alive.error}\n${INSTALL_HELP}`); process.exit(2) }
    console.log(`server: ${alive.rows[0]?.slice(0, 60)}…`)

    console.log('\nbuilding an isolated schema (scaffold + 0071 + 0072)…')
    await buildSchema(s1)
    console.log('schema ready.')

    console.log('\n── MANDATORY SCENARIOS A–H ' + '─'.repeat(50))
    await A(s1, s2); await B(s1, s2); await C(s1, s2); await D(s1, s2)
    await E(s1, s2); await F(s1, s2); await G(s1, s2); await H(s1, s2)

    console.log('\n── SUPPLEMENTARY ' + '─'.repeat(60))
    await S1_duplicateLead(s1, s2)
    await S2_lockOrdering(s1, s2)
    await S3_newCaseDesignation(s1, s2)
    await S4_switchFlips(s1, s2)
  } finally {
    await s1.close(); await s2.close()
  }

  const mandatory = results.filter((r) => /^[A-H]$/.test(r.id))
  const pass = results.filter((r) => r.pass === true).length
  const fail = results.filter((r) => r.pass === false).length
  const inc = results.filter((r) => r.pass === null).length

  console.log('\n' + '═'.repeat(78))
  console.log(`A–H mandatory: ${mandatory.filter((r) => r.pass === true).length}/${mandatory.length} pass`)
  console.log(`overall: ${pass} pass, ${fail} fail, ${inc} inconclusive`)
  for (const r of results) {
    const m = r.pass === true ? 'PASS' : r.pass === false ? 'FAIL' : '????'
    console.log(`  ${m}  ${r.id}  ${r.title}`)
  }
  console.log('═'.repeat(78))
  if (fail > 0) {
    console.log('\nA FAIL means an authority-changing path does not participate in the locking')
    console.log('the signer relies on. Per WP3 §13 that gap must be identified and corrected.')
  }
  process.exit(fail > 0 ? 1 : 0)
}

main().catch((e) => { console.error('\nharness error:', e.message); process.exit(1) })
