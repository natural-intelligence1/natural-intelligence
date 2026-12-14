// ─── packages/db/src/safety/clientSafetyRecord.ts ───────────────────────────
// WHERE a client's safety answer is stored, and under what key.
//
// ── WHY THIS IS NOT IN THE APP ──────────────────────────────────────────────
//
// Two sides need the same answer to "what is this row?": the client page that
// writes it, and the practitioner view that reads it. A convention defined in
// one app and re-derived in the other is a convention until the day someone
// changes one of them.
//
// It also cannot live in the client page's actions file, because a
// "use server" module may export only async functions — Next refuses to build
// otherwise, which is how this came to be its own file.
//
// ── NO NEW PERSISTENCE ──────────────────────────────────────────────────────
//
// These answers go into `intake_answers`, through saveIntakeAnswer, under the
// policy that already lets a member manage their own. No new table, no new
// write path, and no migration: the client's own answers already had a home,
// and a safety answer is one of the client's own answers.

/**
 * The section the universal safety block writes to.
 *
 * The chaptered intake uses 0-8. These questions belong to no chapter — that
 * is the whole reason the universal layer exists — so filing them under a
 * body system would misreport where the answer came from. 99 keeps them
 * plainly separate, in the data as well as in the code.
 */
export const CLIENT_SAFETY_SECTION = 99

const PREFIX = 'safety.annex1.item-'

/** The question id for an Annex 1 item. Stable, and legible in the raw data. */
export const safetyQuestionId = (item: number): string => `${PREFIX}${item}`

/**
 * The Annex 1 item a stored question id refers to, or null.
 *
 * Returns null rather than NaN for anything that is not one of ours, so a
 * caller cannot accidentally treat an unrelated intake answer as a safety
 * answer by way of a number that looks plausible.
 */
export function safetyItemFromQuestionId(questionId: string): number | null {
  if (!questionId.startsWith(PREFIX)) return null
  const n = Number(questionId.slice(PREFIX.length))
  return Number.isInteger(n) && n > 0 ? n : null
}

/** What `answer` holds for one of these rows. */
export interface StoredClientSafetyAnswer {
  answer: string
  /** The approved question as it was asked, kept with the answer it answers. */
  questionAsked: string
  answeredAt: string
  surface: string
  annexItem: number
  entersReview: boolean
  needsPractitionerClarification: boolean
}
