// The behaviour that matters: the gate declines to arm while arming it would
// lock the only administrator out, and an unreadable assurance level is never
// read as a pass.

import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  assuranceVerdict, readAssuranceFacts, isAdminMfaEnforced,
  FACTORS_REQUIRED_FOR_RECOVERY, ADMIN_ASSURANCE_NOTE,
  genuineDataPermitted, assertGenuineDataPermitted,
  type AssuranceFacts,
} from './adminAssurance'

const facts = (over: Partial<AssuranceFacts> = {}): AssuranceFacts => ({
  currentLevel: 'aal1', nextLevel: 'aal1', verifiedFactors: 0, unreadable: false, ...over,
})

describe('the flag', () => {
  it('is off unless the value is exactly "true"', () => {
    const prev = process.env.ADMIN_MFA_ENFORCED
    for (const v of [undefined, '', 'false', 'TRUE', '1', 'yes']) {
      if (v === undefined) delete process.env.ADMIN_MFA_ENFORCED
      else process.env.ADMIN_MFA_ENFORCED = v
      expect(isAdminMfaEnforced()).toBe(false)
    }
    process.env.ADMIN_MFA_ENFORCED = 'true'
    expect(isAdminMfaEnforced()).toBe(true)
    if (prev === undefined) delete process.env.ADMIN_MFA_ENFORCED
    else process.env.ADMIN_MFA_ENFORCED = prev
  })
})

describe('not enforced', () => {
  it('allows the request and says genuine records must wait', () => {
    const v = assuranceVerdict(facts(), false)
    expect(v.kind).toBe('not_enforced')
    expect(v.allow).toBe(true)
    expect(v.message).toContain('Genuine health records must not be introduced')
  })

  it('reports how many factors are missing, so it is actionable', () => {
    expect(assuranceVerdict(facts({ verifiedFactors: 1 }), false).message).toContain('1 of 2')
  })

  it('drops the warning once the account is ready', () => {
    const v = assuranceVerdict(facts({ verifiedFactors: 2 }), false)
    expect(v.message).toContain('ready for it')
    expect(v.message).not.toContain('must not be introduced')
  })
})

describe('enforced, but recovery not established — the gate declines to arm', () => {
  it('does NOT lock out an account with no factors', () => {
    const v = assuranceVerdict(facts({ verifiedFactors: 0 }), true)
    expect(v.kind).toBe('recovery_not_established')
    expect(v.allow).toBe(true)
  })

  it('does NOT lock out an account with one factor — one device is not recovery', () => {
    const v = assuranceVerdict(facts({ verifiedFactors: 1 }), true)
    expect(v.kind).toBe('recovery_not_established')
    expect(v.allow).toBe(true)
  })

  it('explains why, naming the service role as the thing being avoided', () => {
    const v = assuranceVerdict(facts({ verifiedFactors: 1 }), true)
    expect(v.message).toContain('lock the only administrator out')
    expect(v.message).toContain('service role')
  })

  it('tells the administrator exactly what to do next', () => {
    expect(assuranceVerdict(facts({ verifiedFactors: 1 }), true).message)
      .toContain('Enrol a second factor on a second device')
  })

  it('requires TWO factors, not one', () => {
    expect(FACTORS_REQUIRED_FOR_RECOVERY).toBe(2)
  })
})

describe('enforced with recovery established', () => {
  it('refuses an aal1 session', () => {
    const v = assuranceVerdict(facts({ verifiedFactors: 2, currentLevel: 'aal1' }), true)
    expect(v.kind).toBe('step_up_required')
    expect(v.allow).toBe(false)
  })

  it('passes an aal2 session', () => {
    const v = assuranceVerdict(facts({ verifiedFactors: 2, currentLevel: 'aal2' }), true)
    expect(v.kind).toBe('satisfied')
    expect(v.allow).toBe(true)
  })

  it('refuses a null assurance level — absent is not aal2', () => {
    const v = assuranceVerdict(facts({ verifiedFactors: 3, currentLevel: null }), true)
    expect(v.kind).toBe('step_up_required')
    expect(v.allow).toBe(false)
  })

  it('refuses an unrecognised level rather than guessing', () => {
    expect(assuranceVerdict(facts({ verifiedFactors: 2, currentLevel: 'aal3' }), true).allow).toBe(false)
  })
})

