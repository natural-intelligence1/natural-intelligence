// ─── The testing-mode switch and the authority classifier ────────────────────
//
// These tests exist because of one specific defect found in review: an earlier
// getTestingMode() reported a FAILED DATABASE READ as "off".
//
// Why that was dangerous is worth keeping written down. The database grants
// override authority; this code only describes it. If the switch is genuinely
// ON and the read fails, the database carries on granting overrides while a
// two-state reading concludes "off", hides the banner, and presents every
// verdict as settled professional eligibility. The interface would have been
// at its most reassuring precisely when it knew least.
//
// So the first group below pins the three states, and the second proves the
// property that makes the rest of the Cockpit trustworthy:
//
//   NO COMBINATION OF INPUTS MAKES THE CLASSIFIER ASSERT CURRENT AUTHORITY
//   THAT THE DATABASE DID NOT ALREADY GRANT.
//
// That is checked by enumeration over every input combination, not by a
// handful of examples, because "cannot" is a claim about all of them.

import { describe, it, expect } from 'vitest'
import {
  getTestingMode, authorityActionsBlocked, getOverrideScope,
  classifyAuthority, AUTHORITY_IS_CURRENT, AUTHORITY_LABEL,
  type EffectiveVerdict, type OverrideScope, type AuthorityState,
} from './adminCockpit'

// ─── A switch-row stub ───────────────────────────────────────────────────────
// Only the two call shapes getTestingMode() actually uses.

type Row = Record<string, unknown> | null
type Err = { message: string } | null

function stubClient(opts: { row?: Row; error?: Err; profileName?: string | null }) {
  const { row = null, error = null, profileName = null } = opts
  return {
    from() {
      return {
        select() {
          return {
            // testing_mode: .select().limit(1).maybeSingle()
            limit() {
              return { maybeSingle: async () => ({ data: row, error }) }
            },
            // profiles: .select().eq('id', x).maybeSingle()
            eq() {
              return {
                maybeSingle: async () => ({
                  data: profileName === null ? null : { full_name: profileName },
                  error: null,
                }),
              }
            },
          }
        },
      }
    },
  } as never
}

describe('getTestingMode — a failed read is UNKNOWN, never OFF', () => {
  it('reports UNKNOWN when the read errors', async () => {
    const s = await getTestingMode(stubClient({ error: { message: 'connection reset' } }))
    expect(s.status).toBe('unknown')
    expect(s.enabled).toBe(false)
    expect(s.readError).toContain('connection reset')
  })

  it('reports UNKNOWN when the singleton row is missing', async () => {
    const s = await getTestingMode(stubClient({ row: null }))
    expect(s.status).toBe('unknown')
  })

  it('reports UNKNOWN when enabled is not a boolean', async () => {
    for (const bad of [null, undefined, 'true', 1, {}]) {
      const s = await getTestingMode(stubClient({ row: { enabled: bad } }))
      expect(s.status, JSON.stringify(bad)).toBe('unknown')
    }
  })

  it('does NOT fabricate a new-case default when the state is unknown', async () => {
    // The dangerous version returned newCasesDefaultTest: true here, which is
    // a value nobody read from anywhere.
    const s = await getTestingMode(stubClient({ error: { message: 'boom' } }))
    expect(s.newCasesDefaultTest).toBeNull()
  })

  it('reports ON for a true switch, with provenance', async () => {
    const s = await getTestingMode(stubClient({
      row: {
        enabled: true, new_cases_default_test: true,
        changed_by: 'abc', changed_at: '2026-11-27T09:00:00Z',
      },
      profileName: 'K Rahman',
    }))
    expect(s.status).toBe('on')
    expect(s.enabled).toBe(true)
    expect(s.changedByName).toBe('K Rahman')
    expect(s.readError).toBeNull()
  })

  it('reports OFF for a false switch', async () => {
    const s = await getTestingMode(stubClient({
      row: { enabled: false, new_cases_default_test: true, changed_by: null, changed_at: null },
    }))
    expect(s.status).toBe('off')
    expect(s.enabled).toBe(false)
    expect(s.readError).toBeNull()
  })

  it('never sets enabled=true unless the status is exactly on', async () => {
    const cases = [
      stubClient({ error: { message: 'x' } }),
      stubClient({ row: null }),
      stubClient({ row: { enabled: 'yes' } }),
      stubClient({ row: { enabled: false } }),
      stubClient({ row: { enabled: true } }),
    ]
    for (const c of cases) {
      const s = await getTestingMode(c)
      if (s.enabled) expect(s.status).toBe('on')
    }
  })

  it('withholds authority-sensitive actions ONLY when unknown', async () => {
    const unknown = await getTestingMode(stubClient({ error: { message: 'x' } }))
    const off = await getTestingMode(stubClient({ row: { enabled: false } }))
    const on = await getTestingMode(stubClient({ row: { enabled: true } }))
    expect(authorityActionsBlocked(unknown)).toBe(true)
    expect(authorityActionsBlocked(off)).toBe(false)
    expect(authorityActionsBlocked(on)).toBe(false)
  })
})

