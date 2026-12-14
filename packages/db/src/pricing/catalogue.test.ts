// ─── catalogue.test.ts ───────────────────────────────────────────────────────
// The frozen public care architecture, asserted figure by figure.
//
// These numbers were ruled by the Founder. A test that merely checked the
// shape would let a wrong price through, so every one is pinned to its exact
// value: if someone changes a price, this fails and they have to mean it.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  CARE_PRICES,
  CIRCLES,
  CIRCLES_INCLUDED_NOTE,
  INITIAL_CARE_REVIEW,
  FOLLOW_UP_REVIEW,
  FOCUSED_CHECK_IN,
  SPECIALIST_CONTRIBUTION,
  MEMBERSHIP,
  MEMBERSHIP_HEADLINE,
  MEMBERSHIP_YEARLY_NOTE,
  FAMILY_MEMBERSHIP_PRICE,
  ONGOING_SUPPORT,
  PRICING_PREVIEW,
  standardLabel,
  memberLabel,
  inlinePriceLabel,
  formatPounds,
} from './catalogue'
import { PRACTITIONER_TIME_ALLOWANCES } from './catalogue'

const HERE = dirname(fileURLToPath(import.meta.url))

describe('the frozen public care architecture', () => {
  it('NI Circles carry no price of their own — they are included in Membership', () => {
    // The absence is the product decision. A figure here would imply a
    // separate purchase that does not exist, and the v14 page says
    // "Included" where a price would otherwise sit.
    const keys = Object.keys(CARE_PRICES)
    expect(keys).not.toContain('circles')
    expect(keys).not.toContain('ni_circles')
    expect(CIRCLES_INCLUDED_NOTE).toBe('with Membership · £19 / month or £190 / year')
  })

  it('the four launch Circles are one per body system, in page order', () => {
    expect(CIRCLES).toEqual(['Gut health', 'Hormones', 'Energy & metabolism', 'Stress & sleep'])
  })

  it('Initial NI Care Review: £249 · Members £225', () => {
    expect(INITIAL_CARE_REVIEW).toEqual({ standard: 249, member: 225, from: false })
    expect(standardLabel(INITIAL_CARE_REVIEW)).toBe('£249')
    expect(memberLabel(INITIAL_CARE_REVIEW)).toBe('Members £225')
  })

  it('Follow-up Review: £125 / Members £110', () => {
    expect(FOLLOW_UP_REVIEW).toEqual({ standard: 125, member: 110, from: false })
    expect(inlinePriceLabel(FOLLOW_UP_REVIEW)).toBe('£125 · members £110')
  })

  it('Focused Check-in: £70 / Members £60', () => {
    expect(FOCUSED_CHECK_IN).toEqual({ standard: 70, member: 60, from: false })
    expect(inlinePriceLabel(FOCUSED_CHECK_IN)).toBe('£70 · members £60')
  })

  it('Specialist Contribution: from £95 / Members from £85', () => {
    expect(SPECIALIST_CONTRIBUTION).toEqual({ standard: 95, member: 85, from: true })
    expect(inlinePriceLabel(SPECIALIST_CONTRIBUTION)).toBe('from £95 · members from £85')
  })

  it('Membership is £19 / month or £190 / year, saving £38, with no selector', () => {
    expect(MEMBERSHIP).toEqual({ monthly: 19, yearly: 190, yearlySaving: 38 })
    expect(MEMBERSHIP_HEADLINE).toBe('£19')
    expect(MEMBERSHIP_YEARLY_NOTE).toBe('or £190 / year — save £38')
    // The saving must be arithmetic, not decoration.
    expect(MEMBERSHIP.monthly * 12 - MEMBERSHIP.yearly).toBe(MEMBERSHIP.yearlySaving)
  })

  it('Family Membership has no price, declared rather than missing', () => {
    expect(FAMILY_MEMBERSHIP_PRICE).toBeNull()
  })

  it('every care price has a lower preferential member price', () => {
    for (const [key, price] of Object.entries(CARE_PRICES)) {
      expect(price.member, key).toBeLessThan(price.standard)
      expect(price.member, key).toBeGreaterThan(0)
      expect(Number.isInteger(price.standard), key).toBe(true)
      expect(Number.isInteger(price.member), key).toBe(true)
    }
  })

  it('the ongoing-support list is the three optional services, in order', () => {
    expect(ONGOING_SUPPORT.map((s) => s.name)).toEqual([
      'Follow-up Review',
      'Focused Check-in',
      'Specialist Contribution',
    ])
    // Each entry must resolve to a real price.
    for (const s of ONGOING_SUPPORT) expect(CARE_PRICES[s.key]).toBeDefined()
  })

  it('the entry point is not in the ongoing-support list', () => {
    // The Initial Review is where individual care STARTS. Listing it as
    // "optional ongoing support" would misdescribe the product.
    const keys: string[] = ONGOING_SUPPORT.map((s) => s.key)
    expect(keys).not.toContain('initial_care_review')
    // Guided Groups was the other entry point until v14 retired it.
    expect(keys).not.toContain('guided_groups')
  })

  it('formatPounds is the only place the symbol is spelled', () => {
    expect(formatPounds(249)).toBe('£249')
  })
})

