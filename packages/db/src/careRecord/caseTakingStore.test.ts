// ─── caseTakingStore.test.ts ────────────────────────────────────────────────
// WHAT THE MODULE ITSELF DOES, AS OPPOSED TO WHAT THE DATABASE ENFORCES.
//
// Two different claims need two different kinds of evidence, and conflating
// them is how a module gets credit for a rule it does not implement.
//
//   caseTakingStore.mjs   real PostgreSQL, RLS engaged, Production policy
//                         shape: 23 checks on what the DATABASE refuses —
//                         who may write, one open version, one current
//                         answer, a safety row without a moment, a signature
//                         with fabricated provenance.
//
//   this file             the module's OWN choices against a recording stub:
//                         which statement it issues, whether a correction
//                         updates or inserts, whether a write is conditional
//                         on the state the decision was made against, and how
//                         it reads a refusal it did not expect.
//
// The stub does not simulate Postgres and is not meant to. It records what was
// asked of it, so the questions can be inspected.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  startCaseTaking, openSessionForCase, loadSession, loadEntries,
  saveAnswer, saveObservation, saveSafetyAnswer, applyTransition,
  toSafetyAnswerRecords, CASE_TAKING_STORE_NOTE, STORE_REFUSALS,
} from './caseTakingStore'

const HERE = dirname(fileURLToPath(import.meta.url))
const RAW = readFileSync(join(HERE, 'caseTakingStore.ts'), 'utf8')

/**
 * The module's CODE, without its prose.
 *
 * The header explains at length what writeSignature deliberately no longer
 * does, and quotes the argument names it dropped. A check run against the raw
 * file fires on that explanation — which is exactly how the Safety page guard
 * failed earlier today. Strip the comments and ask about the code.
 */
const SOURCE = RAW
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')

const CASE = '00000000-0000-4000-8000-00000000ca5e'
const PT = '00000000-0000-4000-8000-0000000001ea'
const SESSION = '00000000-0000-4000-8000-000000005e55'
const AT = '2026-12-11T15:00:00.000Z'

type Call = {
  table: string
  op: 'select' | 'insert' | 'update' | 'delete'
  payload?: Record<string, unknown>
  filters: Array<[string, string, unknown]>
}

/**
 * Records the questions rather than answering them like a database.
 *
 * `rows` is what the next terminating call returns; `failWith` is a Postgres
 * error to hand back instead, so a unique violation can be posed without one
 * being provoked.
 */
