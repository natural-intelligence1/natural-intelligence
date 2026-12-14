// What this suite checks is mostly what the pack REFUSES to do. A pack that
// returns plenty of content is easy; a pack that is honest about what it is not
// showing is the thing 0052 was waiting for.

import { describe, it, expect } from 'vitest'
import {
  buildProfessionalPack, discloseValue, isClinicalRole,
  PACK_CONTRACT_VERSION, type BuildProfessionalPackArgs,
} from './professionalPack'

const base: BuildProfessionalPackArgs = {
  caseId: 'case-abc',
  audienceRole: 'lead',
  answers: [],
  safety: [],
  caseTaking: [],
  signals: [],
  contributions: [],
  generatedAt: '2026-12-14T10:00:00Z',
}

const build = (over: Partial<BuildProfessionalPackArgs> = {}) =>
  buildProfessionalPack({ ...base, ...over })

describe('audience — a Coach is not given a thinner clinical pack', () => {
  const clinicalArgs: Partial<BuildProfessionalPackArgs> = {
    answers: [{ questionId: 'energy_curve', label: 'Energy through the day', sectionId: '2', value: 'low', answeredAt: '2026-11-01T09:00:00Z' }],
    safety: [{ item: 4, answer: 'YES', questionAsked: 'Chest pain on exertion?', answeredAt: '2026-11-01T09:05:00Z' }],
    signals: [{ sourceRef: 'biohub:ferritin', label: 'Ferritin', value: 22, at: '2026-10-02T00:00:00Z' }],
  }

  it('gives a clinical role the clinical content', () => {
    const pack = build({ audienceRole: 'lead', ...clinicalArgs })
    expect(pack.audience.clinical).toBe(true)
    expect(pack.sections.find((s) => s.id === 'safety')!.items).toHaveLength(1)
    expect(pack.sections.find((s) => s.id === 'signals')!.items).toHaveLength(1)
  })

  it('gives a contributor NO clinical content at all', () => {
    const pack = build({ audienceRole: 'contributor', ...clinicalArgs })
    expect(pack.audience.clinical).toBe(false)
    expect(pack.sections.find((s) => s.id === 'safety')!.items).toHaveLength(0)
    expect(pack.sections.find((s) => s.id === 'signals')!.items).toHaveLength(0)
    expect(pack.sections.find((s) => s.id === 'presenting')!.items).toHaveLength(0)
  })

  it('and says the clinical sections are not shown, not that they are empty', () => {
    const pack = build({ audienceRole: 'contributor', ...clinicalArgs })
    const safety = pack.sections.find((s) => s.id === 'safety')!
    expect(safety.emptyState).toContain('Not shown to a non-clinical role')
    expect(safety.emptyState).toContain('not a statement that the record is empty')
  })

  it('does not leak a clinical answer into the Coach pack through the missing register', () => {
    const pack = build({
      audienceRole: 'contributor',
      answers: [{ questionId: 'diagnosed_conditions', label: 'Diagnosed conditions', sectionId: '5', value: null, answeredAt: null }],
    })
    expect(pack.missing).toHaveLength(0)
  })

  it('still carries a Coach their own observations', () => {
    const pack = build({
      audienceRole: 'contributor',
      caseTaking: [{ kind: 'observation', ref: '1', label: 'Attended group session', value: 'present', recordedAt: '2026-12-01T10:00:00Z' }],
    })
    expect(pack.sections.find((s) => s.id === 'observations')!.items).toHaveLength(1)
  })

  it('treats lead, care_team and student as clinical and contributor as not', () => {
    expect(isClinicalRole('lead')).toBe(true)
    expect(isClinicalRole('care_team')).toBe(true)
    expect(isClinicalRole('student')).toBe(true)
    expect(isClinicalRole('contributor')).toBe(false)
    expect(isClinicalRole('anything_else')).toBe(false)
  })
})

describe('safety — CV03: an unanswered item is not a No', () => {
  it('reports UNANSWERED as an incomplete assessment in the missing register', () => {
    const pack = build({
      safety: [{ item: 7, answer: 'UNANSWERED', questionAsked: 'Coughing blood?', answeredAt: null }],
    })
    expect(pack.sections.find((s) => s.id === 'safety')!.items).toHaveLength(0)
    const note = pack.missing.find((m) => m.sourceRef === 'safety:item_7')!
    expect(note.reason).toBe('asked_unanswered')
    expect(note.note).toContain('NOT a negative finding')
  })

  it('releases NOT_SURE as NOT_SURE and never collapses it to YES or NO', () => {
    const pack = build({
      safety: [{ item: 2, answer: 'NOT_SURE', questionAsked: 'Unexplained weight loss?', answeredAt: '2026-11-01T09:00:00Z' }],
    })
    const item = pack.sections.find((s) => s.id === 'safety')!.items[0]
    expect(item.value).toBe('NOT_SURE')
  })

  it('does not list a clean NO, and does not call that an absence either', () => {
    const pack = build({
      safety: [{ item: 1, answer: 'NO', questionAsked: 'Chest pain?', answeredAt: '2026-11-01T09:00:00Z' }],
    })
    expect(pack.sections.find((s) => s.id === 'safety')!.items).toHaveLength(0)
    expect(pack.missing).toHaveLength(0)
  })

  it('says, when the safety section is empty, where an unasked question would appear', () => {
    const pack = build()
    const safety = pack.sections.find((s) => s.id === 'safety')!
    expect(safety.emptyState).toContain('missing register')
  })
})

