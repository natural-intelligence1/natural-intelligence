// ─── Separate statuses, and no single coverage number ───────────────────────
//
// The brief was explicit: do not report 37/37 because all 37 exist in the
// repository, and do not adopt the weak mappings to improve the count. These
// tests hold both.

import { describe, it, expect } from 'vitest'
import {
  statusOf, reachabilityIn, DRAFT_MAPPINGS, draftMappingFor,
  WIRED_WITH_REVIEWED_LINKS, summariseAnnex1Operational,
  unresolvedClinicalDecisions, ANNEX_1_STATUS_NOTE,
} from './annex1Status'
import { ANNEX_1_CATALOGUE } from '../cockpit/annex1Catalogue'
import { UNIVERSAL_SAFETY_ITEMS } from './universalSafety'

describe('the statuses are separate, not collapsed', () => {
  it('classifies every approved rule exactly once', () => {
    const s = summariseAnnex1Operational()
    expect(s.approvedRules).toBe(37)
    const all = [
      ...s.byStatus.approved_source_only,
      ...s.byStatus.implemented_and_verified,
      ...s.byStatus.awaiting_validation,
    ]
    expect(all).toHaveLength(37)
    expect(new Set(all).size).toBe(37)
  })

  it('does not expose a single coverage figure', () => {
    const s = summariseAnnex1Operational()
    expect(s).not.toHaveProperty('coverage')
    expect(s).not.toHaveProperty('percentComplete')
    expect(ANNEX_1_STATUS_NOTE.noSingleCoverageFigure).toContain('not the same as')
  })

  it('counts the three rules with reviewed links as implemented', () => {
    for (const i of WIRED_WITH_REVIEWED_LINKS) {
      expect(statusOf(i), `item ${i}`).toBe('implemented_and_verified')
    }
  })

  it('counts the universal-layer rules as implemented, because they are asked now', () => {
    for (const i of UNIVERSAL_SAFETY_ITEMS) {
      expect(statusOf(i), `item ${i}`).toBe('implemented_and_verified')
    }
    expect(summariseAnnex1Operational().byStatus.implemented_and_verified).toHaveLength(27)
  })

  it('counts the ten draft mappings as awaiting validation, not implemented', () => {
    const s = summariseAnnex1Operational()
    expect(s.byStatus.awaiting_validation).toHaveLength(10)
    for (const m of DRAFT_MAPPINGS) expect(statusOf(m.item)).toBe('awaiting_validation')
  })

  it('leaves nothing in approved-source-only, since every rule is now asked or drafted', () => {
    expect(summariseAnnex1Operational().byStatus.approved_source_only).toEqual([])
  })
})

describe('the weak mappings are not adopted to improve the count', () => {
  it('names the three doubtful ones', () => {
    expect(summariseAnnex1Operational().weakMappingsNotAdopted).toEqual([2, 4, 32])
  })

  it('keeps each of them out of implemented', () => {
    // Adopting these would move three rules into implemented and make the
    // intake worse. The count must not drive the clinical decision.
    for (const i of [2, 4, 32]) expect(statusOf(i)).toBe('awaiting_validation')
  })

  it('records why each is doubtful, so a validator can go straight there', () => {
    for (const i of [2, 4, 32]) {
      const m = draftMappingFor(i)!
      expect(m.weakMapping).toBe(true)
      expect(m.concern).toBeTruthy()
      expect(m.concern!.length).toBeGreaterThan(40)
    }
  })

  it('marks the other seven as ordinary', () => {
    for (const m of DRAFT_MAPPINGS.filter((x) => !x.weakMapping)) {
      expect(m.concern).toBeNull()
    }
  })
})

describe('reachability is per workflow, not global', () => {
  it('reports the initial health form as reaching the universal rules', () => {
    for (const i of UNIVERSAL_SAFETY_ITEMS) {
      const r = reachabilityIn(i, 'initial_health_form')
      // Either reachable, or withheld by an approved condition that is not
      // yet established — never silently absent.
      expect(['reachable', 'condition_not_established']).toContain(r)
    }
  })

  it('reports an unintegrated surface as unintegrated rather than unreachable', () => {
    // The distinction matters: the rule is fine, the surface is not built.
    expect(reachabilityIn(1, 'conversational_discovery')).toBe('surface_not_integrated')
    expect(reachabilityIn(1, 'initial_health_form')).toBe('reachable')
  })

  it('reports a draft-mapped rule as having no route until it is confirmed', () => {
    expect(reachabilityIn(2, 'initial_health_form')).toBe('no_route_on_this_surface')
  })

  it('names the surfaces that are not integrated', () => {
    expect(summariseAnnex1Operational().surfacesNotIntegrated).toEqual(
      ['conversational_discovery', 'client_observation', 'longitudinal_discovery'],
    )
  })

  it('says the gynaecological items await an established condition', () => {
    for (const i of [27, 28, 29]) {
      expect(reachabilityIn(i, 'initial_health_form')).toBe('condition_not_established')
    }
  })
})

describe('the validation pack asks only what is genuinely open', () => {
  it('asks about the ten mappings and the one routing proposal, and nothing else', () => {
    const d = unresolvedClinicalDecisions()
    expect(d).toHaveLength(11)
    expect(d.filter((x) => x.kind === 'section_mapping')).toHaveLength(10)
    expect(d.filter((x) => x.kind === 'conditional_routing')).toHaveLength(1)
  })

  it('does not ask about the 24 rules the universal layer now reaches', () => {
    const asked = unresolvedClinicalDecisions().map((d) => d.item)
    const stillAsked = UNIVERSAL_SAFETY_ITEMS.filter((i) => asked.includes(i))
    // Item 13 appears for its routing proposal only, not for reachability.
    expect(stillAsked).toEqual([13])
    expect(unresolvedClinicalDecisions().find((d) => d.item === 13)!.kind)
      .toBe('conditional_routing')
  })

  it('does not reopen approved wording', () => {
    expect(ANNEX_1_STATUS_NOTE.approvedWordingNotReopened).toBe(true)
    for (const d of unresolvedClinicalDecisions()) {
      expect(d.kind).not.toBe('wording')
      expect(d.question).not.toMatch(/wording|re-?word|approve the question/i)
    }
  })

  it('states the consequence of deferring each decision', () => {
    for (const d of unresolvedClinicalDecisions()) {
      expect(d.consequenceOfDeferral.length).toBeGreaterThan(30)
    }
  })

  it('flags NI\'s own confidence, so low-confidence proposals are obvious', () => {
    const low = unresolvedClinicalDecisions().filter((d) => d.niConfidence === 'low')
    expect(low.map((d) => d.item).sort((a, b) => a - b)).toEqual([2, 4, 13, 32])
  })
})

describe('every status claim is about a real approved rule', () => {
  it('references no item outside Annex 1', () => {
    const valid = ANNEX_1_CATALOGUE.map((r) => r.item)
    for (const m of DRAFT_MAPPINGS) expect(valid).toContain(m.item)
    for (const d of unresolvedClinicalDecisions()) expect(valid).toContain(d.item)
  })
})