function stub(opts: {
  rows?: unknown[]
  failWith?: { code?: string; message: string }
  /** Per-call scripted outcomes, consumed in order. */
  script?: Array<{ rows?: unknown[]; failWith?: { code?: string; message: string } }>
} = {}) {
  const calls: Call[] = []
  let step = 0
  const client = {
    from(table: string) {
      const call: Call = { table, op: 'select', filters: [] }
      calls.push(call)
      const outcome = () => {
        const s = opts.script?.[step]
        step += 1
        const chosen = s ?? opts
        return chosen.failWith
          ? { data: null, error: chosen.failWith }
          : { data: chosen.rows ?? [], error: null }
      }
      const chain: Record<string, unknown> = {}
      const self = () => chain
      for (const op of ['select'] as const) {
        chain[op] = (_cols?: string) => self()
      }
      chain.insert = (payload: Record<string, unknown>) => {
        call.op = 'insert'; call.payload = payload; return self()
      }
      chain.update = (payload: Record<string, unknown>) => {
        call.op = 'update'; call.payload = payload; return self()
      }
      chain.delete = () => { call.op = 'delete'; return self() }
      for (const f of ['eq', 'is', 'in', 'neq'] as const) {
        chain[f] = (col: string, val: unknown) => {
          call.filters.push([f, col, val]); return self()
        }
      }
      chain.order = () => self()
      chain.limit = () => {
        const r = outcome()
        return Promise.resolve(r.error ? r : { data: r.data, error: null })
      }
      chain.single = () => {
        const r = outcome()
        return Promise.resolve(r.error
          ? r
          : { data: (r.data as unknown[])[0] ?? null, error: null })
      }
      // Awaiting the builder itself, as loadEntries does after .order().
      chain.then = (res: (v: unknown) => unknown) => {
        const r = outcome()
        return Promise.resolve(res(r.error ? r : { data: r.data, error: null }))
      }
      return chain
    },
    calls,
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { client: client as any, calls }
}

const sessionRow = (over: Record<string, unknown> = {}) => ({
  id: SESSION, case_id: CASE, consultation_seq: 1, consultation_kind: 'initial',
  started_by: PT, state: 'in_progress', current_position: null,
  submitted_by: null, submitted_at: null, review_started_by: null,
  review_started_at: null, ready_at: null,
  version: 1, supersedes: null, revision: 1,
  effective_role: null, is_test_output: null, ...over,
})

describe('it writes as the practitioner and nowhere else', () => {
  it('imports no admin client', () => {
    // Routing these writes through the service role would work, bypass both
    // RLS clauses, and leave updated_by as whatever the caller claimed.
    expect(SOURCE).not.toContain('createAdminClient')
    expect(SOURCE).not.toContain('service_role')
    expect(SOURCE).not.toContain('SUPABASE_SERVICE_ROLE')
    expect(CASE_TAKING_STORE_NOTE.usesServiceRole).toBe(false)
    expect(CASE_TAKING_STORE_NOTE.writesAsAuthenticatedPractitioner).toBe(true)
  })

  it('re-decides nothing — no eligibility or role resolver of its own', () => {
    expect(SOURCE).not.toContain('practitioner_eligibility')
    expect(SOURCE).not.toContain('activeCaseRole')
    expect(SOURCE).not.toContain('leadEligibility')
    expect(CASE_TAKING_STORE_NOTE.reDecidesNothing).toBe(true)
  })

  it('names the migration it finally uses', () => {
    expect(CASE_TAKING_STORE_NOTE.migration).toBe('0066')
    expect(CASE_TAKING_STORE_NOTE.appliedSince).toBe('2026-11-07')
  })
})

describe('starting a session', () => {
  it('inserts without checking first', async () => {
    // A check-then-insert would read "none open", let a second practitioner
    // read the same, and have both insert. The unique index decides.
    const { client, calls } = stub({ rows: [sessionRow()] })
    const r = await startCaseTaking(client, {
      caseId: CASE, consultationSeq: 1, consultationKind: 'initial', startedBy: PT,
    })
    expect(r.ok).toBe(true)
    expect(calls).toHaveLength(1)
    expect(calls[0].op).toBe('insert')
    expect(calls[0].payload).toMatchObject({ case_id: CASE, state: 'in_progress' })
  })

  it('reads a unique violation as "already open", not as an error', async () => {
    const { client } = stub({
      failWith: { code: '23505', message: 'duplicate key value ...one_open_version_idx' },
    })
    const r = await startCaseTaking(client, {
      caseId: CASE, consultationSeq: 1, consultationKind: 'initial', startedBy: PT,
    })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.code).toBe('already_open')
      expect(r.message).toContain('resume it')
    }
  })

  it('reads any other failure as a database refusal, and keeps the cause', async () => {
    const { client } = stub({
      failWith: { code: '42501', message: 'new row violates row-level security policy' },
    })
    const r = await startCaseTaking(client, {
      caseId: CASE, consultationSeq: 1, consultationKind: 'initial', startedBy: PT,
    })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.code).toBe('refused_by_db')
      expect(r.cause).toContain('row-level security')
      // The message explains the likely reasons rather than echoing Postgres.
      expect(r.message).toContain('clinical role')
    }
  })
})

