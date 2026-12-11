// ─── The universal clinical safety layer ────────────────────────────────────
//
// The brief named four things to prove. Each has its own block below:
//
//   · emergency signposting does not wait for practitioner review
//   · missing or unanswered information is never a negative finding
//   · the block cannot be silently skipped or bypassed
//   · source traceability and response history survive
//
// Plus the one CV07 settles: it never pauses the client.

import { describe, it, expect } from 'vitest'
import {
  SAFETY_SURFACES, SURFACE_INTEGRATION, isSurfaceIntegrated,
  SAFETY_ANSWERS, isNegativeFinding, entersHumanReview, isOutstanding,
  UNIVERSAL_SAFETY_ITEMS, isUniversalItem,
  APPROVED_CONDITION_ITEMS, APPROVED_CONDITION_TEXT, conditionStateFor,
  PROPOSED_ROUTING, universalSafetyQuestions, recordSafetyAnswer,
  safetyBlockStatus, toSafetyReviewItem, practitionerSafetyView,
  isMentalHealthItem, UNIVERSAL_SAFETY_SOURCE,
  type SafetyAnswerRecord, type SafetyContext,
} from './universalSafety'
import { NOTICE_A_GENERAL, NOTICE_B_MENTAL_HEALTH } from './notices'
import { annexCatalogueItem } from '../cockpit/annex1Catalogue'
import { reachOf, summariseAnnex1Reach } from '../cockpit/annex1Coverage'
import { raiseSafetyItem } from '../intakeV2/safetyWorkflow'

const FORM: SafetyContext = { surface: 'initial_health_form' }
const AT = '2026-12-11T12:00:00.000Z'
const WHO = 'client-7f3a'

const answer = (item: number, a: Parameters<typeof recordSafetyAnswer>[0]['answer']) =>
  recordSafetyAnswer({ item, answer: a, at: AT, surface: 'initial_health_form', reportedBy: WHO })

describe('it closes the gap it was built for', () => {
  it('carries every approved rule that had no body-system section', () => {
    expect(UNIVERSAL_SAFETY_ITEMS).toHaveLength(24)
    expect(summariseAnnex1Reach().noSectionInIntake).toBe(24)
    for (const i of UNIVERSAL_SAFETY_ITEMS) expect(reachOf(i)).toBe('no_section_in_intake')
  })

  it('reaches the 16 immediate-notice rules that were unreachable', () => {
    const immediate = UNIVERSAL_SAFETY_ITEMS
      .filter((i) => annexCatalogueItem(i)!.noticeWhen === 'NOW')
    expect(immediate).toHaveLength(16)
    expect(summariseAnnex1Reach().unreachableImmediateNotice).toBe(16)
  })

  it('asks about chest pain and suicidal thoughts, which it could not before', () => {
    const asked = universalSafetyQuestions(FORM).map((q) => q.item)
    expect(asked).toContain(1)   // chest pain spreading to arm, jaw or neck
    expect(asked).toContain(34)  // thoughts of ending one's life
    expect(asked).toContain(19)  // fit or seizure
    expect(asked).toContain(22)  // back pain with bladder/bowel difficulty
  })

  it('does not depend on which body system the client picked', () => {
    // The whole point. The context carries no section, and cannot.
    const asked = universalSafetyQuestions({ surface: 'initial_health_form' })
    expect(asked.length).toBeGreaterThan(0)
    // A client in digestion is asked exactly the same universal set.
    expect(asked.map((q) => q.item)).toEqual(
      universalSafetyQuestions({ surface: 'case_taking' }).map((q) => q.item),
    )
  })

  it('reproduces the approved client wording verbatim', () => {
    for (const q of universalSafetyQuestions(FORM)) {
      expect(q.clientQuestion).toBe(annexCatalogueItem(q.item)!.clientQuestion)
    }
  })

  it('adds no rules of its own — every item is an approved Annex 1 rule', () => {
    for (const i of UNIVERSAL_SAFETY_ITEMS) expect(annexCatalogueItem(i)).toBeDefined()
    expect(UNIVERSAL_SAFETY_SOURCE.ruleContent).toBe('previously_clinically_validated')
    expect(UNIVERSAL_SAFETY_SOURCE.totalApprovedRules).toBe(37)
  })
})