describe('no retired pricing survives in the catalogue', () => {
  const source = readFileSync(join(HERE, 'catalogue.ts'), 'utf8')

  it('names none of the retired tiers or programmes', () => {
    for (const banned of [
      '12-Week', '12-week', 'Fully Supported', 'Seed', 'Growth', 'Flourish',
      'Your Health, Tracked',
      // v14 withdrew the paid Guided Groups programme. The identifier must not
      // survive as a live export: the prose explaining WHY it went is allowed
      // to name it, which is why this checks the declaration, not the word.
      'GUIDED_GROUPS',
    ]) {
      expect(source, banned).not.toContain(banned)
    }
  })

  it('carries no £10 introductory membership', () => {
    // Withdrawn by the Founder, 12 December 2026. Nothing in the code offered
    // it, so this is not a removal — it is the guard that keeps it that way,
    // because a withdrawn offer is easy to reintroduce by accident and hard
    // to notice once live.
    //
    // 10 is checked where it would MEAN something, not banned outright: a
    // blanket ban on the number would fire on an unrelated quantity and get
    // deleted the first time it cried wolf.
    expect(MEMBERSHIP.monthly).not.toBe(10)
    expect(MEMBERSHIP.yearly).not.toBe(10)
    expect(MEMBERSHIP).toEqual({ monthly: 19, yearly: 190, yearlySaving: 38 })
    const live = new Set(Object.values(CARE_PRICES).flatMap((c) => [c.standard, c.member]))
    expect(live.has(10)).toBe(false)
    // And no export that would carry such an offer.
    const source = readFileSync(join(HERE, 'catalogue.ts'), 'utf8')
    for (const banned of ['INTRODUCTORY', 'INTRO_OFFER', 'INTRO_PRICE', 'TRIAL_PRICE']) {
      expect(source, banned).not.toContain(banned)
    }
  })

  it('carries none of the retired figures', () => {
    // The retired 19/49/69/119 self-serve ladder, plus the Guided Groups pair
    // withdrawn in v14. 19 survives legitimately as Membership, so only the
    // figures that were actually withdrawn are checked.
    const live = new Set(Object.values(CARE_PRICES).flatMap((p) => [p.standard, p.member]))
    for (const retired of [49, 69, 119, 199, 179]) expect(live.has(retired)).toBe(false)
  })
})

describe('the preview working-price tag', () => {
  it('is driven by one flag, so it can be switched off without a page edit', () => {
    expect(PRICING_PREVIEW.showWorkingPrices).toBe(true)
    expect(PRICING_PREVIEW.workingPriceLabel).toBe('Working price · preview')
  })
})

describe('PRACTITIONER_TIME_ALLOWANCES — internal, data only', () => {
  const { services, timer, phases } = PRACTITIONER_TIME_ALLOWANCES

  it('holds the four authorised professional-time allowances', () => {
    expect(services.initial_care_review.totalMinutes).toBe(120)
    expect(services.follow_up_review.totalMinutes).toBe(60)
    expect(services.focused_check_in.totalMinutes).toBe(30)
    expect(services.specialist_contribution).toEqual({
      minMinutes: 30, maxMinutes: 60, setBeforeAssignment: true,
    })
  })

  it('only the Specialist Contribution is set before assignment by scope', () => {
    expect(services.specialist_contribution.setBeforeAssignment).toBe(true)
    expect(services.initial_care_review.setBeforeAssignment).toBe(false)
    expect(services.follow_up_review.setBeforeAssignment).toBe(false)
    expect(services.focused_check_in.setBeforeAssignment).toBe(false)
  })

  it('holds the timer thresholds 50 / 58 / 60 / 65 with a 5-minute grace', () => {
    expect(timer.calmNoticeAtMinutes).toBe(50)
    expect(timer.strongNoticeAtMinutes).toBe(58)
    expect(timer.allowanceEndsAtMinutes).toBe(60)
    expect(timer.gracePeriodMinutes).toBe(5)
    expect(timer.exceptionRequiredAtMinutes).toBe(65)
  })

  it('states which allowance the thresholds were specified against', () => {
    // They are NOT generalised to the 120- and 30-minute services, because
    // how they scale has not been decided. Recording the basis stops the next
    // reader assuming 50/58/60 applies to a 120-minute review.
    expect(timer.specifiedForAllowanceMinutes).toBe(60)
    expect(timer.allowanceEndsAtMinutes).toBe(timer.specifiedForAllowanceMinutes)
    expect(timer.exceptionRequiredAtMinutes).toBe(
      timer.allowanceEndsAtMinutes + timer.gracePeriodMinutes,
    )
  })

  it('thresholds are strictly ordered', () => {
    expect(timer.calmNoticeAtMinutes).toBeLessThan(timer.strongNoticeAtMinutes)
    expect(timer.strongNoticeAtMinutes).toBeLessThan(timer.allowanceEndsAtMinutes)
    expect(timer.allowanceEndsAtMinutes).toBeLessThan(timer.exceptionRequiredAtMinutes)
  })

  it('logs time against the eight named phases', () => {
    expect([...phases]).toEqual([
      'preparation', 'consultation', 'protocol_write_up', 'safety_review',
      'signing', 'follow_up', 'coordination', 'other_approved_work',
    ])
  })

  it('is data only — it exposes no function', () => {
    // If this namespace ever gains behaviour it stops being config and
    // becomes an un-reviewed timer. The moratorium applies.
    const walk = (v: unknown): void => {
      expect(typeof v).not.toBe('function')
      if (v && typeof v === 'object') Object.values(v).forEach(walk)
    }
    walk(PRACTITIONER_TIME_ALLOWANCES)
  })

  it('is NOT re-exported from the public barrel', () => {
    const barrel = readFileSync(join(HERE, 'index.ts'), 'utf8')
    // [\s\S] rather than the s flag: the db package targets below es2018.
    expect(barrel).not.toMatch(/export[\s\S]*\{[^}]*PRACTITIONER_TIME_ALLOWANCES/)
    expect(barrel).not.toMatch(/export\s+\*\s+from/)
  })
})
