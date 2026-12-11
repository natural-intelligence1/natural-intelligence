// ─── packages/db/src/safety/universalSafety.ts ──────────────────────────────
// THE UNIVERSAL CLINICAL SAFETY LAYER.
//
// Clinical safety that does not depend on which body system a client picked.
//
// ── THE GAP THIS CLOSES ─────────────────────────────────────────────────────
//
// annex1Coverage.ts measured it: the intake has three sections — digestion,
// energy, sleep — against Annex 1's nine body systems. 24 of the 37 approved
// red-flag rules have no section at all, and 16 of those must show their
// notice at the point of answer. Chest pain spreading to the arm. A fit.
// Sudden loss of vision. Back pain with new bladder or bowel difficulty.
// Thoughts of ending one's life.
//
// Every one of those questions is approved, written and sitting in the
// catalogue. There was simply nowhere in the intake a client could be asked.
// Tying safety to body-system selection was the mistake: a client reporting
// digestive symptoms is not thereby a client without chest pain.
//
// So this layer carries them independently of section. That is the whole idea,
// and it is why this is a reusable layer rather than a fourth intake section —
// a section would inherit the same defect in a new place.
//
// ── SMALLEST REUSABLE FOUNDATION, AND WHAT IS HONESTLY NOT BUILT ────────────
//
// SAFETY_SURFACES names the six places safety must eventually operate. Two are
// integrated now: the initial health form, where the gap is, and the
// practitioner-facing view used by case taking and review. The other four
// report `not_yet_integrated` rather than silently appearing covered.
//
// ── IT NEVER PAUSES THE CLIENT. CV07 IS EXPLICIT ────────────────────────────
//
//   "No rule pauses the intake, so the reviewer receives the full picture and
//    the client is not left at a dead end."
//
// The instinct to halt someone who has just reported chest pain is wrong
// twice: the reviewer gets less, and a worried person meets a blocked form.
// The notice does the work — immediately, telling them to call 999 rather than
// wait for NI. `clientMayContinue: true` is a LITERAL type here, so no code
// path can set it false.
//
// ── UNANSWERED IS NOT A NO ──────────────────────────────────────────────────
//
// CV03: "Uncertainty about a red flag is treated as unresolved, not as a No."
//
// `isNegativeFinding` returns true for exactly one value. UNANSWERED and
// NOT_SURE are outstanding, not negative, and an incomplete block can never
// report itself complete.
//
// ── THE NOTICE DOES NOT WAIT FOR A PRACTITIONER ─────────────────────────────
//
// `recordSafetyAnswer` returns the approved notice in the same call that takes
// the answer. It has no reviewer parameter and consults no review state, so
// emergency signposting cannot be made to wait on human workflow. Review is a
// separate, later step through the existing safetyWorkflow machinery.
//
// ── NO NEW CLINICAL CONTENT ─────────────────────────────────────────────────
//
// Every question, rule and notice is approved content read from
// annex1Catalogue.ts and notices.ts. This module adds no rule, no threshold,
// no triage and no ranking. It decides only WHERE an approved question is
// asked and WHICH approved notice follows — and where even that is NI's own
// proposal rather than approved routing, it says so (see PROPOSED_ROUTING).

import {
  ANNEX_1_CATALOGUE, annexCatalogueItem, type Annex1Rule,
} from '../cockpit/annex1Catalogue'
import { ANNEX_1_REACH, reachOf } from '../cockpit/annex1Coverage'
import {
  SAFETY_NOTICES, NOTICE_TIMING, type SafetyNoticeVariant,
  MENTAL_HEALTH_SAVE_AND_CONTINUE,
} from './notices'
import type { V2SafetyReviewItem } from '../intakeV2/synopsisMapping'

// ── Surfaces ────────────────────────────────────────────────────────────────

export const SAFETY_SURFACES = [
  'initial_health_form',
  'conversational_discovery',
  'case_taking',
  'practitioner_review',
  'client_observation',
  'longitudinal_discovery',
] as const
export type SafetySurface = (typeof SAFETY_SURFACES)[number]

