// ─── apps/web/app/dashboard/safety/actions.ts ────────────────────────────────
// Recording a client's answer to an approved safety question.
//
// ── THE ORDER MATTERS MORE THAN ANYTHING ELSE IN THIS FILE ──────────────────
//
// The approved notice is computed and shown in the BROWSER, from approved
// content compiled into the bundle, BEFORE this action is called. It is not
// returned by this action, and it does not wait on it.
//
// That is deliberate, and it is the whole safety argument. Someone who has
// just reported crushing chest pain must read "call 999" whether or not their
// connection is up, whether or not consent is on file, and whether or not
// this write succeeds. Making the notice a response to a server call would
// put a network round trip between a person and an ambulance.
//
// So this action's only job is the RECORD. If it fails, the client has
// already seen the notice, and the page says plainly that the answer was not
// saved. The reverse — a saved answer with no notice shown — is the failure
// that must never happen, and the ordering is what prevents it.
//
// ── CV07: NOTHING HERE BLOCKS ───────────────────────────────────────────────
//
// "No rule pauses the intake, so the reviewer receives the full picture and
// the client is not left at a dead end." A refusal returns a reason the page
// can show; it never gates the rest of the block.

'use server'

import {
  createServerSupabaseClient,
  getOrCreateIntakeSession,
  saveIntakeAnswer,
  hasAllConsents,
  REQUIRED_INTAKE_CONSENTS,
} from '@natural-intelligence/db'
import {
  recordSafetyAnswer, isUniversalItem, SAFETY_ANSWERS, type SafetyAnswer,
  CLIENT_SAFETY_SECTION, safetyQuestionId,
} from '@natural-intelligence/db/safety'

export interface SaveSafetyAnswerResult {
  ok: boolean
  /** Shown to the client when the answer did not reach the record. */
  reason?: string
  entersReview?: boolean
}

export async function saveClientSafetyAnswer(
  item: number,
  answer: SafetyAnswer,
): Promise<SaveSafetyAnswerResult> {
  // Refuse anything that is not an approved rule of the universal set. A
  // body-system rule already has a home; writing it here would put the same
  // fact in two places.
  if (!isUniversalItem(item)) {
    return { ok: false, reason: 'That is not one of the safety questions on this page.' }
  }
  if (!SAFETY_ANSWERS.includes(answer)) {
    return { ok: false, reason: 'That is not an answer this question accepts.' }
  }
  // UNANSWERED is the absence of an answer. There is nothing to write, and
  // writing it would turn "not answered" into a recorded response.
  if (answer === 'UNANSWERED') {
    return { ok: false, reason: 'Nothing to record — that question has no answer yet.' }
  }

  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, reason: 'Please sign in again — your session has expired.' }

  if (!await hasAllConsents(supabase, user.id, REQUIRED_INTAKE_CONSENTS)) {
    // Consent governs the RECORD, never the notice. The client has already
    // read it by the time this runs.
    return { ok: false, reason: 'This answer was not saved, because your consent to hold health information is not yet in place.' }
  }

  // The approved outcome, derived by the domain layer. Recomputed here rather
  // than trusted from the browser: the client decides their ANSWER, not what
  // the answer means.
  let outcome
  try {
    outcome = recordSafetyAnswer({
      item, answer,
      at: new Date().toISOString(),
      surface: 'initial_health_form',
      reportedBy: user.id,
    })
  } catch {
    // Thrown only when no approved rule carries this item — so the catalogue
    // changed under a page the client still has open. Not their problem to
    // solve, and not something to guess our way around.
    return { ok: false, reason: 'That question is no longer part of the safety check. Please reload the page.' }
  }

  try {
    const session = await getOrCreateIntakeSession(supabase, user.id)
    await saveIntakeAnswer(supabase, {
      sessionId: session.id,
      memberId: user.id,
      questionId: safetyQuestionId(item),
      sectionNumber: CLIENT_SAFETY_SECTION,
      // The answer verbatim, and the question it answered. A bare "YES" in a
      // year's time, against a catalogue that has since been revised, would
      // be a fact with no question attached.
      value: {
        answer: outcome.record.answer,
        questionAsked: outcome.record.questionAsked,
        answeredAt: outcome.record.answeredAt,
        surface: outcome.record.surface,
        annexItem: item,
        entersReview: outcome.entersReview,
        needsPractitionerClarification: outcome.needsPractitionerClarification,
      },
      clinicalObjective: 'Annex 1 safety capture — reported for practitioner review',
    })
  } catch (e) {
    return {
      ok: false,
      reason: 'This answer was not saved. Please try again — and if it matters now, do not wait for us.',
      entersReview: outcome.entersReview,
    }
  }

  return { ok: true, entersReview: outcome.entersReview }
}
