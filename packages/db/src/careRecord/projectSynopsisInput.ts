// ─── packages/db/src/careRecord/projectSynopsisInput.ts ─────────────────────
// What a REAL case can actually supply to buildFactualSynopsis.
//
// ── THE PROBLEM THIS SOLVES, AND THE ONE IT REFUSES TO ──────────────────────
//
// buildFactualSynopsis is complete, pure and tested, and nothing has ever
// called it with real data. Its input is shaped for Intake V2: ConcernCards
// with sourced facts, InfluenceRecords, clarifications. Tree Khan's case —
// the only real case there is — came through Intake V1, which records flat
// answers to named questions and none of that structure.
//
// So there are two different jobs here, and only one of them is a projection:
//
//   TRANSCRIPTION — the client answered `current_supplements` with
//   ["Vitamin D 2000IU", ...]. Putting that in `medicines` with
//   client_reported provenance states what they said, in the field for what
//   they said. That is this module's job.
//
//   CLINICAL MAPPING — deciding that a given symptom belongs to a given
//   imbalance, or that two answers describe one concern. That is the question
//   graph, it is not authored in structured form, and inventing it here would
//   put NI's guesses into a practitioner's reading under the heading of the
//   client's own account. This module does NOT do it.
//
// Where V1 has no source for a field, the field is EMPTY and this module says
// why. buildFactualSynopsis then renders that section's own empty state, and
// the caller can tell the practitioner the difference between:
//
//   "the client reported nothing here"   and
//   "this intake version never asked"
//
// Conflating those two is the same error as reading an unanswered red flag as
// a No, one surface along. See CV03, and safety/universalSafety.ts.

import type { SynopsisInput } from '../intakeV2/synopsis'
import type { V2SourcedFact, V2Provenance } from '../intakeV2/provenance'

// ── What V1 can and cannot fill ─────────────────────────────────────────────

export const SYNOPSIS_INPUT_FIELDS = [
  'concerns', 'influences', 'safetyItems', 'clarifications', 'medicines',
  'evidence', 'streamsUnderConsideration', 'timeline', 'updates', 'snapshot',
] as const
export type SynopsisInputField = (typeof SYNOPSIS_INPUT_FIELDS)[number]

export type FieldSource =
  /** V1 holds an answer that maps to this field by transcription. */
  | 'intake_v1'
  /** The client's own safety answers. */
  | 'safety_block'
  /** No V1 question corresponds. Empty, and reported as uncollected. */
  | 'not_collected_by_intake_v1'
  /** A V1 question exists but it was not answered. Empty, and reported so. */
  | 'asked_but_unanswered'

export interface FieldProvenanceNote {
  field: SynopsisInputField
  source: FieldSource
  /** Shown to the practitioner. Plain, and specific about which it is. */
  note: string
}

/**
 * Which V1 questions feed which field. Transcription only.
 *
 * Every id here was read from the live `intake_answers` table rather than from
 * a question bank, because the bank and the data have diverged before.
 */
export const V1_SOURCES = {
  medicines: ['current_medications', 'current_supplements'],
  timeline: ['timeline_last_well', 'timeline_trigger'],
  /**
   * The client's own statement of what they most want to understand. It is
   * the ONLY V1 answer that can stand as a presenting concern without NI
   * choosing one, so when it is blank there is no concern card at all.
   */
  concern: ['most_want_to_understand'],
  goals: ['health_goals', 'best_self_recovery_goal'],
} as const

// ── Input ───────────────────────────────────────────────────────────────────

export interface CanonicalAnswerLike {
  questionId: string
  /** The canonical value, after later sittings have superseded earlier ones. */
  value: unknown
  answeredAt: string | null
  /** Values from superseded sittings, if any. Surfaced, never dropped. */
  superseded?: { value: unknown; answeredAt: string | null }[]
}

export interface SafetyAnswerLike {
  item: number
  answer: string
  questionAsked: string
  answeredAt: string
}

export interface ProjectSynopsisArgs {
  answers: readonly CanonicalAnswerLike[]
  safetyAnswers: readonly SafetyAnswerLike[]
  generatedAt: string
  lastReviewAt?: string | null
}

