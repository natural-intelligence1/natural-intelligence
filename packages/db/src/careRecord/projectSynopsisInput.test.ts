// ─── projectSynopsisInput.test.ts ───────────────────────────────────────────
// The property worth testing here is not what the projection PRODUCES. It is
// what it refuses to produce, and whether it tells the truth about why a
// field is empty.

import { describe, it, expect } from 'vitest'
import {
  projectSynopsisInput, V1_SOURCES, type CanonicalAnswerLike,
} from './projectSynopsisInput'
import { buildFactualSynopsis } from '../intakeV2/synopsis'

const AT = '2026-12-14T09:00:00.000Z'
const NOW = '2026-12-14T10:00:00.000Z'

const answer = (questionId: string, value: unknown, superseded?: unknown[]): CanonicalAnswerLike => ({
  questionId, value, answeredAt: AT,
  ...(superseded ? { superseded: superseded.map((v) => ({ value: v, answeredAt: AT })) } : {}),
})

const project = (answers: CanonicalAnswerLike[], safety: Parameters<typeof projectSynopsisInput>[0]['safetyAnswers'] = []) =>
  projectSynopsisInput({ answers, safetyAnswers: safety, generatedAt: NOW })

const noteFor = (p: ReturnType<typeof project>, field: string) =>
  p.provenance.find((n) => n.field === field)!

describe('transcription — what V1 genuinely supplies', () => {
  it('lists each medicine and supplement separately', () => {
    const p = project([
      answer('current_medications', 'None'),
      answer('current_supplements', ['Vitamin D 2000IU', 'Magnesium glycinate 300mg', 'Iron']),
    ])
    expect(p.input.medicines.map((m) => m.name.value))
      .toEqual(['None', 'Vitamin D 2000IU', 'Magnesium glycinate 300mg', 'Iron'])
    // An array is four facts, not one comma-joined blob.
    expect(p.input.medicines).toHaveLength(4)
    expect(p.input.medicines.every((m) => m.name.provenance === 'client_reported')).toBe(true)
  })

  it('treats "None" as an answer, not an absence', () => {
    const p = project([answer('current_medications', 'None')])
    expect(p.input.medicines).toHaveLength(1)
    // The client stating they take nothing is information. Dropping it would
    // leave the practitioner unable to tell it from an unasked question.
    expect(noteFor(p, 'medicines').source).toBe('intake_v1')
  })

  it('infers no date from a duration', () => {
    const p = project([answer('timeline_last_well', 'over_5_years')])
    const entry = p.input.timeline[0]
    // "over 5 years" is not a point on a calendar. `at` is when they ANSWERED.
    expect(entry.at).toBe(AT)
    expect(String(entry.summary.value)).toContain('over_5_years')
    expect(noteFor(p, 'timeline').note).toContain('not dates')
  })
})

describe('refusals — what it will not invent', () => {
  it('records no concern when the client left the question blank', () => {
    const p = project([
      answer('most_want_to_understand', ''),
      answer('gi_bloating', 'Daily'),
      answer('energy_curve', 'Afternoon crash'),
    ])
    // Symptoms are present and a concern is NOT derived from them.
    expect(p.input.concerns).toHaveLength(0)
    expect(noteFor(p, 'concerns').source).toBe('asked_but_unanswered')
    expect(noteFor(p, 'concerns').note).toContain('will not choose a presenting concern')
  })

  it('transcribes exactly one concern when the client stated one', () => {
    const p = project([
      answer('most_want_to_understand', 'Why I am tired all the time'),
      answer('health_goals', ['More consistent energy']),
      answer('gi_bloating', 'Daily'),
    ])
    expect(p.input.concerns).toHaveLength(1)
    expect(p.input.concerns[0].ownWords.value).toBe('Why I am tired all the time')
    // Their words, not a label NI chose.
    expect(p.input.concerns[0].label.value).toBe('Why I am tired all the time')
  })

  it('leaves every V2-only structure empty', () => {
    const p = project([answer('most_want_to_understand', 'Fatigue')])
    expect(p.input.influences).toEqual([])
    expect(p.input.clarifications).toEqual([])
    expect(p.input.evidence).toEqual([])
    expect(p.input.streamsUnderConsideration).toEqual([])
    expect(p.input.updates).toEqual([])
    expect(p.input.snapshot).toBeUndefined()
  })
})