describe('emergency signposting does not wait for review', () => {
  it('returns the approved notice in the same call that takes the answer', () => {
    const out = answer(1, 'YES')
    expect(out.notice).not.toBeNull()
    expect(out.notice!.text).toBe(NOTICE_A_GENERAL)
    expect(out.notice!.timing).toBe('now')
    expect(out.noticeIndependentOfReview).toBe(true)
  })

  it('shows the mental-health notice immediately, on YES or NOT SURE', () => {
    // CV03/CV07: mental-health items show notice (b) at once, either way.
    for (const a of ['YES', 'NOT_SURE'] as const) {
      const out = answer(34, a)
      expect(out.notice!.variant).toBe('b')
      expect(out.notice!.text).toBe(NOTICE_B_MENTAL_HEALTH)
      expect(out.notice!.timing, `answer ${a}`).toBe('now')
      expect(out.notice!.offersSaveAndContinue).toBe(true)
    }
  })

  it('shows the END notice for a NOT SURE on an acute rule, per CV03', () => {
    // Not what you would guess. The immediate text speaks to something
    // "happening now", which an unsure client has not reported — so CV03
    // sends it to the end of the intake instead.
    const rule = annexCatalogueItem(1)!
    expect(rule.noticeWhen).toBe('NOW')
    expect(answer(1, 'YES').notice!.timing).toBe('now')
    expect(answer(1, 'NOT_SURE').notice!.timing).toBe('end')
  })

  it('shows no notice for a plain NO', () => {
    const out = answer(1, 'NO')
    expect(out.notice).toBeNull()
    expect(out.entersReview).toBe(false)
  })

  it('takes no reviewer and reads no review state', () => {
    // Structural: the only inputs are the item, the answer, the time, the
    // surface and who reported it. A notice cannot be gated on workflow.
    const out = answer(19, 'YES')
    expect(out.notice).not.toBeNull()
    expect(Object.keys(out.record).sort()).toEqual(
      ['answer', 'answeredAt', 'item', 'questionAsked', 'reportedBy', 'surface'],
    )
  })
})

describe('missing or unanswered is never a negative finding', () => {
  it('treats exactly one answer as negative', () => {
    expect(SAFETY_ANSWERS.filter(isNegativeFinding)).toEqual(['NO'])
  })

  it('never reads UNANSWERED or NOT SURE as a No', () => {
    expect(isNegativeFinding('UNANSWERED')).toBe(false)
    expect(isNegativeFinding('NOT_SURE')).toBe(false)
    expect(isOutstanding('UNANSWERED')).toBe(true)
    expect(isOutstanding('NOT_SURE')).toBe(true)
  })

  it('sends NOT SURE to a human with a clarification prompt, per CV03', () => {
    // "Uncertainty about a red flag is treated as unresolved, not as a No."
    const out = answer(22, 'NOT_SURE')
    expect(out.entersReview).toBe(true)
    expect(out.needsPractitionerClarification).toBe(true)
    expect(isNegativeFinding(out.record.answer)).toBe(false)
  })

  it('shows every unanswered rule to the practitioner rather than omitting it', () => {
    // Omission is how silence becomes a No. The row exists, marked outstanding.
    const view = practitionerSafetyView(FORM, [])
    expect(view).toHaveLength(24)
    for (const r of view) {
      expect(r.answer).toBe('UNANSWERED')
      expect(r.outstanding).toBe(true)
      expect(r.answeredAt).toBeNull()
    }
  })

  it('does not treat an unestablished condition as "does not apply"', () => {
    // Not knowing whether someone has periods is not knowing they do not.
    expect(conditionStateFor(28, { surface: 'initial_health_form' })).toBe('not_established')
    expect(conditionStateFor(28, { surface: 'initial_health_form', hasPeriods: false }))
      .toBe('does_not_apply')
    expect(conditionStateFor(28, { surface: 'initial_health_form', hasPeriods: true }))
      .toBe('applies')
  })
})