describe('getOverrideScope — an unreadable scope is unavailable, not empty', () => {
  const rpcStub = (result: { data: unknown; error: Err }) =>
    ({ rpc: async () => result } as never)

  it('marks the scope unavailable when the RPC errors', async () => {
    const s = await getOverrideScope(rpcStub({ data: null, error: { message: 'denied' } }))
    expect(s.available).toBe(false)
    expect(s.blockers).toEqual([])
  })

  it('marks the scope unavailable when the RPC returns a non-array', async () => {
    const s = await getOverrideScope(rpcStub({ data: { nope: 1 }, error: null }))
    expect(s.available).toBe(false)
  })

  it('passes the database list through verbatim', async () => {
    const list = ['registration_absent', 'indemnity_absent']
    const s = await getOverrideScope(rpcStub({ data: list, error: null }))
    expect(s.available).toBe(true)
    expect(s.blockers).toEqual(list)
  })
})

// ─── The classifier ──────────────────────────────────────────────────────────

const verdict = (v: Partial<EffectiveVerdict> = {}): EffectiveVerdict => ({
  actualEligible: false, actualBlockers: [],
  effectiveEligible: false, overrideUsed: false, overrideActive: false,
  available: true,
  ...v,
})

const scope = (blockers: string[], available = true): OverrideScope => ({ blockers, available })