export type SurfaceIntegration = 'integrated' | 'not_yet_integrated'

/** Which surfaces this foundation actually serves. Stated, not implied. */
export const SURFACE_INTEGRATION: Record<SafetySurface, SurfaceIntegration> = {
  initial_health_form:      'integrated',
  case_taking:              'integrated',
  practitioner_review:      'integrated',
  conversational_discovery: 'not_yet_integrated',
  client_observation:       'not_yet_integrated',
  longitudinal_discovery:   'not_yet_integrated',
}

export function isSurfaceIntegrated(surface: SafetySurface): boolean {
  return SURFACE_INTEGRATION[surface] === 'integrated'
}

// ── Answers ─────────────────────────────────────────────────────────────────

export const SAFETY_ANSWERS = ['YES', 'NO', 'NOT_SURE', 'UNANSWERED'] as const
export type SafetyAnswer = (typeof SAFETY_ANSWERS)[number]

/**
 * The ONLY answer that is a negative clinical finding.
 *
 * CV03: uncertainty about a red flag is unresolved, not a No. UNANSWERED is
 * not an answer at all. Neither may ever stand in for NO.
 */
export function isNegativeFinding(answer: SafetyAnswer): boolean {
  return answer === 'NO'
}

/** Answers that put the fact in front of a named human. CV03: YES or NOT_SURE. */
export function entersHumanReview(answer: SafetyAnswer): boolean {
  return answer === 'YES' || answer === 'NOT_SURE'
}

/** Outstanding: no resolved answer either way. */
export function isOutstanding(answer: SafetyAnswer): boolean {
  return answer === 'UNANSWERED' || answer === 'NOT_SURE'
}

// ── Which rules the layer carries ───────────────────────────────────────────

/**
 * The universal set: every approved rule with no body-system section to carry
 * it. All 24, not only the 16 immediate ones — the 8 end-of-intake rules are
 * equally unreachable, and closing a safety gap by three quarters is not
 * closing it. Including them adds no clinical content, because all 24 are
 * already approved with nowhere to live.
 */
export const UNIVERSAL_SAFETY_ITEMS: readonly number[] =
  ANNEX_1_REACH.filter((r) => r.reach === 'no_section_in_intake').map((r) => r.item)

export function isUniversalItem(item: number): boolean {
  return UNIVERSAL_SAFETY_ITEMS.includes(item)
}

// ── Conditional presentation ────────────────────────────────────────────────

/**
 * Whether an approved condition applies. `not_established` is deliberately
 * distinct from `does_not_apply`: not knowing whether someone has periods is
 * not the same as knowing they do not, and treating it as the latter would
 * silently drop an approved safety question.
 */
export type ConditionState = 'applies' | 'does_not_apply' | 'not_established'

/** What the layer needs in order to apply the approved conditions. */
export interface SafetyContext {
  surface: SafetySurface
  /** Approved gate for Annex 1 items 27–29. Undefined = not established. */
  hasPeriods?: boolean
  pregnantOrMaybePregnant?: boolean
  postMenopausal?: boolean
}

/**
 * The approved condition on items 27–29, quoted from the source:
 *
 *   "Pregnancy and gynaecological bleeding: ask the items in Annex 1 (27–29)
 *    only when the client has said she has periods, is or may be pregnant, or
 *    is post-menopausal."
 *
 * Validated routing, not NI's proposal — which is why it is applied.
 */
export const APPROVED_CONDITION_ITEMS: readonly number[] = [27, 28, 29]

export const APPROVED_CONDITION_TEXT =
  'ask the items in Annex 1 (27–29) only when the client has said she has periods, ' +
  'is or may be pregnant, or is post-menopausal'

export function conditionStateFor(item: number, ctx: SafetyContext): ConditionState {
  if (!APPROVED_CONDITION_ITEMS.includes(item)) return 'applies'
  const signals = [ctx.hasPeriods, ctx.pregnantOrMaybePregnant, ctx.postMenopausal]
  if (signals.some((s) => s === true)) return 'applies'
  if (signals.every((s) => s === undefined)) return 'not_established'
  return 'does_not_apply'
}

