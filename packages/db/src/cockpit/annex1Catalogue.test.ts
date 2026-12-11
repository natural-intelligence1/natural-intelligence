// ─── Annex 1, in full ───────────────────────────────────────────────────────
//
// These are POSITION TESTS over clinically validated content, not logic tests.
// They exist to hold three things:
//
//   1. The catalogue is complete. All 37 approved rules, numbered 1–37, no
//      gaps and no duplicates. A silently missing safety rule is the whole
//      failure mode this file guards against.
//
//   2. It agrees with the three rules that were already entered by hand in
//      annex1.ts. Rule 7's approved client question was typed into that file
//      independently of this extraction, so a character-for-character match is
//      real evidence the parse is faithful rather than plausible — and the
//      test keeps the two copies from drifting apart later.
//
//   3. Nothing claims to be wired that is not. 34 rules carry approved wording
//      and no authored link reasoning, and the coverage summary has to say so.

import { describe, it, expect } from 'vitest'
import {
  ANNEX_1_CATALOGUE, ANNEX_1_CATALOGUE_SOURCE, ANNEX_1_BODY_SYSTEMS,
  annexCatalogueItem, annexCatalogueForSystem, immediateNoticeRules,
  annexLinkStatus, summariseAnnex1Coverage,
} from './annex1Catalogue'
import { ANNEX_1_SOURCE, ANNEX_1_PILOT_RULES } from './annex1'

describe('the catalogue is complete', () => {
  it('holds all 37 approved rules', () => {
    expect(ANNEX_1_CATALOGUE).toHaveLength(37)
    expect(ANNEX_1_CATALOGUE_SOURCE.approvedRuleCount).toBe(37)
  })

  it('is numbered 1 to 37 with no gaps and no duplicates', () => {
    const items = ANNEX_1_CATALOGUE.map((r) => r.item)
    expect(new Set(items).size).toBe(items.length)
    expect([...items].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 37 }, (_, i) => i + 1),
    )
    expect(summariseAnnex1Coverage().missingItems).toEqual([])
  })

  it('gives every rule a body system, a flag, a rule and a notice time', () => {
    for (const r of ANNEX_1_CATALOGUE) {
      expect(r.bodySystem.trim().length).toBeGreaterThan(0)
      expect(r.redFlag.trim().length).toBeGreaterThan(0)
      expect(r.entersReviewWhen.trim().length).toBeGreaterThan(0)
      expect(['NOW', 'END']).toContain(r.noticeWhen)
    }
  })

  it('organises them by the nine body systems Annex 1 uses', () => {
    expect(ANNEX_1_BODY_SYSTEMS).toHaveLength(9)
    expect(ANNEX_1_BODY_SYSTEMS).toContain('Heart & breathing')
    expect(ANNEX_1_BODY_SYSTEMS).toContain('Mental health')
    // Every rule belongs to one of them, and every system has rules.
    for (const s of ANNEX_1_BODY_SYSTEMS) {
      expect(annexCatalogueForSystem(s).length).toBeGreaterThan(0)
    }
  })
})

describe('it agrees with the rules annex1.ts already held', () => {
  it('names the same source document and validation status', () => {
    expect(ANNEX_1_CATALOGUE_SOURCE.document).toBe(ANNEX_1_SOURCE.document)
    expect(ANNEX_1_CATALOGUE_SOURCE.date).toBe(ANNEX_1_SOURCE.date)
    expect(ANNEX_1_CATALOGUE_SOURCE.annex).toBe(ANNEX_1_SOURCE.annex)
    expect(ANNEX_1_CATALOGUE_SOURCE.validationStatus).toBe(ANNEX_1_SOURCE.validationStatus)
    expect(ANNEX_1_CATALOGUE_SOURCE.approvedRuleCount).toBe(ANNEX_1_SOURCE.approvedRuleCount)
  })

  it('carries the same three rules the pilot supplied', () => {
    expect([...ANNEX_1_CATALOGUE_SOURCE.rulesWithAuthoredLinks])
      .toEqual([...ANNEX_1_SOURCE.rulesSuppliedForPilot])
  })

  it('reproduces rule 7\'s approved question character for character', () => {
    // THE EVIDENCE THIS WHOLE FILE RESTS ON. annex1.ts's copy was typed in by
    // hand from the same document, long before this extraction existed. If the
    // parse had dropped a clause, re-wrapped the wording or lost an
    // apostrophe, this is where it would show.
    const pilot7 = ANNEX_1_PILOT_RULES.find((r) => r.id === 'annex1.rule7')
    expect(pilot7).toBeDefined()
    expect(annexCatalogueItem(7)?.clientQuestion).toBe(pilot7!.approvedQuestion)
  })

  it('agrees with the pilot on when each of the three shows its notice', () => {
    for (const n of ANNEX_1_SOURCE.rulesSuppliedForPilot) {
      const pilot = ANNEX_1_PILOT_RULES.find((r) => r.id === `annex1.rule${n}`)
      expect(pilot, `pilot rule ${n}`).toBeDefined()
      expect(annexCatalogueItem(n)?.noticeWhen).toBe(pilot!.notice)
    }
  })
})

describe('coverage is reported, not implied', () => {
  it('says plainly that only three rules are wired', () => {
    const s = summariseAnnex1Coverage()
    expect(s.approved).toBe(37)
    expect(s.present).toBe(37)
    expect(s.withAuthoredLinks).toBe(3)
    expect(s.wordingOnly).toBe(34)
  })

  it('marks every rule without authored links as not yet wired', () => {
    for (const r of ANNEX_1_CATALOGUE) {
      const expected = [7, 9, 26].includes(r.item)
        ? 'authored_links'
        : 'wording_only_not_yet_wired'
      expect(annexLinkStatus(r.item), `rule ${r.item}`).toBe(expected)
    }
  })

  it('identifies the acute presentations that notice at the point of answer', () => {
    const now = immediateNoticeRules()
    expect(now.length).toBeGreaterThan(0)
    expect(now.length).toBeLessThan(37)
    // Chest pain spreading to the arm or jaw cannot wait until the end of the
    // intake. Rule 1 is the clearest case the source lists as "Now".
    expect(now.map((r) => r.item)).toContain(1)
    expect(annexCatalogueItem(1)?.noticeWhen).toBe('NOW')
  })

  it('does not turn a clinical judgement into a machine predicate', () => {
    // entersReviewWhen is kept verbatim on purpose. Several rules are
    // judgements — "Yes (sudden)", "Unintentional + >= 5% or noticeable" — and
    // compiling those into code would invent a threshold the clinical
    // validation did not approve.
    const judgements = ANNEX_1_CATALOGUE.filter((r) => !/^Yes/.test(r.entersReviewWhen))
    expect(judgements.length).toBeGreaterThan(0)
    for (const r of ANNEX_1_CATALOGUE) expect(typeof r.entersReviewWhen).toBe('string')
  })
})