describe('the block cannot be silently skipped', () => {
  it('reports incomplete when nothing has been answered', () => {
    const s = safetyBlockStatus(FORM, [])
    expect(s.coverage).toBe('incomplete')
    expect(s.answered).toBe(0)
    expect(s.outstandingItems.length).toBeGreaterThan(0)
  })

  it('still reports incomplete when one rule is left unanswered', () => {
    const asked = universalSafetyQuestions(FORM)
    const all: SafetyAnswerRecord[] = asked.slice(1).map((q) => ({
      item: q.item, answer: 'NO', answeredAt: AT,
      surface: 'initial_health_form', questionAsked: q.clientQuestion, reportedBy: WHO,
    }))
    const s = safetyBlockStatus(FORM, all)
    expect(s.coverage).toBe('incomplete')
    expect(s.outstandingItems).toEqual([asked[0].item])
  })

  it('cannot be completed by answering NOT SURE throughout', () => {
    // A bypass that would otherwise look like completion.
    const all: SafetyAnswerRecord[] = universalSafetyQuestions(FORM).map((q) => ({
      item: q.item, answer: 'NOT_SURE', answeredAt: AT,
      surface: 'initial_health_form', questionAsked: q.clientQuestion, reportedBy: WHO,
    }))
    const s = safetyBlockStatus(FORM, all)
    expect(s.coverage).toBe('incomplete')
    expect(s.outstandingItems).toHaveLength(all.length)
  })

  it('cannot be completed by answering rules that were never asked', () => {
    // Answering the conditional gynaecological items does not satisfy the rest.
    const s = safetyBlockStatus(FORM, [
      { item: 27, answer: 'NO', answeredAt: AT, surface: 'initial_health_form',
        questionAsked: 'x', reportedBy: WHO },
    ])
    expect(s.coverage).toBe('incomplete')
  })

  it('reports complete only when every asked rule has a resolved answer', () => {
    const ctx: SafetyContext = { surface: 'initial_health_form', hasPeriods: false }
    const all: SafetyAnswerRecord[] = universalSafetyQuestions(ctx).map((q) => ({
      item: q.item, answer: 'NO', answeredAt: AT,
      surface: 'initial_health_form', questionAsked: q.clientQuestion, reportedBy: WHO,
    }))
    const s = safetyBlockStatus(ctx, all)
    expect(s.coverage).toBe('complete')
    expect(s.outstandingItems).toEqual([])
    expect(s.conditionNotEstablishedItems).toEqual([])
  })

  it('withholds completion while an approved condition is unestablished', () => {
    // The gynaecological items were neither asked nor ruled out, so the
    // record must not claim coverage it does not have.
    const all: SafetyAnswerRecord[] = universalSafetyQuestions(FORM).map((q) => ({
      item: q.item, answer: 'NO', answeredAt: AT,
      surface: 'initial_health_form', questionAsked: q.clientQuestion, reportedBy: WHO,
    }))
    const s = safetyBlockStatus(FORM, all)
    expect(s.outstandingItems).toEqual([])
    expect(s.conditionNotEstablishedItems).toEqual([27, 28, 29])
    expect(s.coverage).toBe('incomplete')
  })

  it('does not pretend an unintegrated surface is covered', () => {
    const s = safetyBlockStatus({ surface: 'conversational_discovery' }, [])
    expect(s.coverage).toBe('surface_not_integrated')
    expect(universalSafetyQuestions({ surface: 'conversational_discovery' })).toEqual([])
  })
})

describe('it never pauses the client — CV07', () => {
  it('lets the client continue after the most acute possible answer', () => {
    expect(answer(1, 'YES').clientMayContinue).toBe(true)
    expect(answer(34, 'YES').clientMayContinue).toBe(true)
  })

  it('lets the client continue whatever the status says', () => {
    expect(safetyBlockStatus(FORM, []).clientMayContinue).toBe(true)
  })

  it('makes a halt structurally impossible, not merely absent', () => {
    // clientMayContinue is the literal type `true`, so no branch can set it
    // false. These assignments are the proof — they would not compile.
    const out = answer(1, 'YES')
    const mustBeTrue: true = out.clientMayContinue
    const statusMustBeTrue: true = safetyBlockStatus(FORM, []).clientMayContinue
    expect(mustBeTrue).toBe(true)
    expect(statusMustBeTrue).toBe(true)
  })
})

describe('traceability and history survive', () => {
  it('records when, where and who for every answer', () => {
    const r = answer(1, 'YES').record
    expect(r.answeredAt).toBe(AT)
    expect(r.surface).toBe('initial_health_form')
    expect(r.reportedBy).toBe(WHO)
  })

  it('keeps the question as asked, so later re-wording cannot rewrite history', () => {
    const r = answer(1, 'YES').record
    expect(r.questionAsked).toBe(annexCatalogueItem(1)!.clientQuestion)
    // The practitioner view shows what was asked at the time, not today's text.
    const view = practitionerSafetyView(FORM, [{ ...r, questionAsked: 'an older wording' }])
    expect(view.find((v) => v.item === 1)!.questionAsked).toBe('an older wording')
  })

  it('surfaces the answer to an authorised practitioner with no interpretation', () => {
    const r = answer(19, 'YES').record
    const row = practitionerSafetyView(FORM, [r]).find((v) => v.item === 19)!
    expect(row.answer).toBe('YES')
    expect(row.entersReview).toBe(true)
    expect(row.redFlag).toBe(annexCatalogueItem(19)!.redFlag)
    // No severity, no likelihood, no recommendation anywhere on the row.
    expect(Object.keys(row).sort()).toEqual([
      'answer', 'answeredAt', 'bodySystem', 'entersReview', 'item',
      'needsClarification', 'outstanding', 'questionAsked', 'redFlag', 'surface',
    ])
  })
})

