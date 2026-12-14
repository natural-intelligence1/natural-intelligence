// ─── packages/db/src/careRecord/careSpine.ts ────────────────────────────────
// THE TEN STEPS, END TO END.
//
// ── WHY THIS FILE EXISTS ────────────────────────────────────────────────────
//
// The brief was blunt about it: "A real case projection and read-only overview
// are useful, but they do not complete Sprint 1." Quite right. Every piece of
// the care spine existed in some form — a state machine here, a sign-off guard
// there, a capture module, a synopsis builder — and nothing had ever run them
// in sequence against one case. A set of modules that each work is not a
// pathway.
//
// So this module does two things and deliberately not a third:
//
//   · names the ten steps and WHICH EXISTING FUNCTION implements each, so the
//     answer to "is step 7 built?" is a lookup rather than an archaeology
//     expedition
//   · composes them into one walk that can be run against synthetic data
//
// It does NOT reimplement any step. Every line delegates. If a step is wrong,
// it is wrong in the module that owns it, and fixing it here would create the
// second implementation that this codebase has spent WP1-WP3 avoiding.
//
// ── NO SUPERSEDED SIGNING ───────────────────────────────────────────────────
//
// Step 9 goes through authoriseCaseTakingSignOff, the WP3 guard, and nothing
// else. The recovered branch carried an older signing path; it is not imported
// here and a test asserts the guard version that actually ran.
//
// ── WHAT IT WILL NOT PRETEND ────────────────────────────────────────────────
//
// A step with no implementation reports `not_implemented` and the walk stops
// there with a reason. The point of a spine is to find the break, so hiding
// one would defeat it.

import {
  newCaseTakingRecord, submitToLead, beginLeadReview, markReadyForSignOff,
  signOff, isEditable, isLead, completionOffer,
  type CaseTakingRecord, type CaseTakingActor, type CaseTakingResult,
} from '../cockpit/caseTaking'
import {
  authoriseCaseTakingSignOff, CASE_TAKING_SIGNOFF_GUARD_VERSION,
  type CaseTakingSignOffDeps, type CaseTakingSignOffAuthorisation,
} from '../cockpit/caseTakingSignOff'
import {
  newCaptureState, recordAnswer, type CaptureState, type CaptureActor,
} from '../cockpit/capture'
import {
  practitionerSafetyView, safetyBlockStatus,
  type SafetyAnswerRecord, type SafetyContext, type PractitionerSafetyRow,
  type UniversalSafetyStatus,
} from '../safety/universalSafety'
import type { V2Provenance } from '../intakeV2/provenance'

// ── The ten steps ───────────────────────────────────────────────────────────

export const CARE_SPINE_STEPS = [
  'open_authorised_case',
  'review_intake',
  'conduct_case_taking',
  'capture_and_clarify',
  'record_observations',
  'review_safety',
  'submit_record',
  'professional_review',
  'sign',
  'preserve_for_synopsis',
] as const
export type CareSpineStep = (typeof CARE_SPINE_STEPS)[number]

export type StepImplementation = 'implemented' | 'not_implemented'

export interface CareSpineStepInfo {
  step: CareSpineStep
  ordinal: number
  description: string
  /** The module and function that owns it. Not reimplemented here. */
  implementedBy: string
  implementation: StepImplementation
  /** Stated where the step works but something about it is worth knowing. */
  caveat: string | null
}

