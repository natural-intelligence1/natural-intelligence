// ─── packages/db/src/safety/notices.ts ──────────────────────────────────────
// THE APPROVED CLIENT-FACING SAFETY NOTICES. Content only, no logic.
//
//   NI Intake V4 — Clinical Validation Reply, 3 October 2026
//   CV06 — Client-facing safety notices / review-status wording — AMENDED
//   CV07 — Pause vs continue per safety rule — AMENDED
//   Clinical validation: CLOSED — APPROVED WITH AMENDMENTS
//
// ── WHY THIS IS A FILE OF ITS OWN ───────────────────────────────────────────
//
// This is the wording a client sees at the moment they report something that
// might be an emergency. It is the highest-consequence copy in NI, and it has
// been through clinical validation. It is reproduced VERBATIM and it is not
// assembled, templated, personalised or paraphrased anywhere.
//
// Separating it from the layer that shows it means the content can be checked
// against the source document by reading one short file.
//
// ── WHAT CV07 SETTLES, AND IT IS NOT WHAT YOU WOULD GUESS ───────────────────
//
// "No rule pauses the intake, so the reviewer receives the full picture and
// the client is not left at a dead end."
//
// So a red flag does NOT stop the client. The instinct to halt someone who
// has just reported chest pain is wrong twice over: a halted intake gives the
// reviewer less to work with, and it leaves a worried person staring at a
// blocked form. The notice does the work instead — immediately, at the point
// of answer, telling them to call 999 rather than wait for NI.
//
// ── THE BANNED WORDS ARE PART OF THE APPROVAL ───────────────────────────────
//
// CV06 ends: 'Never use "flagged", "urgent", "we'll call you", a
// response-time promise, or reassurance such as "nothing to worry about".'
//
// Each one is a specific harm. "Flagged" and "urgent" imply NI has assessed
// severity, which no software here does. "We'll call you" and any response
// time are promises NI has not made and might not keep, and someone waiting
// for a call is someone not calling 999. Reassurance is a clinical judgement
// nobody has made.
//
// BANNED_NOTICE_PHRASES exists so that rule is testable rather than
// remembered, and notices.test.ts applies it to every string here.

/** Which approved notice a rule shows. Annex 1 names the variant per rule. */
export type SafetyNoticeVariant =
  /** CV06(a) — the general notice. */
  | 'a'
  /** CV06(b) — mental health. Shown immediately, whatever Annex 1's timing. */
  | 'b'
  /** CV06(c) — eating (CV11). */
  | 'c'

/** CV06(a) General notice. VERBATIM. */
export const NOTICE_A_GENERAL =
  'Thank you for telling us. Your answer has been marked for review by a qualified ' +
  'practitioner. This is not a diagnosis. Answers are not watched in real time, so ' +
  'please don’t wait for us if you are worried. If this is happening now and feels ' +
  'severe or is getting worse, call 999 or go to A&E. For urgent advice, call NHS 111. ' +
  'Otherwise, please speak to your GP.'

/** CV06(b) Mental-health notice. VERBATIM. */
export const NOTICE_B_MENTAL_HEALTH =
  'Thank you for telling us — that can be hard to share. A qualified practitioner will ' +
  'review your answer. Our team doesn’t see answers in real time. If you feel you might ' +
  'act on these thoughts, or are in danger now, call 999 or go to A&E. You can talk to ' +
  'Samaritans any time, free, on 116 123. In England, call NHS 111 and choose the mental ' +
  'health option. If you’d rather text, text SHOUT to 85258.'

/** CV06(c) Eating notice (CV11). VERBATIM. */
export const NOTICE_C_EATING =
  'If you’d like support with eating, Beat’s helpline is 0808 801 0677.'

export const SAFETY_NOTICES: Record<SafetyNoticeVariant, string> = {
  a: NOTICE_A_GENERAL,
  b: NOTICE_B_MENTAL_HEALTH,
  c: NOTICE_C_EATING,
}

/**
 * CV06's prohibition, as data. Matched case-insensitively as substrings.
 *
 * These are phrases NI must never put in front of a client in a safety
 * context — not a style preference but part of what was approved.
 */
export const BANNED_NOTICE_PHRASES: readonly string[] = [
  'flagged',
  'urgent',           // "urgent advice" is permitted inside the approved text;
                      // see notices.test.ts for how the approved strings are
                      // exempted and why only NEW copy is checked.
  'we’ll call you',
  "we'll call you",
  'we will call you',
  'nothing to worry about',
]

/** Phrases that are a response-time promise. CV06 forbids any of them. */
export const BANNED_RESPONSE_TIME_PATTERNS: readonly RegExp[] = [
  /within \d+\s*(hour|day|minute|working day)/i,
  /we (will|’ll|'ll) (get back|respond|be in touch)/i,
  /you (will|’ll|'ll) hear from us/i,
]

/** CV07: when the notice is shown. */
export const NOTICE_TIMING = {
  /** At the point of answer, for the acute presentations Annex 1 marks "Now". */
  now: 'at the point of answer',
  /** Once, at the end of the intake, for everything else. */
  end: 'once, at the end of the intake',
} as const

/**
 * CV07, verbatim, on whether a rule may interrupt the client.
 * Quoted rather than paraphrased because the layer's central structural
 * guarantee is built on it.
 */
export const CV07_NO_PAUSE =
  'No rule pauses the intake, so the reviewer receives the full picture and the client ' +
  'is not left at a dead end.'

/**
 * CV07's review service level. Recorded as approved fact, and deliberately
 * NOT shown to a client — stating it to them would be the response-time
 * promise CV06 forbids.
 */
export const REVIEW_SERVICE_LEVEL = {
  /** Mental-health and "Now" items. */
  immediate: 'reviewed within 1 working day by the named reviewer',
  /** All other red flags. */
  standard: 'reviewed before the consultation',
  clientFacing: false,
} as const

/** CV07: mental-health items also offer this. Approved wording. */
export const MENTAL_HEALTH_SAVE_AND_CONTINUE = 'Save and continue later'

export const SAFETY_NOTICE_SOURCE = {
  document: 'NI Intake V4 — Clinical Validation Reply',
  date: '2026-10-03',
  controls: ['CV06', 'CV07', 'CV11'],
  validationStatus: 'CLOSED — APPROVED WITH AMENDMENTS',
  classification: 'previously_clinically_validated',
} as const