describe('classifyAuthority — hypotheticals can never become current authority', () => {
  it('asserts current authority ONLY when the database granted it', () => {
    // Exhaustive enumeration across every input shape and scope state.
    const flags = [false, true]
    let current = 0
    let checked = 0

    for (const actualEligible of flags)
      for (const effectiveEligible of flags)
        for (const overrideUsed of flags)
          for (const available of flags)
            for (const isTestIdentity of flags)
              for (const caseIsTest of flags)
                for (const assigned of flags)
                  for (const scopeAvailable of flags)
                    for (const blockers of [[], ['registration_absent'], ['dbs_outstanding']]) {
                      const v = verdict({
                        actualEligible, effectiveEligible, overrideUsed, available,
                        actualBlockers: blockers,
                      })
                      const state = classifyAuthority(
                        v,
                        scope(['registration_absent', 'indemnity_absent'], scopeAvailable),
                        { isTestIdentity, caseIsTest, assigned },
                      )
                      checked++

                      // THE PROPERTY. If the screen is about to say someone
                      // currently holds authority, the database must already
                      // have said so.
                      if (AUTHORITY_IS_CURRENT[state]) {
                        current++
                        expect(
                          v.actualEligible || v.effectiveEligible,
                          state + ' claimed current authority from ungranted inputs',
                        ).toBe(true)
                        // ...and it must have been a readable verdict.
                        expect(v.available).toBe(true)
                      }
                    }

    expect(checked).toBeGreaterThan(300)
    expect(current).toBeGreaterThan(0)   // the property is not vacuous
  })

  it('never reports current authority from an unavailable verdict', () => {
    const state = classifyAuthority(
      verdict({ available: false, actualEligible: true, effectiveEligible: true }),
      scope(['registration_absent']),
      { isTestIdentity: true, caseIsTest: true, assigned: true },
    )
    expect(state).toBe('UNKNOWN')
    expect(AUTHORITY_IS_CURRENT[state]).toBe(false)
  })

  it('treats WOULD_BE_ELIGIBLE as a hypothetical, not authority', () => {
    const state = classifyAuthority(
      verdict({ actualBlockers: ['registration_absent'] }),
      scope(['registration_absent']),
      { isTestIdentity: true, caseIsTest: true, assigned: false },
    )
    expect(state).toBe('WOULD_BE_ELIGIBLE')
    expect(AUTHORITY_IS_CURRENT[state]).toBe(false)
    expect(AUTHORITY_LABEL[state]).toContain('if enabled and assigned')
  })

  it('takes the override scope from the database, not from TypeScript', () => {
    // Identical verdict, two different database scope lists. The answer must
    // follow the database. If the scope were restated in TypeScript, one of
    // these two assertions would fail.
    const v = verdict({ actualBlockers: ['some_future_blocker'] })
    const opts = { isTestIdentity: true, caseIsTest: true, assigned: false }

    expect(classifyAuthority(v, scope(['some_future_blocker']), opts))
      .toBe('WOULD_BE_ELIGIBLE')
    expect(classifyAuthority(v, scope(['something_else']), opts))
      .toBe('NEVER_PERMITTED')
  })

  it('refuses to classify when the scope is unavailable, rather than guessing', () => {
    const v = verdict({ actualBlockers: ['registration_absent'] })
    // The strict guess would be NEVER_PERMITTED, the lenient one
    // WOULD_BE_ELIGIBLE. Both would be inventions.
    const state = classifyAuthority(v, scope([], false), {
      isTestIdentity: true, caseIsTest: true, assigned: false,
    })
    expect(state).toBe('UNKNOWN')
  })

  it('still reports a granted override when the scope read failed', () => {
    // An override the database has already granted is a fact. It must not
    // decay into UNKNOWN because a second, unrelated read broke.
    const state = classifyAuthority(
      verdict({
        effectiveEligible: true, overrideUsed: true,
        actualBlockers: ['registration_absent'],
      }),
      scope([], false),
      { isTestIdentity: true, caseIsTest: true, assigned: true },
    )
    expect(state).toBe('OVERRIDE_ACTIVE')
  })

  it('reports genuine eligibility without consulting the scope at all', () => {
    const state = classifyAuthority(
      verdict({ actualEligible: true }),
      scope([], false),
      { isTestIdentity: false, caseIsTest: false, assigned: false },
    )
    expect(state).toBe('ELIGIBLE')
  })

  it('keeps an adverse finding out of reach of the override', () => {
    // dbs_outstanding is an ADVERSE FINDING, not absent evidence. 0071 leaves
    // it out of overridable_eligibility_blockers(), so it must land here as
    // never permitted even with both designations and the switch on.
    const state = classifyAuthority(
      verdict({ actualBlockers: ['dbs_outstanding'] }),
      scope(['registration_absent', 'indemnity_absent']),
      { isTestIdentity: true, caseIsTest: true, assigned: true },
    )
    expect(state).toBe('NEVER_PERMITTED')
  })

  it('gives every state a label, and only the two real ones count as current', () => {
    const all: AuthorityState[] = [
      'ELIGIBLE', 'OVERRIDE_ACTIVE', 'WOULD_BE_ELIGIBLE',
      'NOT_ELIGIBLE', 'NEVER_PERMITTED', 'UNKNOWN',
    ]
    for (const s of all) expect(AUTHORITY_LABEL[s]).toBeTruthy()
    expect(all.filter((s) => AUTHORITY_IS_CURRENT[s]))
      .toEqual(['ELIGIBLE', 'OVERRIDE_ACTIVE'])
  })
})