/**
 * Routing NI would propose but has NOT validated, so it is NOT applied.
 *
 * Item 13's approved wording embeds "age 50+". Asking it of a 30-year-old
 * invites a false positive; adding an age gate the validation never specified
 * would be inventing routing. So it is presented unconditionally and the
 * proposal is recorded here for targeted validation instead.
 */
export const PROPOSED_ROUTING = [
  {
    item: 13,
    proposal: 'gate on age 50 or over',
    rationale:
      'The approved red flag reads "Temple or eye pain with scalp tenderness, age 50+". ' +
      'The age sits inside the question rather than in a routing rule, so NI either asks ' +
      'everyone or invents a gate. Asking everyone is the honest default until validated.',
    applied: false,
    classification: 'newly_proposed_requires_validation',
  },
] as const

// ── Presentation ────────────────────────────────────────────────────────────

export interface SafetyQuestion {
  item: number
  /** The approved client question, VERBATIM. */
  clientQuestion: string
  /** The approved red flag wording, for the practitioner view. */
  redFlag: string
  bodySystem: string
  /** Which approved notice follows a YES, and when. */
  noticeVariant: SafetyNoticeVariant
  noticeWhenAnsweredYes: 'now' | 'end'
  /** CV07: mental-health items also offer to save and continue. */
  offersSaveAndContinue: boolean
  conditionState: ConditionState
}

/** CV06(b) applies to the mental-health items; Annex 1 marks them variant b. */
function variantOf(rule: Annex1Rule): SafetyNoticeVariant {
  if (rule.noticeVariant === 'b') return 'b'
  if (rule.noticeVariant === 'c') return 'c'
  return 'a'
}

export function isMentalHealthItem(item: number): boolean {
  const rule = annexCatalogueItem(item)
  return rule?.noticeVariant === 'b' || rule?.bodySystem === 'Mental health'
}

function toQuestion(rule: Annex1Rule, ctx: SafetyContext): SafetyQuestion {
  return {
    item: rule.item,
    clientQuestion: rule.clientQuestion,
    redFlag: rule.redFlag,
    bodySystem: rule.bodySystem,
    noticeVariant: variantOf(rule),
    noticeWhenAnsweredYes: rule.noticeWhen === 'NOW' ? 'now' : 'end',
    offersSaveAndContinue: isMentalHealthItem(rule.item),
    conditionState: conditionStateFor(rule.item, ctx),
  }
}

/**
 * The approved safety questions to present on a surface.
 *
 * Returns only what an approved condition permits. A rule whose condition is
 * `not_established` is withheld from the client AND reported as outstanding by
 * `safetyBlockStatus` — never quietly dropped.
 */
export function universalSafetyQuestions(ctx: SafetyContext): SafetyQuestion[] {
  if (!isSurfaceIntegrated(ctx.surface)) return []
  return UNIVERSAL_SAFETY_ITEMS
    .map((i) => annexCatalogueItem(i))
    .filter((r): r is Annex1Rule => r !== undefined)
    .map((r) => toQuestion(r, ctx))
    .filter((q) => q.conditionState === 'applies')
}

// ── Recording an answer ─────────────────────────────────────────────────────

export interface SafetyAnswerRecord {
  item: number
  answer: SafetyAnswer
  /** When the client answered. Source traceability. */
  answeredAt: string
  surface: SafetySurface
  /** Verbatim question as asked, so history survives later wording changes. */
  questionAsked: string
  /** Who reported it. Never inferred. */
  reportedBy: string
}

export interface NoticeToShow {
  variant: SafetyNoticeVariant
  text: string
  timing: 'now' | 'end'
  timingDescription: string
  offersSaveAndContinue: boolean
}

export interface SafetyAnswerOutcome {
  record: SafetyAnswerRecord
  /** The approved notice, or null where the answer warrants none. */
  notice: NoticeToShow | null
  entersReview: boolean
  /** CV03 wants a clarification prompt for the practitioner on NOT_SURE. */
  needsPractitionerClarification: boolean
  /** Structural: no answer ever stops the client. CV07. */
  clientMayContinue: true
  /** Structural: the notice is produced here, not after any review. */
  noticeIndependentOfReview: true
}

