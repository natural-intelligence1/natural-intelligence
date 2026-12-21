/**
 * The fresh, entirely fictional case for the synthetic walkthrough.
 *
 * WHY THIS EXISTS
 *
 * `is_test_data` records an intention, not a provenance. Every case in
 * Production carries it, including the one created on 8 November in which a real
 * person answered 27 real questions across three sessions. A designation applied
 * to a record after the fact does not make the information inside it fictional.
 *
 * `load_test_cast` tests exactly one thing before granting the cast care links
 * and case-team roles: `c.is_test_data`. It would therefore accept any of the
 * three existing cases. The only thing standing between the cast and a real
 * person's intake is the operator passing the right UUID — which is not a
 * control.
 *
 * So the walkthrough gets its own case, created fresh, and the cases that exist
 * today are named here as a deny-list rather than trusted to be avoided.
 *
 * NOTHING HERE IS WRITTEN TO PRODUCTION BY IMPORTING IT. These are definitions,
 * applied only by an explicit, authorised activation step.
 */

import type { CockpitRole, TeamSlot } from './adminCockpit'

/**
 * Cases that existed before the walkthrough was prepared. The cast must never be
 * loaded onto one of them: each is designated test, and no designation can
 * establish that what is inside it was invented.
 *
 * `37603918` is the known case — a real V1 Intake walkthrough, 3 sessions, 27
 * answers. The other two predate it and their provenance cannot be established
 * from the database either, which is the whole point: they are denied on the
 * same ground, not on a weaker one.
 */
export const CASES_DENIED_TO_THE_TEST_CAST: readonly string[] = [
  '37603918',  // 2026-11-08 — real person, real answers, 3 sessions
  '10d4456a',  // 2026-05-06 — provenance not establishable
  'cccccccc',  // 2026-05-11 — provenance not establishable
] as const

/**
 * True when a case id may receive the test cast.
 *
 * Fails CLOSED: an empty, malformed or unknown-shaped id is refused rather than
 * waved through, because the cost of a false negative is a re-run and the cost of
 * a false positive is a real person's intake being handed to four test accounts.
 */
export function mayReceiveTestCast(caseId: string | null | undefined): boolean {
  if (typeof caseId !== 'string') return false
  const id = caseId.trim().toLowerCase()
  if (id.length < 8) return false
  return !CASES_DENIED_TO_THE_TEST_CAST.some((denied) => id.startsWith(denied))
}

/** The reason a denied case is refused, for the audit record and the operator. */
export const DENIED_CASE_REFUSAL =
  'case_holds_unverified_provenance: this case predates the synthetic walkthrough ' +
  'and its contents cannot be shown to be fictional. Create a fresh case instead.'

export interface SyntheticIdentity {
  readonly slot: TeamSlot | 'client'
  readonly email: string
  readonly displayName: string
  readonly role: CockpitRole | 'member'
  readonly clinical: boolean
}

/**
 * The two identities the walkthrough needs that TEST_CAST does not carry.
 *
 * TEST_CAST covers case_taker, supervised, specialist and coach — four
 * practitioners. The twelve-step journey also needs someone to BE the client
 * (step 1, free account onboarding) and a qualified Lead to hold clinical
 * ownership and the signature (steps 5 and 9). Neither exists, and step 3 of the
 * 21 December instruction rules out borrowing an existing identity.
 *
 * These therefore need two further mailboxes beyond the four already requested.
 */
export const SYNTHETIC_CLIENT: SyntheticIdentity = {
  slot: 'client',
  email: 'ni-test-client@natural-intelligence.uk',
  displayName: 'NI Test — Client',
  role: 'member',
  clinical: false,
}

export const SYNTHETIC_LEAD: SyntheticIdentity = {
  slot: 'lead',
  email: 'ni-test-lead@natural-intelligence.uk',
  displayName: 'NI Test — Lead Practitioner',
  role: 'lead',
  clinical: true,
}

/**
 * The fictional clinical picture.
 *
 * Invented wholesale. It is deliberately ordinary: a plausible functional-medicine
 * presentation that exercises intake, synopsis, Protocol and DailyPath without
 * tripping an immediate-notice safety rule, so the journey can be walked end to
 * end. Proving the safety layer fires is a separate exercise against its own
 * fixtures, and mixing the two would mean neither is demonstrated cleanly.
 *
 * No part of this describes any real person. The name is not a real NI member,
 * the history is not drawn from any record, and the figures are chosen to be
 * unremarkable rather than realistic.
 */
export const SYNTHETIC_CASE_PICTURE = {
  primaryConcern: 'Low energy and bloating after meals, eighteen months',
  presentingSummary:
    'Fictional case. Thirty-four-year-old office worker reporting afternoon fatigue, '
    + 'abdominal bloating within an hour of eating, and disturbed sleep in the second '
    + 'half of the night. No red-flag features. No current medication.',
  primarySystem: 'digestive',
  arrivalEmotion: 'hopeful',
  // Enough to make the pipeline do real work, few enough to walk in one session.
  answers: [
    { questionId: 'energy_pattern',   answer: 'Worst mid-afternoon, better after walking' },
    { questionId: 'digestive_bloat',  answer: 'Within an hour of eating, most days' },
    { questionId: 'sleep_quality',    answer: 'Wakes around 3am, settles after 30 minutes' },
    { questionId: 'stress_load',      answer: 'Moderate; deadline-driven work' },
    { questionId: 'diet_pattern',     answer: 'Skips breakfast, large evening meal' },
    { questionId: 'bowel_regularity', answer: 'Every other day, no urgency' },
    { questionId: 'medication',       answer: 'None' },
    { questionId: 'red_flags',        answer: 'None reported' },
  ],
} as const

/**
 * The provenance statement that should accompany the case when it is created, so
 * that a later reader is not left inferring what `is_test_data` means — the
 * ambiguity this file exists to resolve.
 */
export const SYNTHETIC_CASE_PROVENANCE =
  'Created fresh for the authorised synthetic walkthrough. Every answer is '
  + 'invented. No part of this case derives from any real person, and it must not '
  + 'be merged with, or compared against, any case created before it.'