describe('an unreadable assurance level is not a pass', () => {
  it('is reported as unestablished, never as verified', () => {
    const v = assuranceVerdict(facts({ verifiedFactors: 2, currentLevel: 'aal2', unreadable: true }), true)
    expect(v.kind).not.toBe('satisfied')
    expect(v.message).toContain('COULD NOT BE ESTABLISHED')
  })

  it('says plainly not to treat the session as protected', () => {
    const v = assuranceVerdict(facts({ unreadable: true }), true)
    expect(v.message).toContain('Do not treat this session as second-factor protected')
    expect(v.message).toContain('a fault, not a pass')
  })

  it('still allows the request — a provider blip must not lock the admin out', () => {
    expect(assuranceVerdict(facts({ unreadable: true }), true).allow).toBe(true)
  })
})

describe('reading the facts from the provider', () => {
  const ok = (currentLevel: string, factors: { status: string }[]) => ({
    mfa: {
      getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({
        data: { currentLevel, nextLevel: currentLevel }, error: null,
      }),
      listFactors: vi.fn().mockResolvedValue({ data: { all: factors }, error: null }),
    },
  })

  it('counts only VERIFIED factors', async () => {
    const f = await readAssuranceFacts(ok('aal1', [
      { status: 'verified' }, { status: 'unverified' }, { status: 'verified' },
    ]))
    expect(f.verifiedFactors).toBe(2)
    expect(f.unreadable).toBe(false)
  })

  it('reports an errored level read as unreadable, not as zero', async () => {
    const f = await readAssuranceFacts({
      mfa: {
        getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({ data: null, error: new Error('x') }),
        listFactors: vi.fn().mockResolvedValue({ data: { all: [{ status: 'verified' }] }, error: null }),
      },
    })
    expect(f.unreadable).toBe(true)
    expect(f.currentLevel).toBeNull()
  })

  it('reports an errored factor read as unreadable', async () => {
    const f = await readAssuranceFacts({
      mfa: {
        getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({
          data: { currentLevel: 'aal2', nextLevel: 'aal2' }, error: null,
        }),
        listFactors: vi.fn().mockResolvedValue({ data: null, error: new Error('x') }),
      },
    })
    expect(f.unreadable).toBe(true)
  })

  it('survives a thrown call rather than crashing the layout', async () => {
    const f = await readAssuranceFacts({
      mfa: {
        getAuthenticatorAssuranceLevel: vi.fn().mockRejectedValue(new Error('network')),
        listFactors: vi.fn().mockRejectedValue(new Error('network')),
      },
    })
    expect(f.unreadable).toBe(true)
    expect(f.verifiedFactors).toBe(0)
  })

  it('treats a missing factor list as none, not as a failure', async () => {
    const f = await readAssuranceFacts({
      mfa: {
        getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({
          data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null,
        }),
        listFactors: vi.fn().mockResolvedValue({ data: {}, error: null }),
      },
    })
    expect(f.verifiedFactors).toBe(0)
    expect(f.unreadable).toBe(false)
  })
})