describe('an empty field says WHICH kind of empty it is', () => {
  it('separates "never asked" from "asked and unanswered"', () => {
    const p = project([])
    const sources = Object.fromEntries(p.provenance.map((n) => [n.field, n.source]))
    // V1 asks these and the client did not answer.
    expect(sources.medicines).toBe('asked_but_unanswered')
    expect(sources.timeline).toBe('asked_but_unanswered')
    expect(sources.concerns).toBe('asked_but_unanswered')
    // V1 does not ask these at all.
    expect(sources.influences).toBe('not_collected_by_intake_v1')
    expect(sources.clarifications).toBe('not_collected_by_intake_v1')
    expect(sources.evidence).toBe('not_collected_by_intake_v1')
    expect(sources.streamsUnderConsideration).toBe('not_collected_by_intake_v1')
    expect(sources.updates).toBe('not_collected_by_intake_v1')
  })

  it('accounts for every field of the input', () => {
    const p = project([])
    // A field with no note is a silent gap, which is the thing this module
    // exists to prevent.
    for (const field of ['concerns', 'influences', 'safetyItems', 'clarifications',
                         'medicines', 'evidence', 'streamsUnderConsideration',
                         'timeline', 'updates', 'snapshot']) {
      expect(p.provenance.some((n) => n.field === field), `no note for ${field}`).toBe(true)
    }
  })
})

describe('safety items', () => {
  const safety = [
    { item: 1, answer: 'YES', questionAsked: 'Crushing chest pain?', answeredAt: AT },
    { item: 2, answer: 'NOT_SURE', questionAsked: 'Coughing blood?', answeredAt: AT },
    { item: 3, answer: 'NO', questionAsked: 'Sudden weakness?', answeredAt: AT },
  ]

  it('lists only the answers needing a human, and says a No is not among them', () => {
    const p = project([], safety)
    expect(p.input.safetyItems.map((s) => s.id)).toEqual(['annex1:1', 'annex1:2'])
    expect(noteFor(p, 'safetyItems').note).toContain('"No" is recorded but is not listed');
  })

  it('never reads an unanswered safety block as a negative finding', () => {
    const p = project([], [])
    expect(p.input.safetyItems).toEqual([])
    expect(noteFor(p, 'safetyItems').note).toContain('may be read as a negative finding')
  })

  it('carries each item unreviewed', () => {
    const p = project([], safety)
    expect(p.input.safetyItems.every((s) => s.reviewStatus === 'unreviewed')).toBe(true)
  })
})

describe('conflicting answers across sittings', () => {
  it('reports a question two sittings answered differently', () => {
    const p = project([answer('timeline_last_well', 'over_5_years', ['1_3_years'])])
    expect(p.conflicts).toEqual([
      { questionId: 'timeline_last_well', canonical: 'over_5_years', superseded: ['1_3_years'] },
    ])
  })

  it('does not report a question merely re-answered the same way', () => {
    const p = project([answer('timeline_trigger', 'Covid', ['Covid'])])
    expect(p.conflicts).toEqual([])
  })
})

describe('the output actually drives the approved builder', () => {
  it('produces a synopsis whose empty sections carry their own empty state', () => {
    const p = project([
      answer('most_want_to_understand', 'Why I am tired all the time'),
      answer('current_supplements', ['Vitamin D']),
    ])
    const synopsis = buildFactualSynopsis(p.input)
    expect(synopsis.sections.length).toBeGreaterThan(0)
    const why = synopsis.sections.find((s) => s.id === 'why_here')!
    expect(why.items[0].value).toBe('Why I am tired all the time')
    // A section with nothing in it explains itself rather than vanishing.
    const strengths = synopsis.sections.find((s) => s.id === 'strengths')!
    expect(strengths.items).toHaveLength(0)
    expect(strengths.emptyState).toBeTruthy()
  })

  it('withholds no practitioner interpretation, because it supplies none', () => {
    const p = project([answer('most_want_to_understand', 'Fatigue')])
    const synopsis = buildFactualSynopsis(p.input)
    expect(synopsis.meta.interpretationWithheld).toBe(0)
  })
})

describe('V1_SOURCES names real questions', () => {
  it('uses ids read from the live table', () => {
    // These were taken from intake_answers in Production, not from a question
    // bank — the bank and the data have diverged before.
    expect(V1_SOURCES.medicines).toContain('current_medications')
    expect(V1_SOURCES.medicines).toContain('current_supplements')
    expect(V1_SOURCES.timeline).toContain('timeline_last_well')
    expect(V1_SOURCES.concern).toEqual(['most_want_to_understand'])
  })
})