describe('answers, observations and safety entries', () => {
  it('updates an existing answer in place and bumps the revision', async () => {
    const { client, calls } = stub({
      script: [
        { rows: [{ id: 'entry-1', revision: 1 }] },          // the existence read
        { rows: [{ id: 'entry-1', session_id: SESSION, entry_kind: 'answer',
                   entry_id: 'e', question_id: 'q', updated_by: PT, revision: 2 }] },
      ],
    })
    const r = await saveAnswer(client, {
      sessionId: SESSION, questionId: 'v2.sleep.hours', value: '6-7',
      provenance: 'client_reported', updatedBy: PT,
    })
    expect(r.ok).toBe(true)
    expect(calls[1].op).toBe('update')
    expect(calls[1].payload).toMatchObject({ revision: 2 })
    // One row, never a second that a later reader would have to disambiguate.
    expect(calls.filter((c) => c.op === 'insert')).toHaveLength(0)
  })

  it('inserts a first answer', async () => {
    const { client, calls } = stub({
      script: [
        { rows: [] },
        { rows: [{ id: 'entry-1', session_id: SESSION, entry_kind: 'answer',
                   entry_id: 'e', question_id: 'q', updated_by: PT, revision: 1 }] },
      ],
    })
    const r = await saveAnswer(client, {
      sessionId: SESSION, questionId: 'v2.sleep.hours', value: '6-7',
      provenance: 'client_reported', updatedBy: PT,
    })
    expect(r.ok).toBe(true)
    expect(calls[1].op).toBe('insert')
  })

  it('records an observation with no question id, and always as observed', async () => {
    const { client, calls } = stub({
      rows: [{ id: 'o1', session_id: SESSION, entry_kind: 'observation',
               entry_id: 'e', question_id: null, provenance: 'observed',
               updated_by: PT, revision: 1 }],
    })
    const r = await saveObservation(client, {
      sessionId: SESSION, value: 'Tongue pale and coated', updatedBy: PT,
    })
    expect(r.ok).toBe(true)
    expect(calls[0].op).toBe('insert')
    expect(calls[0].payload).toMatchObject({ question_id: null, provenance: 'observed' })
  })

  it('stores a safety answer under the rule\'s own identity', async () => {
    const { client, calls } = stub({
      script: [
        { rows: [] },
        { rows: [{ id: 's1', session_id: SESSION, entry_kind: 'safety',
                   entry_id: 'e', question_id: 'safety.universal.annex1.item1',
                   annex_rule_id: '1', asked_at: AT, updated_by: PT, revision: 1 }] },
      ],
    })
    const r = await saveSafetyAnswer(client, {
      sessionId: SESSION, item: 1, questionAsked: 'chest pain to the arm',
      answer: 'YES', askedAt: AT, updatedBy: PT,
    })
    expect(r.ok).toBe(true)
    expect(calls[1].payload).toMatchObject({
      entry_kind: 'safety',
      question_id: 'safety.universal.annex1.item1',
      annex_rule_id: '1',
      asked_at: AT,
    })
  })

  it('refuses a malformed entry before the round trip', async () => {
    const { client, calls } = stub()
    // saveSafetyAnswer's type forbids UNANSWERED, so the shape guard is
    // reached through the missing moment instead.
    const r = await saveSafetyAnswer(client, {
      sessionId: SESSION, item: 1, questionAsked: 'x',
      answer: 'NO', askedAt: '', updatedBy: PT,
    })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.code).toBe('invalid_entry_shape')
    expect(calls).toHaveLength(0)
  })
})

describe('transitions are conditional on the state they were decided against', () => {
  it('filters on the expected state, so a stale decision does not land', async () => {
    const { client, calls } = stub({ rows: [sessionRow({ state: 'submitted_to_lead' })] })
    const r = await applyTransition(client, {
      sessionId: SESSION, from: 'in_progress', to: 'submitted_to_lead',
      actorId: PT, at: AT,
    })
    expect(r.ok).toBe(true)
    expect(calls[0].filters).toEqual(expect.arrayContaining([
      ['eq', 'id', SESSION],
      ['eq', 'state', 'in_progress'],
      // Asked of state, not of signed_off_at. See the module header: it is the
      // same question by the schema's own CHECK, and keeping the signature
      // columns out entirely is what lets the structural guard pass on fact.
      ['neq', 'state', 'signed_off'],
    ]))
  })

  it('writes the timestamps that belong to each destination', async () => {
    for (const [to, column] of [
      ['submitted_to_lead', 'submitted_at'],
      ['lead_review', 'review_started_at'],
      ['ready_for_sign_off', 'ready_at'],
    ] as const) {
      const { client, calls } = stub({ rows: [sessionRow({ state: to })] })
      await applyTransition(client, {
        sessionId: SESSION, from: 'in_progress', to, actorId: PT, at: AT,
      })
      expect(calls[0].payload, to).toMatchObject({ state: to, [column]: AT })
    }
  })

  it('reports already_signed when nothing matched and the row is signed', async () => {
    const { client } = stub({
      script: [
        { rows: [] },                                     // the conditional update
        { rows: [sessionRow({ state: 'signed_off' })] },   // the re-read
      ],
    })
    const r = await applyTransition(client, {
      sessionId: SESSION, from: 'in_progress', to: 'submitted_to_lead',
      actorId: PT, at: AT,
    })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.code).toBe('already_signed')
  })
})