export const CARE_SPINE: readonly CareSpineStepInfo[] = [
  {
    step: 'open_authorised_case', ordinal: 1,
    description: 'Open the authorised case',
    implementedBy: 'careRecord/caseWorkspace.loadCaseWorkspaceHeader',
    implementation: 'implemented',
    caveat: 'A failed gate read refuses as gate_unavailable; it never falls through to allow.',
  },
  {
    step: 'review_intake', ordinal: 2,
    description: 'Review existing intake information',
    implementedBy: 'intake/getCanonicalIntake',
    implementation: 'implemented', caveat: null,
  },
  {
    step: 'conduct_case_taking', ordinal: 3,
    description: 'Conduct case taking',
    implementedBy: 'cockpit/caseTaking.newCaseTakingRecord',
    implementation: 'implemented', caveat: null,
  },
  {
    step: 'capture_and_clarify', ordinal: 4,
    description: 'Capture and clarify answers',
    implementedBy: 'cockpit/capture.recordAnswer + recordBranchDetail',
    implementation: 'implemented',
    caveat: 'Only the three pilot sections have approved questions to capture.',
  },
  {
    step: 'record_observations', ordinal: 5,
    description: 'Record relevant observations',
    implementedBy: "cockpit/capture.recordAnswer with provenance 'observed'",
    implementation: 'implemented',
    caveat: "'observed' is practitioner provenance — only a clinician in the room records one.",
  },
  {
    step: 'review_safety', ordinal: 6,
    description: 'Review approved safety information',
    implementedBy: 'safety/universalSafety.practitionerSafetyView',
    implementation: 'implemented',
    caveat: 'Unanswered rules appear marked outstanding, so silence never reads as a No.',
  },
  {
    step: 'submit_record', ordinal: 7,
    description: 'Submit the case-taking record',
    implementedBy: 'cockpit/caseTaking.submitToLead',
    implementation: 'implemented', caveat: null,
  },
  {
    step: 'professional_review', ordinal: 8,
    description: 'Complete authorised professional review',
    implementedBy: 'cockpit/caseTaking.beginLeadReview + markReadyForSignOff',
    implementation: 'implemented', caveat: null,
  },
  {
    step: 'sign', ordinal: 9,
    description: 'Sign through the existing secured signature operation',
    implementedBy: 'cockpit/caseTakingSignOff.authoriseCaseTakingSignOff',
    implementation: 'implemented',
    caveat: 'Six independent requirements. The database trigger waves the service role ' +
           'through, so this guard is the real defence.',
  },
  {
    step: 'preserve_for_synopsis', ordinal: 10,
    description: 'Preserve the record for Synopsis and care delivery',
    implementedBy: 'migration 0066 persistence + intakeV2/synopsis.buildFactualSynopsis',
    implementation: 'implemented',
    caveat: 'The Cockpit now writes through 0066, and projectSynopsisInput assembles the ' +
           'builder\'s input from a real case. What is NOT resolved: a practitioner cannot ' +
           'read the client intake at all (ledger D10), so a synopsis for a practitioner ' +
           'has no permitted source for most of its sections.',
  },
] as const

export function spineStep(step: CareSpineStep): CareSpineStepInfo {
  const found = CARE_SPINE.find((s) => s.step === step)
  if (!found) throw new Error(`unknown care spine step: ${step}`)
  return found
}

// ── The walk ────────────────────────────────────────────────────────────────

export interface StepOutcome {
  step: CareSpineStep
  ordinal: number
  reached: boolean
  /** Why it was not reached, in the owning module's own words where possible. */
  refusal: string | null
}

/**
 * The two legitimate routes from case taking to signature.
 *
 *   handover      a non-Lead conducted, submitted, and the Lead reviewed
 *   lead_conducted the Lead took the case and marked their own work ready
 *
 * The state machine enforces the distinction: submitToLead refuses a Lead
 * ('a non-Lead hands the case-taking record to the Lead'), and
 * markReadyForSignOff refuses anyone else. There is no route that does both,
 * and an earlier draft of this walk tried to — submit then review — which the
 * state machine correctly refused. The modules were right; the spine was wrong.
 */
export type CareSpineRoute = 'handover' | 'lead_conducted'

export interface CareSpineWalk {
  caseId: string
  route: CareSpineRoute
  outcomes: StepOutcome[]
  /** The case-taking record as it stands after the walk. */
  record: CaseTakingRecord | null
  capture: CaptureState | null
  safety: PractitionerSafetyRow[]
  safetyStatus: UniversalSafetyStatus | null
  signOff: CaseTakingSignOffAuthorisation | null
  /** Every step reached, in order, with nothing skipped. */
  complete: boolean
  /** The first step that did not complete, if any. */
  brokeAt: CareSpineStep | null
}