/**
 * Take an answer and return the approved notice immediately.
 *
 * No reviewer parameter, and no review state is read — emergency signposting
 * cannot be made to depend on human workflow.
 *
 * Notice timing follows the approved rules exactly, and the NOT_SURE case is
 * the one worth stating because it is not what you would guess. CV03:
 * "Red-flag questions: 'Not sure' → human review, with a clarification prompt
 * for the practitioner, and the end-of-intake notice is shown." So a NOT_SURE
 * on an acute rule shows the END notice, not the immediate one — the immediate
 * text speaks to something "happening now", which an unsure client has not
 * reported. Mental-health items are the exception CV03 names: notice (b)
 * shows immediately on YES or NOT_SURE.
 */
export function recordSafetyAnswer(args: {
  item: number
  answer: SafetyAnswer
  at: string
  surface: SafetySurface
  reportedBy: string
}): SafetyAnswerOutcome {
  const rule = annexCatalogueItem(args.item)
  if (!rule) throw new Error(`no approved rule for Annex 1 item ${args.item}`)

  const mentalHealth = isMentalHealthItem(args.item)
  const review = entersHumanReview(args.answer)

  let notice: NoticeToShow | null = null
  if (review) {
    const variant = variantOf(rule)
    // Mental health: (b), immediately, on YES or NOT_SURE.
    // Otherwise: YES follows Annex 1's timing; NOT_SURE shows the end notice.
    const timing: 'now' | 'end' = mentalHealth
      ? 'now'
      : args.answer === 'YES' && rule.noticeWhen === 'NOW' ? 'now' : 'end'
    notice = {
      variant,
      text: SAFETY_NOTICES[variant],
      timing,
      timingDescription: NOTICE_TIMING[timing],
      offersSaveAndContinue: mentalHealth,
    }
  }

  return {
    record: {
      item: args.item,
      answer: args.answer,
      answeredAt: args.at,
      surface: args.surface,
      questionAsked: rule.clientQuestion,
      reportedBy: args.reportedBy,
    },
    notice,
    entersReview: review,
    needsPractitionerClarification: args.answer === 'NOT_SURE',
    clientMayContinue: true,
    noticeIndependentOfReview: true,
  }
}

// ── Completeness: it cannot be silently skipped ─────────────────────────────

export interface UniversalSafetyStatus {
  surface: SafetySurface
  /** Questions the surface should have asked. */
  expected: number
  answered: number
  /** Items with no resolved answer. Never read as negative. */
  outstandingItems: number[]
  /** Items withheld because an approved condition was not established. */
  conditionNotEstablishedItems: number[]
  coverage: 'complete' | 'incomplete' | 'surface_not_integrated'
  /** Items that entered review. */
  reviewItems: number[]
  /** Structural: status never blocks the client. CV07. */
  clientMayContinue: true
}

/**
 * Whether the block was actually completed.
 *
 * The point of this function is that an incomplete block cannot report itself
 * complete — that is what "cannot be silently skipped" means in practice. It
 * does NOT stop the client, because CV07 forbids that; it stops the RECORD
 * from claiming coverage it does not have.
 */