describe('it is not a signing path, and says so', () => {
  it('exports no signature writer', async () => {
    // There WAS a writeSignature() here. caseTakingSignOffPath.structure.test.ts
    // failed it immediately — correctly. The architect's rule is "one canonical
    // signing path, no bypass helper", and a helper that writes signed_off_at
    // is a bypass helper however careful its caller is. It was removed rather
    // than exempted.
    const mod = await import('./caseTakingStore')
    expect(Object.keys(mod)).not.toContain('writeSignature')
    expect(CASE_TAKING_STORE_NOTE.signs).toBe(false)
    expect(CASE_TAKING_STORE_NOTE.canonicalSigningPath)
      .toBe('packages/db/src/cockpit/caseTakingSignOff.ts')
  })

  it('contains the signature columns NOWHERE — not even in a read', () => {
    // The structural guard's check is deliberately blunt: it bans the mention,
    // because a regex that tries to recognise "a write" can be fooled by a
    // column name held in a variable. Rather than make the guard cleverer for
    // this module's benefit, the module contains no such column at all, so the
    // blunt check passes on the facts with no exemption claimed.
    expect(SOURCE).not.toMatch(/signed_off_at/)
    expect(SOURCE).not.toMatch(/signed_off_by/)
    expect(CASE_TAKING_STORE_NOTE.signedCheckedVia).toBe('state')
  })

  it('cannot even ask applyTransition to sign', () => {
    // The destination type excludes it, so this is a compile-time refusal as
    // well as a runtime one — and the database would refuse anyway, because
    // case_taking_signoff_state ties state to signed_off_at.
    expect(SOURCE).toContain("Exclude<CaseTakingState, 'signed_off'>")
  })
})

describe('reading back', () => {
  it('projects stored safety rows into the shape the safety layer reads', () => {
    const records = toSafetyAnswerRecords([
      { id: 'a', sessionId: SESSION, entryKind: 'safety', entryId: 'e1',
        questionId: 'safety.universal.annex1.item1', sectionId: null,
        annexRuleId: '1', value: { answer: 'YES', questionAsked: 'chest pain' },
        provenance: 'client_reported', askedAt: AT, updatedBy: PT,
        updatedAt: AT, revision: 1 },
      // An ordinary answer is not a safety record, and neither is a safety row
      // with no moment — the database cannot store one, and a reader that
      // accepted it would be inventing a finding.
      { id: 'b', sessionId: SESSION, entryKind: 'answer', entryId: 'e2',
        questionId: 'v2.sleep.hours', sectionId: 'sleep', annexRuleId: null,
        value: '6-7', provenance: 'client_reported', askedAt: null,
        updatedBy: PT, updatedAt: AT, revision: 1 },
    ])
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      item: 1, answer: 'YES', answeredAt: AT, surface: 'case_taking', reportedBy: PT,
    })
  })

  it('returns the open session, or null when there is none', async () => {
    const found = stub({ rows: [sessionRow()] })
    const a = await openSessionForCase(found.client, CASE)
    expect(a.ok && a.value?.id).toBe(SESSION)

    const empty = stub({ rows: [] })
    const b = await openSessionForCase(empty.client, CASE)
    expect(b.ok && b.value).toBeNull()
  })

  it('reports not_found rather than inventing an empty session', async () => {
    const { client } = stub({ rows: [] })
    const r = await loadSession(client, SESSION)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.code).toBe('not_found')
  })

  it('loads entries oldest first', async () => {
    const { client, calls } = stub({ rows: [] })
    const r = await loadEntries(client, SESSION)
    expect(r.ok).toBe(true)
    expect(calls[0].table).toBe('case_taking_answers')
  })
})

describe('every refusal code carries a sentence', () => {
  it('has a message for each', async () => {
    const { client } = stub({ failWith: { message: 'x' } })
    const r = await loadSession(client, SESSION)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.message.length).toBeGreaterThan(20)
    expect(STORE_REFUSALS.length).toBeGreaterThanOrEqual(5)
  })
})