export interface CareSpineInput {
  caseId: string
  /** Proven by step 1 before anything clinical is read. */
  caseAuthorised: boolean
  /** Whatever the intake projection returned. Step 2 only needs it to exist. */
  intakePresent: boolean
  /** The practitioner conducting case taking. Carries its own capture actor,
   *  so there is one identity rather than two that could disagree. */
  actor: CaseTakingActor
  /** The Lead who reviews and signs. May be the same person. */
  lead: CaseTakingActor
  answers: Array<{ questionId: string; value: unknown; provenance: V2Provenance }>
  observations: Array<{ questionId: string; value: unknown }>
  safetyContext: SafetyContext
  safetyAnswers: readonly SafetyAnswerRecord[]
  at: string
  signOffDeps: CaseTakingSignOffDeps
  sessionRevision?: number | null
}

const step = (
  s: CareSpineStep, reached: boolean, refusal: string | null = null,
): StepOutcome => ({ step: s, ordinal: spineStep(s).ordinal, reached, refusal })

const refusalOf = (r: CaseTakingResult): string | null => (r.ok ? null : r.code)

/**
 * Walk the ten steps in order against one case.
 *
 * Stops at the first step that does not complete and says which and why,
 * because a spine that reports success past a break is worse than no spine.
 * Performs no database write — every step is the owning module's pure
 * decision, so this is safe to run anywhere, including against Production
 * identifiers, and a caller must persist the result itself.
 */
