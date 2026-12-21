import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  validateRegistration,
  VALID_PURPOSES,
  MAX_FIRST_NAME,
  MAX_EMAIL,
  MAX_SOURCE,
} from './interestValidation'

const ok = (over: Record<string, unknown> = {}) =>
  validateRegistration({ purpose: 'membership', first_name: 'Khalil', email: 'k@example.com', ...over })

describe('what the form may collect', () => {
  it('accepts a minimal registration and normalises it', () => {
    const r = ok()
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.value).toEqual({
      purpose: 'membership',
      first_name: 'Khalil',
      email: 'k@example.com',
      phone: null,
      source: null,
      marketing_opt_in: false,
    })
  })

  it('accepts every purpose the migration permits, and only those', () => {
    for (const p of VALID_PURPOSES) {
      expect(ok({ purpose: p }).ok, p).toBe(true)
    }
    for (const p of ['clinical', 'intake', 'case', '', 'MEMBERSHIP']) {
      const r = ok({ purpose: p })
      expect(r.ok, p).toBe(false)
      if (!r.ok) expect(r.error).toBe('Unknown purpose')
    }
  })

  it('trims whitespace rather than storing it', () => {
    const r = ok({ first_name: '  Khalil  ', email: '  k@example.com  ' })
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.value.first_name).toBe('Khalil')
      expect(r.value.email).toBe('k@example.com')
    }
  })
})

describe('what it must refuse', () => {
  it('refuses a clinical field outright instead of ignoring it', () => {
    for (const field of ['symptoms', 'medical_history', 'conditions', 'hardship', 'notes']) {
      const r = ok({ [field]: 'anything at all' })
      expect(r.ok, field).toBe(false)
      if (!r.ok) {
        expect(r.error).toContain(field)
        expect(r.error).toContain('contact details only')
      }
    }
  })

  it('refuses a registration with no way to reply', () => {
    const r = validateRegistration({ purpose: 'ni_care', first_name: 'Khalil' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/email address or a phone number/)
  })

  it('refuses a missing or blank first name', () => {
    for (const v of [undefined, '', '   ', 42, null]) {
      expect(validateRegistration({ purpose: 'membership', first_name: v, email: 'k@example.com' }).ok).toBe(false)
    }
  })

  it('refuses an address that is not an address', () => {
    for (const v of ['nope', 'a@b', 'a b@c.com', '@example.com', 'k@']) {
      const r = ok({ email: v })
      expect(r.ok, v).toBe(false)
      if (!r.ok) expect(r.error).toMatch(/does not look right/)
    }
  })

  it('refuses a phone number that is too short or too long', () => {
    const r1 = validateRegistration({ purpose: 'ni_care', first_name: 'K', phone: '123' })
    expect(r1.ok).toBe(false)
    const r2 = validateRegistration({ purpose: 'ni_care', first_name: 'K', phone: '1'.repeat(33) })
    expect(r2.ok).toBe(false)
    // …and accepts a plausible one, so the rule is a filter and not a wall.
    expect(validateRegistration({ purpose: 'ni_care', first_name: 'K', phone: '07700 900123' }).ok).toBe(true)
  })

  it('refuses a body that is not an object', () => {
    for (const v of [null, undefined, 'string', 42, [1, 2]]) {
      expect(validateRegistration(v).ok, String(v)).toBe(false)
    }
  })

  it('refuses a non-boolean marketing preference', () => {
    expect(ok({ marketing_opt_in: 'yes' }).ok).toBe(false)
    expect(ok({ marketing_opt_in: 1 }).ok).toBe(false)
  })
})

describe('the length caps match migration 0083', () => {
  const MIGRATION = join(
    __dirname, '..', '..', '..', 'supabase', 'migrations', '0083_interest_registrations.sql',
  )
  const sql = readFileSync(MIGRATION, 'utf8')

  it('first_name: accepts the cap, refuses one over, and the number comes from the migration', () => {
    expect(ok({ first_name: 'a'.repeat(MAX_FIRST_NAME) }).ok).toBe(true)
    expect(ok({ first_name: 'a'.repeat(MAX_FIRST_NAME + 1) }).ok).toBe(false)
    expect(sql).toContain(`between 1 and ${MAX_FIRST_NAME}`)
  })

  it('email: accepts the cap, refuses one over, and the number comes from the migration', () => {
    const long = 'a'.repeat(MAX_EMAIL - '@example.com'.length) + '@example.com'
    expect(long.length).toBe(MAX_EMAIL)
    expect(ok({ email: long }).ok).toBe(true)
    expect(ok({ email: 'a' + long }).ok).toBe(false)
    expect(sql).toContain(`between 3 and ${MAX_EMAIL}`)
  })

  it('source is truncated to the cap rather than refused', () => {
    const r = ok({ source: 'x'.repeat(MAX_SOURCE + 50) })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.value.source).toHaveLength(MAX_SOURCE)
    expect(sql).toContain(`length(source) <= ${MAX_SOURCE}`)
  })

  it('and the migration still has no column to hold anything clinical', () => {
    for (const forbidden of ['symptom', 'medical_history', 'hardship_narrative', 'diagnosis']) {
      expect(sql.toLowerCase()).not.toContain(`${forbidden} text`)
    }
  })
})

describe('marketing is opt-in, never assumed', () => {
  it('defaults to false when the field is absent', () => {
    const r = ok()
    if (r.ok) expect(r.value.marketing_opt_in).toBe(false)
  })

  it('is false unless it is exactly true', () => {
    for (const v of [undefined, false]) {
      const r = ok({ marketing_opt_in: v })
      expect(r.ok).toBe(true)
      if (r.ok) expect(r.value.marketing_opt_in).toBe(false)
    }
    const yes = ok({ marketing_opt_in: true })
    if (yes.ok) expect(yes.value.marketing_opt_in).toBe(true)
  })
})