describe('it reuses the existing review machinery', () => {
  it('produces an item the existing raiseSafetyItem accepts unchanged', () => {
    // No second testing-authority or review mechanism is introduced.
    const r = answer(1, 'YES').record
    const item = toSafetyReviewItem(r)
    expect(item.reviewStatus).toBe('unreviewed')
    expect(item.questionLabel).toBe(annexCatalogueItem(1)!.clientQuestion)
    expect(item.sourceQuestionId).toBe('safety.universal.annex1.item1')

    const record = raiseSafetyItem({ id: 'sr-1', caseId: 'case-1', item, at: AT })
    expect(record.state).toBe('open')
    expect(record.item).toBe(item)
    expect(record.acknowledgedBy).toBeNull()
  })

  it('marks no option as matched when the answer is a No', () => {
    expect(toSafetyReviewItem(answer(1, 'NO').record).matchedOptions).toEqual([])
  })
})

describe('approved routing is applied; proposed routing is not', () => {
  it('applies the approved condition on items 27 to 29', () => {
    expect([...APPROVED_CONDITION_ITEMS]).toEqual([27, 28, 29])
    expect(APPROVED_CONDITION_TEXT).toContain('only when the client has said she has periods')
    const asked = universalSafetyQuestions({
      surface: 'initial_health_form', postMenopausal: true,
    }).map((q) => q.item)
    expect(asked).toContain(29)
  })

  it('withholds 27 to 29 when the approved condition does not apply', () => {
    const asked = universalSafetyQuestions({
      surface: 'initial_health_form', hasPeriods: false,
      pregnantOrMaybePregnant: false, postMenopausal: false,
    }).map((q) => q.item)
    expect(asked).not.toContain(27)
    expect(asked).not.toContain(28)
    expect(asked).not.toContain(29)
  })

  it('does NOT apply the proposed age gate on item 13', () => {
    // Inventing routing the validation never specified is the thing to avoid.
    const p = PROPOSED_ROUTING.find((r) => r.item === 13)!
    expect(p.applied).toBe(false)
    expect(p.classification).toBe('newly_proposed_requires_validation')
    expect(universalSafetyQuestions(FORM).map((q) => q.item)).toContain(13)
  })

  it('separates validated rule content from NI\'s own placement', () => {
    expect(UNIVERSAL_SAFETY_SOURCE.ruleContent).toBe('previously_clinically_validated')
    expect(UNIVERSAL_SAFETY_SOURCE.placement).toBe('newly_proposed_requires_validation')
  })
})

describe('surfaces', () => {
  it('names all six the layer must eventually serve', () => {
    expect(SAFETY_SURFACES).toHaveLength(6)
    expect(SAFETY_SURFACES).toContain('initial_health_form')
    expect(SAFETY_SURFACES).toContain('longitudinal_discovery')
  })

  it('integrates three and says so about the other three', () => {
    const integrated = SAFETY_SURFACES.filter(isSurfaceIntegrated)
    expect(integrated).toEqual(['initial_health_form', 'case_taking', 'practitioner_review'])
    expect(SURFACE_INTEGRATION.conversational_discovery).toBe('not_yet_integrated')
  })
})

describe('mental-health identification', () => {
  it('finds the mental-health items by their approved notice variant', () => {
    expect(isMentalHealthItem(33)).toBe(true)
    expect(isMentalHealthItem(34)).toBe(true)
    expect(isMentalHealthItem(35)).toBe(true)
    expect(isMentalHealthItem(1)).toBe(false)
  })

  it('offers save-and-continue on exactly those items', () => {
    for (const q of universalSafetyQuestions(FORM)) {
      expect(q.offersSaveAndContinue, `item ${q.item}`).toBe(isMentalHealthItem(q.item))
    }
  })
})

describe('membership', () => {
  it('knows which items it carries', () => {
    expect(isUniversalItem(1)).toBe(true)
    expect(isUniversalItem(7)).toBe(false)   // wired through digestion already
    expect(isUniversalItem(26)).toBe(false)  // wired through energy already
  })
})