describe('nothing here unenrols a factor', () => {
  it('the module contains no unenrol call', () => {
    const src = readFileSync(new URL('./adminAssurance.ts', import.meta.url), 'utf8')
    expect(src).not.toMatch(/\.unenroll\(|\bunenroll\b\s*\(/)
    expect(src).not.toMatch(/deleteFactor|removeFactor/)
  })

  it('and says so, pointing at the provider dashboard instead', () => {
    expect(ADMIN_ASSURANCE_NOTE.unenrolment).toContain('outside the application')
  })
})

// ─── The fail-closed half ───────────────────────────────────────────────────
// The brief's correction: "Do not introduce a permanent fail-open condition
// where genuine-data operations remain accessible merely because recovery is
// not configured." These tests enumerate every state and assert that exactly
// ONE of them permits genuine data.

describe('genuine health records fail CLOSED', () => {
  const states: { label: string; facts: AssuranceFacts; enforced: boolean }[] = [
    { label: 'flag off, no factors', facts: facts(), enforced: false },
    { label: 'flag off, two factors, aal2', facts: facts({ verifiedFactors: 2, currentLevel: 'aal2' }), enforced: false },
    { label: 'flag on, no factors', facts: facts({ verifiedFactors: 0 }), enforced: true },
    { label: 'flag on, one factor', facts: facts({ verifiedFactors: 1 }), enforced: true },
    { label: 'flag on, two factors, aal1', facts: facts({ verifiedFactors: 2, currentLevel: 'aal1' }), enforced: true },
    { label: 'flag on, two factors, null level', facts: facts({ verifiedFactors: 2, currentLevel: null }), enforced: true },
    { label: 'unreadable, otherwise perfect', facts: facts({ verifiedFactors: 2, currentLevel: 'aal2', unreadable: true }), enforced: true },
  ]

  for (const s of states) {
    it(`refuses: ${s.label}`, () => {
      expect(genuineDataPermitted(s.facts, s.enforced).permitted).toBe(false)
    })
  }

  it('permits exactly one state: enforced, recovery established, aal2', () => {
    expect(genuineDataPermitted(facts({ verifiedFactors: 2, currentLevel: 'aal2' }), true))
      .toEqual({ permitted: true })
  })

  it('counts the permitting states and finds exactly one', () => {
    const all = [...states, {
      label: 'satisfied', facts: facts({ verifiedFactors: 2, currentLevel: 'aal2' }), enforced: true,
    }]
    expect(all.filter((s) => genuineDataPermitted(s.facts, s.enforced).permitted)).toHaveLength(1)
  })

  it('names the refusal so it can be acted on, not just reported', () => {
    const v = genuineDataPermitted(facts({ verifiedFactors: 1 }), true)
    expect(v.permitted === false && v.refusal).toBe('recovery_not_established')
    expect(v.permitted === false && v.message).toContain('Ordinary administrative work continues')
    expect(v.permitted === false && v.message).toContain('must not become a way of reaching real records')
  })

  it('checks unreadable BEFORE anything else — it cannot be masked by the flag being off', () => {
    const v = genuineDataPermitted(facts({ unreadable: true }), false)
    expect(v.permitted === false && v.refusal).toBe('assurance_unreadable')
  })

  it('has exactly one permitted:true in its source', () => {
    const src = readFileSync(new URL('./adminAssurance.ts', import.meta.url), 'utf8')
    // The type union declares { permitted: true } too; only a RETURN of it
    // actually lets anything through.
    expect((src.match(/return \{ permitted: true \}/g) ?? []).length).toBe(1)
  })
})

describe('assertGenuineDataPermitted throws, so it cannot be ignored', () => {
  const auth = (currentLevel: string | null, factors: number) => ({
    mfa: {
      getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({
        data: { currentLevel, nextLevel: currentLevel }, error: null,
      }),
      listFactors: vi.fn().mockResolvedValue({
        data: { all: Array.from({ length: factors }, () => ({ status: 'verified' })) }, error: null,
      }),
    },
  })

  it('throws when recovery is not established', async () => {
    await expect(assertGenuineDataPermitted(auth('aal2', 1), true))
      .rejects.toThrow(/recovery_not_established/)
  })

  it('throws when the flag is off, however good the session', async () => {
    await expect(assertGenuineDataPermitted(auth('aal2', 3), false))
      .rejects.toThrow(/mfa_not_enforced/)
  })

  it('throws when the provider cannot be read', async () => {
    await expect(assertGenuineDataPermitted({
      mfa: {
        getAuthenticatorAssuranceLevel: vi.fn().mockRejectedValue(new Error('down')),
        listFactors: vi.fn().mockRejectedValue(new Error('down')),
      },
    }, true)).rejects.toThrow(/assurance_unreadable/)
  })

  it('resolves only in the satisfied state', async () => {
    await expect(assertGenuineDataPermitted(auth('aal2', 2), true)).resolves.toBeUndefined()
  })

  it('says what was refused in the thrown message, not just that it was', async () => {
    await expect(assertGenuineDataPermitted(auth('aal1', 2), true))
      .rejects.toThrow(/has not presented a second factor/)
  })
})