describe('withholding is named, never silent', () => {
  const longProse = 'I have been feeling steadily worse since the winter and I am worried that it is something serious'

  it('withholds long free text under the approved rule', () => {
    const pack = build({
      answers: [{ questionId: 'most_want_to_understand', label: 'What they most want to understand', sectionId: '2', value: longProse, answeredAt: '2026-11-01T09:00:00Z' }],
    })
    expect(pack.sections.find((s) => s.id === 'presenting')!.items).toHaveLength(0)
  })

  it('but lists it in the withheld register with a reason a practitioner can act on', () => {
    const pack = build({
      answers: [{ questionId: 'most_want_to_understand', label: 'What they most want to understand', sectionId: '2', value: longProse, answeredAt: '2026-11-01T09:00:00Z' }],
    })
    expect(pack.withheld).toHaveLength(1)
    expect(pack.withheld[0].sourceRef).toBe('intake:most_want_to_understand')
    expect(pack.withheld[0].reason).toContain('held back by the de-identification rule, not absent from the record')
  })

  it('does not put a withholding in the missing register — held back is not absent', () => {
    const pack = build({
      answers: [{ questionId: 'most_want_to_understand', label: 'Concern', sectionId: '2', value: longProse, answeredAt: '2026-11-01T09:00:00Z' }],
    })
    expect(pack.missing).toHaveLength(0)
    expect(pack.withheld).toHaveLength(1)
  })

  it('withholds an item carrying a direct identifier, and says which kind', () => {
    const r = discloseValue('contact me at someone@example.com')
    expect(r.disclosure).toBe('withheld')
    expect(r.reason).toContain('direct identifier')
  })

  it('reports partial item-by-item withholding inside a list', () => {
    const r = discloseValue(['Iron', 'a very long narrative entry that carries far too much context to release'])
    expect(r.disclosure).toBe('normalised')
    expect(r.reason).toContain('1 of 2')
  })

  it('tells a practitioner, in an empty section, that something was held back', () => {
    const pack = build({
      answers: [{ questionId: 'presenting_story', label: 'Story', sectionId: '2', value: longProse, answeredAt: '2026-11-01T09:00:00Z' }],
    })
    const presenting = pack.sections.find((s) => s.id === 'presenting')!
    expect(presenting.emptyState).toContain('withheld register')
  })
})

describe('provenance tiers never merge', () => {
  it('keeps observed, verified, conclusion and reported apart', () => {
    const pack = build({
      answers: [{ questionId: 'energy_curve', label: 'Energy', sectionId: '2', value: 'low', answeredAt: '2026-11-01T09:00:00Z' }],
      caseTaking: [
        { kind: 'observation', ref: '1', label: 'Pallor', value: 'present', recordedAt: '2026-12-01T10:00:00Z' },
        { kind: 'answer', ref: 'sleep', label: 'Sleep', value: 'poor', recordedAt: '2026-12-01T10:01:00Z', verified: true },
      ],
      contributions: [{ sourceRef: 'contribution:1', label: 'Specialist note', value: 'reviewed', recordedAt: '2026-12-02T10:00:00Z' }],
    })
    const tier = (section: string) => pack.sections.find((s) => s.id === section)!.items.map((i) => i.provenance)
    expect(tier('presenting')).toEqual(['client_reported'])
    expect(tier('observations')).toEqual(['practitioner_observed'])
    expect(tier('verified')).toEqual(['practitioner_verified'])
    expect(tier('contributions')).toEqual(['professional_conclusion'])
  })

  it('does not promote a client-reported answer to verified just because a practitioner typed it', () => {
    const pack = build({
      caseTaking: [{ kind: 'answer', ref: 'sleep', label: 'Sleep', value: 'poor', recordedAt: '2026-12-01T10:00:00Z' }],
    })
    expect(pack.sections.find((s) => s.id === 'presenting')!.items[0].provenance).toBe('client_reported')
    expect(pack.sections.find((s) => s.id === 'verified')!.items).toHaveLength(0)
  })
})

