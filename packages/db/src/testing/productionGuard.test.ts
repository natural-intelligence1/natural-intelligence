/*
 * The guard that stops `pnpm test` writing to the live clinical database.
 *
 * Each case names what an operator would actually have in their shell, because
 * the failure this prevents is somebody running the suite on a laptop with NI's
 * own .env loaded and creating practitioner and case rows in Production.
 */
import { describe, it, expect } from 'vitest'
import {
  assessEnvironment,
  guardProduction,
  PRODUCTION_PROJECT_REF,
  OPT_IN,
} from './productionGuard'

const PROD = `https://${PRODUCTION_PROJECT_REF}.supabase.co`

describe('assessEnvironment', () => {
  it('withdraws a Production URL, so the live suites skip instead of writing', () => {
    const v = assessEnvironment({ NEXT_PUBLIC_SUPABASE_URL: PROD })
    expect(v.withdrew).toBe(true)
    expect(v.reason).toMatch(/PRODUCTION/)
  })

  it('leaves a staging or branch database alone — the hazard is Production', () => {
    const v = assessEnvironment({ NEXT_PUBLIC_SUPABASE_URL: 'https://abcdefghijklmnop.supabase.co' })
    expect(v.withdrew).toBe(false)
  })

  it('leaves a local database alone', () => {
    const v = assessEnvironment({ NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321' })
    expect(v.withdrew).toBe(false)
  })

  it('says there is nothing to withdraw when no URL is set at all', () => {
    expect(assessEnvironment({}).withdrew).toBe(false)
  })

  it('lets a deliberate, authorised run through', () => {
    const v = assessEnvironment({ NEXT_PUBLIC_SUPABASE_URL: PROD, [OPT_IN]: '1' })
    expect(v.withdrew).toBe(false)
    expect(v.reason).toMatch(new RegExp(OPT_IN))
  })

  it('is not satisfied by a truthy-looking opt-in that is not exactly "1"', () => {
    for (const value of ['true', 'yes', 'TRUE', '0', '']) {
      expect(assessEnvironment({ NEXT_PUBLIC_SUPABASE_URL: PROD, [OPT_IN]: value }).withdrew)
        .toBe(true)
    }
  })
})

describe('guardProduction', () => {
  it('actually removes the variable the suite gates read', () => {
    const env: NodeJS.ProcessEnv = { NEXT_PUBLIC_SUPABASE_URL: PROD }
    guardProduction(env)
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBeUndefined()
    // This is the exact expression every guarded suite evaluates.
    expect(!!env.NEXT_PUBLIC_SUPABASE_URL).toBe(false)
  })

  it('leaves an authorised run exactly as it found it', () => {
    const env: NodeJS.ProcessEnv = { NEXT_PUBLIC_SUPABASE_URL: PROD, [OPT_IN]: '1' }
    guardProduction(env)
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe(PROD)
  })
})