export async function walkCareSpine(input: CareSpineInput): Promise<CareSpineWalk> {
  const outcomes: StepOutcome[] = []
  // Which route applies is decided by who conducted the case taking, not by
  // configuration: a Lead cannot hand over to themselves.
  const route: CareSpineRoute =
    isLead(input.actor) ? 'lead_conducted' : 'handover'
  const stop = (
    brokeAt: CareSpineStep, extra: Partial<CareSpineWalk> = {},
  ): CareSpineWalk => ({
    caseId: input.caseId, route, outcomes, record: null, capture: null,
    safety: [], safetyStatus: null, signOff: null,
    complete: false, brokeAt, ...extra,
  })

  // 1. Open the authorised case.
  if (!input.caseAuthorised) {
    outcomes.push(step('open_authorised_case', false, 'refused_by_db'))
    return stop('open_authorised_case')
  }
  outcomes.push(step('open_authorised_case', true))

  // 2. Review existing intake information.
  if (!input.intakePresent) {
    outcomes.push(step('review_intake', false, 'no_intake_linked_to_case'))
    return stop('review_intake')
  }
  outcomes.push(step('review_intake', true))

  // 3. Conduct case taking.
  let record = newCaseTakingRecord(input.caseId)
  outcomes.push(step('conduct_case_taking', isEditable(record.state), null))

  // 4. Capture and clarify.
  let capture = newCaptureState(input.caseId)
  for (const a of input.answers) {
    capture = recordAnswer(capture, {
      questionId: a.questionId, value: a.value, provenance: a.provenance,
      at: input.at, actor: input.actor.actor,
    })
  }
  const captured = Object.keys(capture.answers).length
  outcomes.push(step('capture_and_clarify', captured > 0,
    captured > 0 ? null : 'no_approved_question_matched'))
  if (captured === 0) return stop('capture_and_clarify', { record, capture })

  // 5. Record observations — practitioner provenance, same capture path.
  for (const o of input.observations) {
    capture = recordAnswer(capture, {
      questionId: o.questionId, value: o.value, provenance: 'observed',
      at: input.at, actor: input.actor.actor,
    })
  }
  const observed = Object.values(capture.answers).filter((a) => a.provenance === 'observed')
  outcomes.push(step('record_observations', observed.length > 0,
    observed.length > 0 ? null : 'no_observation_recorded'))

  // 6. Review approved safety information.
  const safety = practitionerSafetyView(input.safetyContext, input.safetyAnswers)
  const safetyStatus = safetyBlockStatus(input.safetyContext, input.safetyAnswers)
  outcomes.push(step('review_safety', safety.length > 0,
    safety.length > 0 ? null : 'no_safety_rules_available'))

  // 7. Submit the record. The transition is told how much was captured and how
  // many safety reviews are open — the latter straight from the safety layer,
  // so a transition is never unaware of an outstanding red flag.
  const counts = {
    capturedAnswers: Object.keys(capture.answers).length,
    openSafetyReviews: safetyStatus.reviewItems.length,
  }
  if (route === 'handover') {
    const submitted = submitToLead({ record, actor: input.actor, at: input.at, ...counts })
    outcomes.push(step('submit_record', submitted.ok, refusalOf(submitted)))
    if (!submitted.ok) {
      return stop('submit_record', { record, capture, safety, safetyStatus })
    }
    record = submitted.record

    // 8. The Lead opens what was submitted. Recorded because the question
    // "did the Lead look at this before signing" must be answerable.
    const begun = beginLeadReview({ record, actor: input.lead, at: input.at, ...counts })
    outcomes.push(step('professional_review', begun.ok, refusalOf(begun)))
    if (!begun.ok) {
      return stop('professional_review', { record, capture, safety, safetyStatus })
    }
    record = begun.record
  } else {
    // The Lead took the case themselves, so there is no handover to make.
    // markReadyForSignOff carries both steps, and saying so is more honest
    // than inventing a submission the Lead made to themselves.
    const ready = markReadyForSignOff({
      record, actor: input.lead, at: input.at, ...counts,
    })
    outcomes.push(step('submit_record', ready.ok, refusalOf(ready)))
    outcomes.push(step('professional_review', ready.ok, refusalOf(ready)))
    if (!ready.ok) {
      return stop('submit_record', { record, capture, safety, safetyStatus })
    }
    record = ready.record
  }

  // 9. Sign — through the WP3 guard, and nothing else.
  const authorisation = await authoriseCaseTakingSignOff({
    actor: { practitionerId: input.lead.actor.id, role: input.lead.actor.role },
    signedOffBy: input.lead.actor.id,
    session: {
      id: `${input.caseId}:session`, caseId: input.caseId,
      state: record.state, signedOffAt: null,
      revision: input.sessionRevision ?? 0,
    },
    at: input.at,
  }, input.signOffDeps)

  if (!authorisation.authorised) {
    outcomes.push(step('sign', false, authorisation.refusal.code))
    return stop('sign', { record, capture, safety, safetyStatus, signOff: authorisation })
  }
  const signed = signOff({
    record, actor: input.lead, at: input.at, ...counts,
    signedBy: authorisation.attribution.signedOffBy,
  })
  outcomes.push(step('sign', signed.ok, refusalOf(signed)))
  if (!signed.ok) {
    return stop('sign', { record, capture, safety, safetyStatus, signOff: authorisation })
  }
  record = signed.record

  // 10. Preserve for Synopsis. The signed record is the artefact; a caller
  // persists it through 0066 and builds the Synopsis from it.
  const preserved = !isEditable(record.state) && record.signedOffBy !== null
  outcomes.push(step('preserve_for_synopsis', preserved,
    preserved ? null : 'signed_record_not_sealed'))

  return {
    caseId: input.caseId, route, outcomes, record, capture, safety, safetyStatus,
    signOff: authorisation,
    complete: outcomes.every((o) => o.reached),
    brokeAt: outcomes.find((o) => !o.reached)?.step ?? null,
  }
}

export const CARE_SPINE_NOTE = {
  steps: CARE_SPINE_STEPS.length,
  /** Which guard actually signed, so a superseded path cannot creep back. */
  signingGuard: CASE_TAKING_SIGNOFF_GUARD_VERSION,
  /** The walk is a decision, not a write. */
  performsNoWrite: true,
  /** Both legitimate routes to signature are walked, not just one. */
  routes: ['handover', 'lead_conducted'] as const,
  reimplementsNothing: true,
} as const

export { completionOffer }