export interface SynopsisProjection {
  input: SynopsisInput
  /** Why each field holds what it holds. The honest part. */
  provenance: FieldProvenanceNote[]
  /** Questions answered differently in different sittings. */
  conflicts: {
    questionId: string
    canonical: string
    superseded: string[]
  }[]
}

// ── Helpers ─────────────────────────────────────────────────────────────────

const fact = <T,>(value: T, at: string | null, provenance: V2Provenance = 'client_reported'): V2SourcedFact<T> => ({
  value, provenance, ...(at ? { capturedAt: at } : {}),
}) as V2SourcedFact<T>

/** A V1 answer as text. Arrays become one entry per element, not a joined blob. */
function asList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).map((s) => s.trim()).filter(Boolean)
  if (typeof value === 'string') { const t = value.trim(); return t ? [t] : [] }
  if (value === null || value === undefined) return []
  return [String(value)]
}

const find = (answers: readonly CanonicalAnswerLike[], id: string) =>
  answers.find((a) => a.questionId === id)

// ── The projection ──────────────────────────────────────────────────────────

export function projectSynopsisInput(args: ProjectSynopsisArgs): SynopsisProjection {
  const { answers, safetyAnswers, generatedAt } = args
  const provenance: FieldProvenanceNote[] = []
  const note = (field: SynopsisInputField, source: FieldSource, text: string) =>
    provenance.push({ field, source, note: text })

  // ── medicines ─────────────────────────────────────────────────────────────
  const medicines: SynopsisInput['medicines'] = []
  for (const id of V1_SOURCES.medicines) {
    const a = find(answers, id)
    for (const name of asList(a?.value)) {
      // "None" is an ANSWER, and a useful one — it is the client stating they
      // take nothing, which is not the same as the question being unasked.
      medicines.push({
        name: fact(name, a?.answeredAt ?? null),
        detail: id === 'current_supplements' ? 'Supplement' : 'Medication',
      })
    }
  }
  note('medicines',
    medicines.length ? 'intake_v1' : 'asked_but_unanswered',
    medicines.length
      ? `From the client's own answers to ${V1_SOURCES.medicines.join(' and ')}.`
      : 'The intake asked about medicines and supplements; the client has not answered yet.')

  // ── timeline ──────────────────────────────────────────────────────────────
  // V1's timeline answers are DURATIONS and descriptions ("1_3_years",
  // "Covid"), not dates. They are placed in order of when they were
  // ANSWERED, and the summary says what the client said. No date is inferred
  // from a duration: "over 5 years" is not a point on a calendar, and turning
  // it into one would be NI inventing a fact with a timestamp on it.
  const timeline: SynopsisInput['timeline'] = []
  for (const id of V1_SOURCES.timeline) {
    const a = find(answers, id)
    for (const value of asList(a?.value)) {
      timeline.push({
        id: `v1:${id}`,
        at: a?.answeredAt ?? generatedAt,
        summary: fact(`${id === 'timeline_last_well' ? 'Last felt well' : 'What changed'}: ${value}`,
          a?.answeredAt ?? null),
      })
    }
  }
  note('timeline',
    timeline.length ? 'intake_v1' : 'asked_but_unanswered',
    timeline.length
      ? 'From the client\'s answers about when they last felt well and what changed. These are durations and descriptions, not dates — nothing here is a calendar event.'
      : 'The intake asked when the client last felt well; they have not answered yet.')

  // ── safety ────────────────────────────────────────────────────────────────
  // Only answers that entered review. A No is a recorded negative finding and
  // belongs in the record, but it is not an item awaiting a human.
  const safetyItems: SynopsisInput['safetyItems'] = safetyAnswers
    .filter((s) => s.answer === 'YES' || s.answer === 'NOT_SURE')
    .map((s) => ({
      id: `annex1:${s.item}`,
      questionLabel: s.questionAsked,
      matchedOptions: [s.answer === 'NOT_SURE' ? 'Not sure' : 'Yes'],
      capturedAt: s.answeredAt || null,
      reviewStatus: 'unreviewed',
    }))
  note('safetyItems',
    safetyAnswers.length ? 'safety_block' : 'asked_but_unanswered',
    safetyAnswers.length
      ? `${safetyItems.length} of ${safetyAnswers.length} answered safety questions need a human look. A "No" is recorded but is not listed here.`
      : 'The client has not answered the safety questions yet. Nothing here may be read as a negative finding.')

  // ── concerns ──────────────────────────────────────────────────────────────
  // At most ONE, and only from the client's own words. V1 has no concern
  // structure, so NI either transcribes what the client wrote in answer to
  // "what do you most want to understand" or records that there is nothing to
  // transcribe. Choosing a concern from their symptom answers would be NI
  // deciding what the client is here for.
  const concerns: SynopsisInput['concerns'] = []
  const stated = find(answers, V1_SOURCES.concern[0])
  const statedText = asList(stated?.value)[0]
  if (statedText) {
    const goal = V1_SOURCES.goals.map((id) => asList(find(answers, id)?.value)[0]).find(Boolean)
    concerns.push({
      id: 'v1:most_want_to_understand',
      label: fact(statedText, stated?.answeredAt ?? null),
      ownWords: fact(statedText, stated?.answeredAt ?? null),
      ...(goal ? { desiredImprovement: fact(goal, null) } : {}),
    } as SynopsisInput['concerns'][number])
    note('concerns', 'intake_v1',
      'The client\'s own answer to what they most want to understand, transcribed. NI has not grouped their symptoms into concerns — that mapping is not authored.')
  } else {
    note('concerns', 'asked_but_unanswered',
      'The client was asked what they most want to understand and left it blank. NI will not choose a presenting concern on their behalf, so this is empty rather than inferred.')
  }

  // ── the fields V1 simply does not have ────────────────────────────────────
  note('influences', 'not_collected_by_intake_v1',
    'Intake V1 records no protective or aggravating influences as structured facts. Empty here means never asked, not nothing to report.')
  note('clarifications', 'not_collected_by_intake_v1',
    'Clarification items are a V2 structure. V1 has none.')
  note('evidence', 'not_collected_by_intake_v1',
    'Documents and laboratory reports are not linked to the case record yet.')
  note('streamsUnderConsideration', 'not_collected_by_intake_v1',
    'V1 records which systems were reviewed, but not as client-indicated streams. Omitted rather than reinterpreted.')
  note('updates', 'not_collected_by_intake_v1',
    'Dated updates arrive with follow-up, which this case has not reached.')
  note('snapshot', 'not_collected_by_intake_v1',
    'No V2 case snapshot exists for a V1 case.')

  // ── conflicting answers ───────────────────────────────────────────────────
  // Two sittings answering the same question differently. getCanonicalIntake
  // resolves which one is current; the practitioner should still be told the
  // other exists, because "last well: 1-3 years" and "over 5 years" are not a
  // revision of the same statement, they are two different statements.
  const conflicts = answers
    .filter((a) => (a.superseded?.length ?? 0) > 0)
    .map((a) => ({
      questionId: a.questionId,
      canonical: asList(a.value).join(', ') || '—',
      superseded: (a.superseded ?? []).map((s) => asList(s.value).join(', ') || '—'),
    }))
    .filter((c) => c.superseded.some((s) => s !== c.canonical))

  return {
    input: {
      concerns, influences: [], safetyItems, clarifications: [],
      medicines, evidence: [], streamsUnderConsideration: [],
      timeline, updates: [],
      lastReviewAt: args.lastReviewAt ?? null,
      generatedAt,
    },
    provenance,
    conflicts,
  }
}

export const SYNOPSIS_PROJECTION_NOTE = {
  what: 'Assembles buildFactualSynopsis input from a real Intake V1 case.',
  transcribes: 'medicines, timeline, safety items, and one concern where the client stated it',
  refuses: 'grouping symptoms into concerns, inferring dates from durations, or filling a V2 structure V1 never collected',
  states: 'for every field, whether it is empty because nobody answered or because the question was never asked',
} as const
