// The point of this module is that three different things stop looking alike.
// Each test asserts which of the three it was, because getting the OUTCOME
// right is the whole behaviour — the row itself was never the hard part.

import { describe, it, expect, vi } from 'vitest'
import { fetchReviewPack, PACK_OUTCOMES } from './fetchPack'

type Res = { data: unknown; error: unknown }

/**
 * A client that answers each table once. `packs` is the pack query, `work` the
 * work-item probe, `roles` the team-role probe.
 */
function client(answers: { packs: Res; work?: Res; roles?: Res }) {
  const calls: string[] = []
  const builder = (res: Res) => {
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'in', 'is', 'order', 'limit']) b[m] = () => b
    b.maybeSingle = () => Promise.resolve(res)
    // A non-maybeSingle query resolves when awaited.
    ;(b as { then?: unknown }).then = (ok: (r: Res) => unknown) => ok(res)
    return b
  }
  return {
    calls,
    from(table: string) {
      calls.push(table)
      if (table === 'practitioner_review_packs') return builder(answers.packs)
      if (table === 'case_practitioner_work') return builder(answers.work ?? { data: [], error: null })
      return builder(answers.roles ?? { data: [], error: null })
    },
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const run = (c: unknown, at?: string | null) => fetchReviewPack(c as any, 'case-1', at)

describe('the four outcomes are distinct', () => {
  it('names exactly four', () => {
    expect(PACK_OUTCOMES).toEqual(['pack', 'empty_record', 'not_authorised', 'read_failed'])
  })

  it('returns the pack when there is one', async () => {
    const row = { id: 'p1', case_id: 'case-1', pseudonym: 'NI-AAAAAA', pack: {}, pack_version: 2, generated_at: 'x' }
    const r = await run(client({ packs: { data: row, error: null } }))
    expect(r.outcome).toBe('pack')
    if (r.outcome === 'pack') expect(r.row.pack_version).toBe(2)
  })

  it('calls an authorised reader with no pack an EMPTY RECORD', async () => {
    const r = await run(client({
      packs: { data: null, error: null },
      work: { data: [{ id: 'w1' }], error: null },
    }))
    expect(r.outcome).toBe('empty_record')
    if (r.outcome === 'empty_record') expect(r.message).toContain('An administrator generates one')
  })

  it('calls an unauthorised reader NOT AUTHORISED, not an empty record', async () => {
    const r = await run(client({
      packs: { data: null, error: null },
      work: { data: [], error: null },
      roles: { data: [], error: null },
    }))
    expect(r.outcome).toBe('not_authorised')
    if (r.outcome === 'not_authorised') {
      expect(r.message).toContain('Nothing here says anything about the client')
    }
  })

  it('calls a failed read a READ FAILURE, and says it is not an empty record', async () => {
    const r = await run(client({
      packs: { data: null, error: { code: '42P01', message: 'relation does not exist' } },
    }))
    expect(r.outcome).toBe('read_failed')
    if (r.outcome === 'read_failed') {
      expect(r.message).toContain('NOT a statement that the record is empty')
      expect(r.detail).toContain('42P01')
    }
  })

  it('does not treat PGRST116 (no rows) as a failure', async () => {
    const r = await run(client({
      packs: { data: null, error: { code: 'PGRST116', message: 'no rows' } },
      work: { data: [{ id: 'w1' }], error: null },
    }))
    expect(r.outcome).toBe('empty_record')
  })

  it('refuses to guess when the authorisation probe itself fails', async () => {
    const r = await run(client({
      packs: { data: null, error: null },
      work: { data: null, error: { message: 'boom' } },
      roles: { data: null, error: { message: 'boom' } },
    }))
    expect(r.outcome).toBe('read_failed')
    if (r.outcome === 'read_failed') expect(r.message).toContain('cannot be relied on')
  })

  it('accepts a team role as authorisation when there is no work item', async () => {
    const r = await run(client({
      packs: { data: null, error: null },
      work: { data: [], error: null },
      roles: { data: [{ id: 'r1' }], error: null },
    }))
    expect(r.outcome).toBe('empty_record')
  })
})

describe('staleness is reported, never assumed', () => {
  const row = (sourceAt: string | null) => ({
    id: 'p1', case_id: 'case-1', pseudonym: 'NI-AAAAAA', pack: {},
    pack_version: 1, generated_at: 'x', source_latest_at: sourceAt,
  })

  it('reports stale when the record has moved past the pack', async () => {
    const r = await run(client({ packs: { data: row('2026-12-01T00:00:00Z'), error: null } }), '2026-12-10T00:00:00Z')
    expect(r.outcome === 'pack' && r.stale).toBe(true)
  })

  it('does not report stale when the record has not moved', async () => {
    const r = await run(client({ packs: { data: row('2026-12-10T00:00:00Z'), error: null } }), '2026-12-10T00:00:00Z')
    expect(r.outcome === 'pack' && r.stale).toBe(false)
  })

  it('does not claim current when nobody asked — no latestSourceAt means not stale, not fresh', async () => {
    const r = await run(client({ packs: { data: row('2026-12-01T00:00:00Z'), error: null } }))
    expect(r.outcome === 'pack' && r.stale).toBe(false)
  })

  it('does not report stale when the pack predates 0077 and has no marker', async () => {
    const r = await run(client({ packs: { data: row(null), error: null } }), '2026-12-10T00:00:00Z')
    expect(r.outcome === 'pack' && r.stale).toBe(false)
  })
})

describe('only safe columns are ever selected', () => {
  it('never asks for an audit or source column', async () => {
    const selects: string[] = []
    const b: Record<string, unknown> = {}
    for (const m of ['eq', 'in', 'is', 'order', 'limit']) b[m] = () => b
    b.select = (cols: string) => { selects.push(cols); return b }
    b.maybeSingle = () => Promise.resolve({ data: null, error: null })
    ;(b as { then?: unknown }).then = (ok: (r: Res) => unknown) => ok({ data: [], error: null })
    await run({ from: () => b })
    const asked = selects.join(' ')
    expect(asked).not.toContain('generated_by')
    expect(asked).not.toContain('source_intake_id')
    expect(asked).not.toContain('suppressed_fields')
    expect(asked).toContain('pseudonym')
  })
})

describe('the probe grants nothing', () => {
  it('asks the work and role tables only about rows RLS already returns', async () => {
    const c = client({ packs: { data: null, error: null }, work: { data: [], error: null }, roles: { data: [], error: null } })
    await run(c)
    // No practitioner_id filter is passed: RLS already restricts these to the
    // caller's own rows, and passing an id would invite a caller to ask about
    // somebody else's.
    expect(c.calls).toEqual(['practitioner_review_packs', 'case_practitioner_work', 'case_team_roles'])
  })
})

describe('generateProfessionalPack refuses before it reads', () => {
  it('refuses a non-clinical pack while 0077 is unapplied', async () => {
    const { generateProfessionalPack } = await import('./generateProfessionalPack')
    const reads: string[] = []
    const admin = {
      from(table: string) {
        reads.push(table)
        const b: Record<string, unknown> = {}
        for (const m of ['select', 'eq', 'in', 'order', 'limit']) b[m] = () => b
        b.maybeSingle = () => Promise.resolve({ data: null, error: null })
        ;(b as { then?: unknown }).then = (ok: (r: Res) => unknown) =>
          ok({ data: null, error: { code: '42703', message: 'column audience_scope does not exist' } })
        return b
      },
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = await generateProfessionalPack(admin as any, 'case-1', 'non_clinical')
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.blocked).toBe('schema')
      expect(r.reason).toContain('0051 policy')
    }
    // And it read nothing but the scope probe — no health data at all.
    expect(reads).toEqual(['practitioner_review_packs'])
  })

  it('exits on a missing case without reading any health data', async () => {
    const { generateProfessionalPack } = await import('./generateProfessionalPack')
    const reads: string[] = []
    const admin = {
      from(table: string) {
        reads.push(table)
        const b: Record<string, unknown> = {}
        for (const m of ['select', 'eq', 'in', 'order', 'limit']) b[m] = () => b
        b.maybeSingle = () => Promise.resolve({ data: null, error: null })
        ;(b as { then?: unknown }).then = (ok: (r: Res) => unknown) => ok({ data: [], error: null })
        return b
      },
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = await generateProfessionalPack(admin as any, 'case-1', 'clinical')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.blocked).toBe('record')
    expect(reads).not.toContain('intake_answers')
    expect(reads).not.toContain('biomarker_results')
  })

  it('stops at consent, before the first health read', async () => {
    vi.resetModules()
    vi.doMock('./reviewPackAccess', () => ({
      assertSynopsisSharingPermitted: vi.fn(async () => { throw new Error('Blocked: no active consent.') }),
    }))
    const { generateProfessionalPack } = await import('./generateProfessionalPack')
    const reads: string[] = []
    const admin = {
      from(table: string) {
        reads.push(table)
        const b: Record<string, unknown> = {}
        for (const m of ['select', 'eq', 'in', 'order', 'limit']) b[m] = () => b
        b.maybeSingle = () => Promise.resolve({ data: { client_id: 'm1' }, error: null })
        ;(b as { then?: unknown }).then = (ok: (r: Res) => unknown) => ok({ data: [], error: null })
        return b
      },
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = await generateProfessionalPack(admin as any, 'case-1', 'clinical')
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.blocked).toBe('consent')
      expect(r.reason).toContain('no active consent')
    }
    expect(reads).not.toContain('intake_answers')
    expect(reads).not.toContain('biomarker_results')
    expect(reads).not.toContain('case_taking_sessions')
    vi.doUnmock('./reviewPackAccess')
    vi.resetModules()
  })
})
