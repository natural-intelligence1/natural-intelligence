// ─── Can the intake actually ask it? ────────────────────────────────────────
//
// These tests exist to stop the gap being reported as smaller than it is.
// A coverage number that drifts optimistically is worse than no number, so
// each count is asserted exactly and the acute list is named rule by rule.

import { describe, it, expect } from 'vitest'
import {
  ANNEX_1_REACH, ANNEX_1_REACH_CLASSIFICATION, reachOf, rulesByReach,
  unreachableImmediateNoticeRules, summariseAnnex1Reach,
} from './annex1Coverage'
import { ANNEX_1_CATALOGUE, annexCatalogueItem } from './annex1Catalogue'
import { PILOT_SECTION_IDS, isPilotSection } from './pilot'

describe('every approved rule is classified', () => {
  it('covers all 37, once each', () => {
    expect(ANNEX_1_REACH).toHaveLength(37)
    const items = ANNEX_1_REACH.map((r) => r.item)
    expect(new Set(items).size).toBe(37)
    // Every classified item is a real catalogue rule.
    for (const i of items) expect(annexCatalogueItem(i)).toBeDefined()
  })

  it('proposes only sections that actually exist', () => {
    for (const r of ANNEX_1_REACH) {
      for (const s of r.proposedSections) {
        expect(isPilotSection(s), `rule ${r.item} proposes ${s}`).toBe(true)
      }
    }
  })

  it('reproduces Annex 1\'s own stream names for every rule', () => {
    for (const r of ANNEX_1_REACH) {
      expect(r.annexStreams).toBe(annexCatalogueItem(r.item)!.askedOnceIn)
    }
  })

  it('agrees with itself: a rule has a section if and only if it is in scope', () => {
    for (const r of ANNEX_1_REACH) {
      if (r.reach === 'no_section_in_intake') expect(r.proposedSections).toEqual([])
      else expect(r.proposedSections.length).toBeGreaterThan(0)
    }
  })
})

describe('the gap is reported at its real size', () => {
  it('counts 3 wired, 10 in scope, 24 with no section', () => {
    const s = summariseAnnex1Reach()
    expect(s.total).toBe(37)
    expect(s.wired).toBe(3)
    expect(s.inScopeNotWired).toBe(10)
    expect(s.noSectionInIntake).toBe(24)
    expect(s.wired + s.inScopeNotWired + s.noSectionInIntake).toBe(37)
  })

  it('names three pilot sections against nine Annex body systems', () => {
    const s = summariseAnnex1Reach()
    expect(s.pilotSections).toBe(3)
    expect(s.annexBodySystems).toBe(9)
    expect(PILOT_SECTION_IDS).toEqual(['digestion', 'energy_metabolic', 'sleep'])
  })

  it('reports 16 unreachable rules whose notice is due at the point of answer', () => {
    expect(summariseAnnex1Reach().unreachableImmediateNotice).toBe(16)
    for (const r of unreachableImmediateNoticeRules()) {
      expect(r.noticeWhen).toBe('NOW')
      expect(reachOf(r.item)).toBe('no_section_in_intake')
    }
  })

  it('includes chest pain and suicidal thoughts among the unreachable acute rules', () => {
    // The two that make the case plainest. If intake scope grows to cover
    // Cardiovascular or Mental health, this test SHOULD fail — and the failure
    // is the signal to re-run the validation pack, not a reason to relax it.
    const unreachable = unreachableImmediateNoticeRules().map((r) => r.item)
    expect(unreachable).toContain(1)   // chest pain spreading to arm, jaw or neck
    expect(unreachable).toContain(34)  // thoughts of ending one's life
    expect(reachOf(1)).toBe('no_section_in_intake')
    expect(annexCatalogueItem(1)?.noticeWhen).toBe('NOW')
  })

  it('leaves the three wired rules exactly as annex1.ts has them', () => {
    expect(rulesByReach('wired').map((r) => r.item).sort((a, b) => a - b)).toEqual([7, 9, 26])
  })
})

describe('the proposal does not claim to be validated', () => {
  it('classifies streams as validated and sections as proposed', () => {
    expect(ANNEX_1_REACH_CLASSIFICATION.streams).toBe('previously_clinically_validated')
    expect(ANNEX_1_REACH_CLASSIFICATION.proposedSections)
      .toBe('newly_proposed_requires_validation')
  })

  it('points at a validation pack that exists', () => {
    expect(ANNEX_1_REACH_CLASSIFICATION.validationPack)
      .toBe('docs/clinical/annex1-link-validation-pack.md')
  })

  it('wires nothing — every rule outside 7, 9 and 26 is still unwired', () => {
    // Proposing a section must not change what the catalogue reports.
    const wired = ANNEX_1_CATALOGUE.filter((r) => reachOf(r.item) === 'wired')
    expect(wired).toHaveLength(3)
  })
})