describe('temporal context — no date is ever invented', () => {
  it('gives an intake answer no `at`, only when it was captured', () => {
    const pack = build({
      answers: [{ questionId: 'timeline_last_well', label: 'Last well', sectionId: '2', value: '1_3_years', answeredAt: '2026-11-01T09:00:00Z' }],
    })
    const item = pack.sections.find((s) => s.id === 'history')!.items[0]
    expect(item.at).toBeNull()
    expect(item.capturedAt).toBe('2026-11-01T09:00:00Z')
  })

  it('gives a measurement its own date, because one exists', () => {
    const pack = build({
      signals: [{ sourceRef: 'lab:vitamin_d', label: 'Vitamin D', value: 41, at: '2026-10-02T00:00:00Z' }],
    })
    expect(pack.sections.find((s) => s.id === 'signals')!.items[0].at).toBe('2026-10-02T00:00:00Z')
  })

  it('reports the newest source timestamp for a staleness check', () => {
    const pack = build({
      answers: [{ questionId: 'a', label: 'A', sectionId: '2', value: 'x', answeredAt: '2026-11-01T09:00:00Z' }],
      caseTaking: [{ kind: 'observation', ref: '1', label: 'B', value: 'y', recordedAt: '2026-12-05T10:00:00Z' }],
    })
    expect(pack.staleness.latestSourceAt).toBe('2026-12-05T10:00:00Z')
    expect(pack.staleness.sourceItemCount).toBe(2)
  })

  it('reports no latest source when the record is empty, rather than guessing now', () => {
    expect(build().staleness.latestSourceAt).toBeNull()
  })
})

describe('conflicting and missing information', () => {
  it('reports two different readings of the same question and resolves neither', () => {
    const pack = build({
      answers: [{
        questionId: 'timeline_last_well', label: 'Last well', sectionId: '2',
        value: 'over_5_years', answeredAt: '2026-11-02T09:00:00Z',
        superseded: [{ value: '1_3_years', answeredAt: '2026-11-01T09:00:00Z' }],
      }],
    })
    expect(pack.conflicts).toHaveLength(1)
    expect(pack.conflicts[0].readings).toHaveLength(2)
    expect(pack.conflicts[0].note).toContain('clinical judgement')
  })

  it('reports no conflict when a superseded answer says the same thing', () => {
    const pack = build({
      answers: [{
        questionId: 'x', label: 'X', sectionId: '2', value: 'same', answeredAt: '2026-11-02T09:00:00Z',
        superseded: [{ value: 'same', answeredAt: '2026-11-01T09:00:00Z' }],
      }],
    })
    expect(pack.conflicts).toHaveLength(0)
  })

  it('separates a question never asked from one asked and unanswered', () => {
    const pack = build({
      answers: [{ questionId: 'asked', label: 'Asked', sectionId: '2', value: null, answeredAt: null }],
      notAsked: [{ questionId: 'never', label: 'Never asked' }],
    })
    const reasons = Object.fromEntries(pack.missing.map((m) => [m.sourceRef, m.reason]))
    expect(reasons['intake:asked']).toBe('asked_unanswered')
    expect(reasons['intake:never']).toBe('not_asked')
  })

  it('says of an unasked question that its absence means nothing about the client', () => {
    const pack = build({ notAsked: [{ questionId: 'never', label: 'Never asked' }] })
    expect(pack.missing[0].note).toContain('says nothing about the client')
  })

  it('treats an empty array as unanswered, not as an answer of none', () => {
    const pack = build({
      answers: [{ questionId: 'meds', label: 'Medicines', sectionId: '5', value: [], answeredAt: '2026-11-01T09:00:00Z' }],
    })
    expect(pack.missing[0].reason).toBe('asked_unanswered')
  })
})

describe('the pack itself', () => {
  it('carries a pseudonym and never a case id a reader could resolve', () => {
    const pack = build()
    expect(pack.pseudonym).toMatch(/^NI-[0-9A-F]{6}$/)
    expect(JSON.stringify(pack)).not.toContain('case-abc')
  })

  it('declares its contract version', () => {
    expect(build().contract).toBe(PACK_CONTRACT_VERSION)
  })

  it('states in its own note that withheld is not the same as absent', () => {
    const note = build().note
    expect(note).toContain('held back, not absent')
    expect(note).toContain('never a negative clinical finding')
  })

  it('does not widen the approved de-identification rule', async () => {
    // If this file ever grows its own scrubber, the balance decision has been
    // taken in code instead of by a practitioner. It must come from reviewPack.
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(new URL('./professionalPack.ts', import.meta.url), 'utf8'))
    expect(src).toContain("from './reviewPack'")
    expect(src).not.toMatch(/function\s+scrubIdentifiers/)
    expect(src).not.toMatch(/replace\(\/\[\\w\.\+-\]\+@/)
  })
})
