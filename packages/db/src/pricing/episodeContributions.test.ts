// The headline behaviour here is what the module REFUSES to compute. A
// contribution figure that quietly costs an unpriced practitioner at zero is
// worse than no figure at all, because somebody will quote it.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  costEpisode, vatThresholdHeadroom, VAT_POSITION, UNQUOTED_DIRECT_COSTS,
  ALLOWANCE_WARNING_FRACTION,
} from './episodeContributions'
import {
  lookupAgreedRate, PILOT_LRP_RATE, OPENING_ANCHOR, pencePerMinute,
  SENSITIVITY_RATES_PENCE_PER_HOUR, type AgreedRate,
} from './practitionerRates'
import { CARE_PRICES } from './catalogue'

const PT = 'pract-1'
const SPECIALIST = 'pract-2'

const pilotAgreement: AgreedRate = {
  practitionerId: PT, engagement: 'pilot', pencePerHour: PILOT_LRP_RATE.pencePerHour,
  caseLimit: 10, agreedOn: '2026-10-27',
}

const run = (over: Partial<Parameters<typeof costEpisode>[0]> = {}) => costEpisode({
  service: 'initial_care_review',
  basis: 'standard',
  contributions: [{ practitionerId: PT, caseRole: 'lead', recordedMinutes: 120 }],
  agreements: [pilotAgreement],
  lookup: lookupAgreedRate,
  ...over,
})

describe('the recovered rate is the recovered rate', () => {
  it('carries £30/hour as the pilot rate, with its source', () => {
    expect(PILOT_LRP_RATE.pencePerHour).toBe(3000)
    expect(PILOT_LRP_RATE.kind).toBe('pilot_goodwill')
    expect(PILOT_LRP_RATE.source).toContain('NI-Commercial-Architecture-v1.0')
  })

  it('records that the document says to model on the anchor, not the pilot rate', () => {
    expect(OPENING_ANCHOR.low.pencePerHour).toBe(4000)
    expect(OPENING_ANCHOR.high.pencePerHour).toBe(6000)
    expect(OPENING_ANCHOR.low.caveat).toContain('not the goodwill one')
  })

  it('offers the five illustrative scenarios the brief names', () => {
    expect([...SENSITIVITY_RATES_PENCE_PER_HOUR]).toEqual([3000, 4500, 6000, 7500, 9000])
  })

  it('exports no organisation-wide default rate', () => {
    const src = readFileSync(new URL('./practitionerRates.ts', import.meta.url), 'utf8')
    expect(src).not.toMatch(/export const DEFAULT_RATE/)
    expect(src).not.toMatch(/export const NI_PRACTITIONER_RATE/)
    expect(src).not.toMatch(/pencePerHour\s*=\s*\d/)
  })

  it('refuses a nonsense rate rather than coercing it', () => {
    expect(() => pencePerMinute(-1)).toThrow()
    expect(() => pencePerMinute(NaN)).toThrow()
  })
})

describe('an unpriced contribution is reported, never costed at zero silently', () => {
  it('marks the episode incomplete when a rate is missing', () => {
    const r = run({
      contributions: [
        { practitionerId: PT, caseRole: 'lead', recordedMinutes: 90 },
        { practitionerId: SPECIALIST, caseRole: 'care_team', recordedMinutes: 30 },
      ],
    })
    expect(r.incomplete).toBe(true)
    expect(r.contributions.find((c) => c.practitionerId === SPECIALIST)!.rateKnown).toBe(false)
  })

  it('still lists the contribution and its minutes', () => {
    const r = run({
      contributions: [
        { practitionerId: PT, caseRole: 'lead', recordedMinutes: 90 },
        { practitionerId: SPECIALIST, caseRole: 'care_team', recordedMinutes: 30 },
      ],
    })
    expect(r.recordedMinutes).toBe(120)
    expect(r.contributions).toHaveLength(2)
  })

  it('names the reason in problems, so nobody quotes the figure unaware', () => {
    const r = run({
      contributions: [{ practitionerId: SPECIALIST, caseRole: 'care_team', recordedMinutes: 30 }],
    })
    expect(r.problems.join(' ')).toContain('No agreed rate on file')
    expect(r.problems.join(' ')).toContain('individually contracted')
  })

  it('does not report incomplete when every rate is on file', () => {
    expect(run().incomplete).toBe(false)
  })

  it('warns that a bounded pilot rate stops being reliable past its case limit', () => {
    expect(run().problems.join(' ')).toContain('agreed for 10 case(s) only')
  })
})