export function safetyBlockStatus(
  ctx: SafetyContext,
  answers: readonly SafetyAnswerRecord[],
): UniversalSafetyStatus {
  if (!isSurfaceIntegrated(ctx.surface)) {
    return {
      surface: ctx.surface,
      expected: 0, answered: 0, outstandingItems: [],
      conditionNotEstablishedItems: [],
      coverage: 'surface_not_integrated',
      reviewItems: [],
      clientMayContinue: true,
    }
  }

  const expected = universalSafetyQuestions(ctx)
  const byItem = new Map(answers.map((a) => [a.item, a]))

  const outstanding = expected
    .filter((q) => {
      const a = byItem.get(q.item)
      return a === undefined || isOutstanding(a.answer)
    })
    .map((q) => q.item)

  const notEstablished = UNIVERSAL_SAFETY_ITEMS
    .filter((i) => conditionStateFor(i, ctx) === 'not_established')

  const answered = expected.filter((q) => {
    const a = byItem.get(q.item)
    return a !== undefined && !isOutstanding(a.answer)
  }).length

  return {
    surface: ctx.surface,
    expected: expected.length,
    answered,
    outstandingItems: outstanding,
    conditionNotEstablishedItems: notEstablished,
    // An unestablished condition leaves coverage incomplete too: the question
    // was neither asked nor ruled out.
    coverage: outstanding.length === 0 && notEstablished.length === 0
      ? 'complete'
      : 'incomplete',
    reviewItems: answers.filter((a) => entersHumanReview(a.answer)).map((a) => a.item),
    clientMayContinue: true,
  }
}

// ── Bridges to what already exists ──────────────────────────────────────────

/**
 * Convert a universal safety answer into the item the EXISTING review
 * machinery takes, so `raiseSafetyItem` handles it exactly as it handles a
 * section-derived flag. No second review mechanism is introduced.
 */
export function toSafetyReviewItem(record: SafetyAnswerRecord): V2SafetyReviewItem {
  const rule = annexCatalogueItem(record.item)
  if (!rule) throw new Error(`no approved rule for Annex 1 item ${record.item}`)
  return {
    sourceQuestionId: `safety.universal.annex1.item${record.item}`,
    questionLabel: rule.clientQuestion,
    rawAnswer: [record.answer],
    matchedOptions: entersHumanReview(record.answer) ? [record.answer] : [],
    capturedAt: record.answeredAt,
    reviewStatus: 'unreviewed',
  }
}

// ── The practitioner view ───────────────────────────────────────────────────

export interface PractitionerSafetyRow {
  item: number
  redFlag: string
  bodySystem: string
  /** Verbatim, as asked. */
  questionAsked: string
  answer: SafetyAnswer
  answeredAt: string | null
  surface: SafetySurface | null
  entersReview: boolean
  needsClarification: boolean
  /** True where nobody has resolved this either way. */
  outstanding: boolean
}

/**
 * What an authorised practitioner sees. Every universal rule appears, answered
 * or not — an unanswered safety question is information the practitioner needs,
 * and omitting it would let silence read as a No.
 *
 * Says nothing about severity, likelihood or what to do. The row is the
 * client's answer and the approved wording, nothing more.
 */
export function practitionerSafetyView(
  ctx: SafetyContext,
  answers: readonly SafetyAnswerRecord[],
): PractitionerSafetyRow[] {
  const byItem = new Map(answers.map((a) => [a.item, a]))
  return UNIVERSAL_SAFETY_ITEMS
    .map((i) => annexCatalogueItem(i))
    .filter((r): r is Annex1Rule => r !== undefined)
    .map((rule) => {
      const a = byItem.get(rule.item)
      const answer: SafetyAnswer = a?.answer ?? 'UNANSWERED'
      return {
        item: rule.item,
        redFlag: rule.redFlag,
        bodySystem: rule.bodySystem,
        questionAsked: a?.questionAsked ?? rule.clientQuestion,
        answer,
        answeredAt: a?.answeredAt ?? null,
        surface: a?.surface ?? null,
        entersReview: entersHumanReview(answer),
        needsClarification: answer === 'NOT_SURE',
        outstanding: isOutstanding(answer),
      }
    })
}

export const UNIVERSAL_SAFETY_SOURCE = {
  document: 'NI Intake V4 — Clinical Validation Reply',
  date: '2026-10-03',
  controls: ['CV03', 'CV06', 'CV07', 'CV11'],
  ruleContent: 'previously_clinically_validated',
  /** The layer adds placement, not clinical content. */
  placement: 'newly_proposed_requires_validation',
  validationPack: 'docs/clinical/annex1-link-validation-pack.md',
  totalApprovedRules: ANNEX_1_CATALOGUE.length,
  carriedHere: UNIVERSAL_SAFETY_ITEMS.length,
} as const
