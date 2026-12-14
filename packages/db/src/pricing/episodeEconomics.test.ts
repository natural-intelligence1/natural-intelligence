import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  episodeEconomics, authorisedMinutes, membershipMonthlyPence,
  UNSET_COMMERCIAL_INPUTS, type CommercialInputs,
} from './episodeEconomics'
import { CARE_PRICES, PRACTITIONER_TIME_ALLOWANCES } from './catalogue'

const HERE = __dirname

// Inputs chosen only to exercise the arithmetic. They are NOT proposals, and
// no test here asserts that any of them is the right figure.
const PROBE: CommercialInputs = {
  practitionerPencePerMinute: 100,
  paymentProcessing: { proportion: 0.015, fixedPence: 20 },
  aiPencePerEpisode: 0,
  adminMinutes: 15,
  adminPencePerMinute: 25,
}

describe('revenue and time come from the catalogue, not from here', () => {
  it('reads each price from CARE_PRICES', () => {
    for (const key of ['initial_care_review', 'follow_up_review', 'focused_check_in'] as const) {
      const e = episodeEconomics(key, 'standard', PROBE)
      expect(e.revenuePence).toBe(Math.round(CARE_PRICES[key].standard * 100))
    }
  })

  it('reads member prices too', () => {
    const e = episodeEconomics('initial_care_review', 'member', PROBE)
    expect(e.revenuePence).toBe(22_500)
  })

  it('holds no price of its own', () => {
    const src = readFileSync(join(HERE, 'episodeEconomics.ts'), 'utf8')
    // A second copy of a price is how two prices drift apart.
    for (const n of ['249', '225', '125', '110', '95', '85', '70', '60']) {
      expect(src.includes(`= ${n}`), `looks like a hardcoded price: ${n}`).toBe(false)
    }
  })

  it('takes the maximum of a range, so the answer is the worst permitted case', () => {
    expect(authorisedMinutes('specialist_contribution'))
      .toBe(PRACTITIONER_TIME_ALLOWANCES.services.specialist_contribution.maxMinutes)
    expect(authorisedMinutes('initial_care_review')).toBe(120)
  })

  it('marks a "from" price as a floor', () => {
    const spec = episodeEconomics('specialist_contribution', 'standard', PROBE)
    expect(spec.revenueIsAFloor).toBe(CARE_PRICES.specialist_contribution.from)
    const fixed = episodeEconomics('initial_care_review', 'standard', PROBE)
    expect(fixed.revenueIsAFloor).toBe(false)
  })
})

describe('the arithmetic', () => {
  it('adds up, and contribution is revenue less every cost', () => {
    const e = episodeEconomics('initial_care_review', 'standard', PROBE)
    expect(e.costs.practitionerPence).toBe(120 * 100)
    expect(e.costs.paymentProcessingPence).toBe(Math.round(24_900 * 0.015) + 20)
    expect(e.costs.adminPence).toBe(15 * 25)
    expect(e.costs.totalPence).toBe(
      e.costs.practitionerPence + e.costs.paymentProcessingPence + e.costs.aiPence + e.costs.adminPence)
    expect(e.contributionPence).toBe(e.revenuePence - e.costs.totalPence)
  })

  it('reports a loss as a loss rather than clamping it at zero', () => {
    const e = episodeEconomics('focused_check_in', 'member',
      { ...PROBE, practitionerPencePerMinute: 500 })
    expect(e.contributionPence).toBeLessThan(0)
    expect(e.contributionRate).toBeLessThan(0)
  })

  it('break-even is the rate at which contribution reaches zero', () => {
    const e = episodeEconomics('initial_care_review', 'standard', PROBE)
    const atBreakEven = episodeEconomics('initial_care_review', 'standard',
      { ...PROBE, practitionerPencePerMinute: e.breakEvenPencePerMinute! })
    // Within a penny of zero, allowing for the rounding of the fee.
    expect(Math.abs(atBreakEven.contributionPence)).toBeLessThanOrEqual(1)
  })
})

describe('it refuses rather than guessing', () => {
  it('rejects a negative or missing rate', () => {
    expect(() => episodeEconomics('initial_care_review', 'standard',
      { ...PROBE, practitionerPencePerMinute: -1 })).toThrow('non-negative')
    expect(() => episodeEconomics('initial_care_review', 'standard',
      { ...PROBE, adminMinutes: Number.NaN })).toThrow('adminMinutes')
  })

  it('exports no default for any commercial input', () => {
    const src = readFileSync(join(HERE, 'episodeEconomics.ts'), 'utf8')
    // A default rate becomes the assumption everything later rests on.
    expect(src).not.toMatch(/DEFAULT_(PRACTITIONER|RATE|COMMERCIAL)/)
    expect(src).not.toMatch(/practitionerPencePerMinute\s*[:=]\s*\d/)
  })

  it('names every input nobody has decided, and why', () => {
    const inputs = UNSET_COMMERCIAL_INPUTS.map((u) => u.input)
    expect(inputs).toContain('practitionerPencePerMinute')
    expect(inputs).toContain('paymentProcessing')
    for (const u of UNSET_COMMERCIAL_INPUTS) {
      expect(u.why.length).toBeGreaterThan(20)
      expect(u.blocks.length).toBeGreaterThan(10)
    }
  })
})

describe('membership is not an episode', () => {
  it('converts a yearly price to a monthly figure', () => {
    expect(membershipMonthlyPence('monthly')).toBe(1_900)
    expect(membershipMonthlyPence('yearly')).toBe(Math.round((190 / 12) * 100))
  })
})

describe('it stays internal', () => {
  it('is not re-exported from the pricing index', () => {
    const index = readFileSync(join(HERE, 'index.ts'), 'utf8')
    expect(index).not.toContain('episodeEconomics')
  })
})