describe('time allowance and overrun', () => {
  it('warns at 80% of the allowance, as the commercial architecture requires', () => {
    expect(ALLOWANCE_WARNING_FRACTION).toBe(0.8)
    expect(run({ contributions: [{ practitionerId: PT, caseRole: 'lead', recordedMinutes: 96 }] })
      .overrun.warningBreached).toBe(true)
    expect(run({ contributions: [{ practitionerId: PT, caseRole: 'lead', recordedMinutes: 95 }] })
      .overrun.warningBreached).toBe(false)
  })

  it('reports an unapproved overrun as a problem', () => {
    const r = run({ contributions: [{ practitionerId: PT, caseRole: 'lead', recordedMinutes: 150 }] })
    expect(r.overrun.minutesOverAllowance).toBe(30)
    expect(r.problems.join(' ')).toContain('BEFORE the work is incurred')
  })

  it('accepts an overrun approved in advance without complaint', () => {
    const r = run({
      contributions: [{ practitionerId: PT, caseRole: 'lead', recordedMinutes: 150, overrunApprovedInAdvance: true }],
    })
    expect(r.overrun.approvedInAdvance).toBe(true)
    expect(r.problems.join(' ')).not.toContain('BEFORE the work is incurred')
  })

  it('still charges the overrun minutes — approval is not a discount', () => {
    const r = run({
      contributions: [{ practitionerId: PT, caseRole: 'lead', recordedMinutes: 150, overrunApprovedInAdvance: true }],
    })
    expect(r.practitionerCostPence).toBe(Math.round((3000 / 60) * 150))
  })

  it('refuses a nonsense number of minutes', () => {
    expect(() => run({ contributions: [{ practitionerId: PT, caseRole: 'lead', recordedMinutes: -5 }] })).toThrow()
  })
})

describe('the member rule: the discount comes out of NI margin', () => {
  const contributions = [{ practitionerId: PT, caseRole: 'lead', recordedMinutes: 120 }]

  it('costs a member episode exactly as much in practitioner time as a standard one', () => {
    const std = run({ basis: 'standard', contributions })
    const mem = run({ basis: 'member', contributions })
    expect(mem.practitionerCostPence).toBe(std.practitionerCostPence)
  })

  it('so the whole discount lands on contribution', () => {
    const std = run({ basis: 'standard', contributions })
    const mem = run({ basis: 'member', contributions })
    const discount = std.revenuePence - mem.revenuePence
    expect(std.contributionPence - mem.contributionPence).toBe(discount)
  })

  it('reads both prices from the catalogue, not from a copy', () => {
    const std = run({ basis: 'standard', contributions })
    expect(std.revenuePence).toBe(Math.round(CARE_PRICES.initial_care_review.standard * 100))
  })
})

describe('a "from" price is a floor and the module says so', () => {
  it('flags specialist_contribution as a floor', () => {
    const r = run({
      service: 'specialist_contribution',
      contributions: [{ practitionerId: PT, caseRole: 'care_team', recordedMinutes: 60 }],
    })
    expect(r.revenueIsAFloor).toBe(true)
    expect(r.problems.join(' ')).toContain('Wider scope must raise the charge')
  })

  it('does not flag a fixed price as a floor', () => {
    expect(run().revenueIsAFloor).toBe(false)
  })

  it('member specialist economics are tighter than standard, and reported as such', () => {
    const contributions = [{ practitionerId: PT, caseRole: 'care_team', recordedMinutes: 60 }]
    const std = run({ service: 'specialist_contribution', basis: 'standard', contributions })
    const mem = run({ service: 'specialist_contribution', basis: 'member', contributions })
    expect(mem.contributionPence).toBeLessThan(std.contributionPence)
    expect(mem.revenueIsAFloor).toBe(true)
  })
})

describe('other direct costs', () => {
  it('subtracts them and reports the total', () => {
    const r = run({ otherDirect: [{ label: 'lab panel', pence: 4500 }] })
    expect(r.otherDirectCostPence).toBe(4500)
    expect(r.totalCostPence).toBe(r.practitionerCostPence + 4500)
    expect(r.contributionPence).toBe(r.revenuePence - r.totalCostPence)
  })

  it('names NI indemnity and cyber as a real cost that is still unquoted', () => {
    expect(UNQUOTED_DIRECT_COSTS).toHaveLength(1)
    expect(UNQUOTED_DIRECT_COSTS[0].why).toContain('unquoted and open')
    expect(UNQUOTED_DIRECT_COSTS[0].blocks).toContain('before this cost')
  })
})

describe('VAT is quoted, not computed', () => {
  it('records the position rather than returning a rate to apply', () => {
    expect(VAT_POSITION.registered).toBe(false)
    expect(VAT_POSITION.thresholdPounds).toBe(90_000)
    expect(VAT_POSITION.status).toContain('OPEN')
  })

  it('records the point that actually bites: principal, so gross counts', () => {
    expect(VAT_POSITION.theSharpPoint).toContain('gross client price')
    expect(VAT_POSITION.theSharpPoint).toContain('volume deadline')
  })

  it('reports headroom against the threshold', () => {
    const h = vatThresholdHeadroom(1_000_000)   // £10,000
    expect(h.grossPounds).toBe(10_000)
    expect(h.headroomPounds).toBe(80_000)
    expect(h.warning).toBeNull()
  })

  it('warns at 80% of the threshold', () => {
    const h = vatThresholdHeadroom(7_200_000)   // £72,000
    expect(h.warning).toContain('80%')
    expect(h.warning).toContain('As principal')
  })

  it('refuses a nonsense figure', () => {
    expect(() => vatThresholdHeadroom(-1)).toThrow()
  })
})

describe('the arithmetic adds up', () => {
  it('costs 120 minutes at £30/hour as £60', () => {
    const r = run()
    expect(r.practitionerCostPence).toBe(6000)
    expect(r.contributionPence).toBe(r.revenuePence - 6000)
  })

  it('splits a multi-practitioner episode by each agreed rate', () => {
    const r = run({
      contributions: [
        { practitionerId: PT, caseRole: 'lead', recordedMinutes: 90 },
        { practitionerId: SPECIALIST, caseRole: 'care_team', recordedMinutes: 30 },
      ],
      agreements: [
        pilotAgreement,
        { practitionerId: SPECIALIST, engagement: 'specialist', pencePerHour: 6000, agreedOn: '2026-12-14' },
      ],
    })
    expect(r.practitionerCostPence).toBe(Math.round((3000 / 60) * 90) + Math.round((6000 / 60) * 30))
    expect(r.incomplete).toBe(false)
  })

  it('finds a role-specific rate ahead of a general one', () => {
    const agreements: AgreedRate[] = [
      { practitionerId: PT, engagement: 'standard', pencePerHour: 9000, agreedOn: '2026-12-14' },
      { practitionerId: PT, caseRole: 'lead', engagement: 'pilot', pencePerHour: 3000, agreedOn: '2026-10-27' },
    ]
    const found = lookupAgreedRate(agreements, PT, 'lead')
    expect(found.known && found.rate.pencePerHour).toBe(3000)
  })

  it('falls back to a general rate when no role-specific one exists', () => {
    const agreements: AgreedRate[] = [
      { practitionerId: PT, engagement: 'standard', pencePerHour: 9000, agreedOn: '2026-12-14' },
    ]
    const found = lookupAgreedRate(agreements, PT, 'care_team')
    expect(found.known && found.rate.pencePerHour).toBe(9000)
  })

  it('reports a loss as a negative contribution rather than clamping it', () => {
    const r = run({
      service: 'focused_check_in',
      contributions: [{ practitionerId: PT, caseRole: 'lead', recordedMinutes: 300 }],
      otherDirect: [{ label: 'lab', pence: 10_000 }],
    })
    expect(r.contributionPence).toBeLessThan(0)
  })
})
