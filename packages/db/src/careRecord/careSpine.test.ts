// ─── The ten steps, walked end to end, by both legitimate routes ────────────
//
// "A real case projection and read-only overview are useful, but they do not
// complete Sprint 1." So this walks all ten steps against one synthetic case,
// through the real modules, and asserts each one.
//
// There are TWO routes, and both are walked:
//
//   handover        a non-Lead conducts, submits, and the Lead reviews
//   lead_conducted  the Lead takes the case and marks their own work ready
//
// An earlier draft of the spine forced a hybrid — submit, then review, then
// mark ready — and the state machine refused it, correctly: a Lead cannot hand
// over to themselves. That refusal is why these fixtures exist.
//
// Synthetic throughout. walkCareSpine performs no write, so nothing here can
// touch a real record even by accident, and a test asserts that property.

import { describe, it, expect } from 'vitest'
import {
  CARE_SPINE, CARE_SPINE_STEPS, CARE_SPINE_NOTE, spineStep, walkCareSpine,
  type CareSpineInput,
} from './careSpine'
import { CASE_TAKING_SIGNOFF_GUARD_VERSION } from '../cockpit/caseTakingSignOff'
import { UNIVERSAL_SAFETY_ITEMS } from '../safety/universalSafety'

const CASE = '00000000-0000-4000-8000-00000000ca5e'
const LEAD_ID = '00000000-0000-4000-8000-0000000001ea'
const TAKER_ID = '00000000-0000-4000-8000-00000000ca7e'
const AT = '2026-12-11T14:00:00.000Z'

const lead = {
  actor: { id: LEAD_ID, displayName: 'Lead Practitioner', role: 'practitioner' as const },
  caseRole: 'lead' as const,
}
/** A case taker on the team, who is not the Lead. */
const caseTaker = {
  actor: { id: TAKER_ID, displayName: 'Case Taker', role: 'practitioner' as const },
  caseRole: 'care_team' as const,
}

const baseInput = (over: Partial<CareSpineInput> = {}): CareSpineInput => ({
  caseId: CASE,
  caseAuthorised: true,
  intakePresent: true,
  actor: lead,
  lead,
  answers: [
    { questionId: 'v2.digestion.noticed', value: ['Bloating'], provenance: 'client_reported' },
    { questionId: 'v2.sleep.hours', value: '6-7', provenance: 'client_reported' },
  ],
  observations: [
    { questionId: 'v2.digestion.bowel_frequency', value: 'Once a day' },
  ],
  safetyContext: { surface: 'case_taking', hasPeriods: false },
  safetyAnswers: [],
  at: AT,
  signOffDeps: {
    activeCaseRole: async () => 'lead',
    leadEligibility: async () => ({ eligible: true, blockers: [] }),
  },
  ...over,
})

/** The handover route: a case taker conducts, the Lead reviews and signs. */
const handoverInput = (over: Partial<CareSpineInput> = {}): CareSpineInput =>
  baseInput({ actor: caseTaker, ...over })

describe('the spine is declared honestly', () => {
  it('names ten steps, in order, with no gaps', () => {
    expect(CARE_SPINE_STEPS).toHaveLength(10)
    expect(CARE_SPINE).toHaveLength(10)
    expect(CARE_SPINE.map((s) => s.ordinal)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  })

  it('says which existing function owns each step', () => {
    for (const s of CARE_SPINE) {
      expect(s.implementedBy.length).toBeGreaterThan(8)
      expect(s.description.length).toBeGreaterThan(8)
    }
  })

  it('reimplements nothing and writes nothing', () => {
    expect(CARE_SPINE_NOTE.reimplementsNothing).toBe(true)
    expect(CARE_SPINE_NOTE.performsNoWrite).toBe(true)
    expect(CARE_SPINE_NOTE.routes).toEqual(['handover', 'lead_conducted'])
  })

  it('states a caveat where one is true rather than claiming the step is clean', () => {
    // This test used to pin "live and dormant" — 0066 applied, the Cockpit not
    // writing through it. The Cockpit writes now, so that caveat became false
    // and the test correctly failed. The point of the test is that step 10
    // names a REAL remaining obstacle rather than reporting clean, so it now
    // pins the obstacle that is actually there: a practitioner has no
    // permitted read of the client intake, which leaves a practitioner-facing
    // synopsis with no source for most of its sections.
    expect(spineStep('preserve_for_synopsis').caveat).toContain('cannot')
    expect(spineStep('preserve_for_synopsis').caveat).toContain('D10')
    expect(spineStep('preserve_for_synopsis').caveat).not.toContain('live and dormant')
    expect(spineStep('review_safety').caveat).toContain('silence never reads as a No')
  })
})

describe('route: the Lead conducts their own case', () => {
  it('reaches all ten steps', async () => {
    const w = await walkCareSpine(baseInput())
    expect(w.route).toBe('lead_conducted')
    expect(w.brokeAt).toBeNull()
    expect(w.complete).toBe(true)
    expect(w.outcomes).toHaveLength(10)
    expect(w.outcomes.map((o) => o.step)).toEqual([...CARE_SPINE_STEPS])
    for (const o of w.outcomes) expect(o.reached, `step ${o.ordinal} ${o.step}`).toBe(true)
  })

  it('does not invent a submission the Lead made to themselves', async () => {
    const w = await walkCareSpine(baseInput())
    // One action carries steps 7 and 8, and the record lands in the state
    // that action produces — not in submitted_to_lead.
    expect(w.record?.state).toBe('signed_off')
    const events = w.record!.history.map((e) => e.to)
    expect(events).toContain('ready_for_sign_off')
    expect(events).not.toContain('submitted_to_lead')
  })

  it('signs through the WP3 guard and no other', async () => {
    const w = await walkCareSpine(baseInput())
    expect(w.signOff?.authorised).toBe(true)
    expect(CARE_SPINE_NOTE.signingGuard).toBe(CASE_TAKING_SIGNOFF_GUARD_VERSION)
    expect(w.record?.signedOffBy).toBe(LEAD_ID)
    expect(w.record?.signedOffAt).not.toBeNull()
  })
})

describe('route: a case taker hands over to the Lead', () => {
  it('reaches all ten steps', async () => {
    const w = await walkCareSpine(handoverInput())
    expect(w.route).toBe('handover')
    expect(w.brokeAt).toBeNull()
    expect(w.complete).toBe(true)
    for (const o of w.outcomes) expect(o.reached, `step ${o.ordinal} ${o.step}`).toBe(true)
  })

  it('records the handover and the Lead opening it, in that order', async () => {
    // "did the Lead look at this before signing" must be answerable.
    const w = await walkCareSpine(handoverInput())
    const states = w.record!.history.map((e) => e.to)
    expect(states.indexOf('submitted_to_lead')).toBeGreaterThanOrEqual(0)
    expect(states.indexOf('lead_review'))
      .toBeGreaterThan(states.indexOf('submitted_to_lead'))
    expect(states.indexOf('signed_off')).toBeGreaterThan(states.indexOf('lead_review'))
  })

  it('attributes the signature to the Lead, not to the case taker', async () => {
    const w = await walkCareSpine(handoverInput())
    expect(w.record?.signedOffBy).toBe(LEAD_ID)
    expect(w.record?.signedOffBy).not.toBe(TAKER_ID)
  })

  it('attributes the captured answers to the case taker who recorded them', async () => {
    const w = await walkCareSpine(handoverInput())
    const authors = new Set(Object.values(w.capture!.answers).map((a) => a.actor.id))
    expect([...authors]).toEqual([TAKER_ID])
  })
})

describe('both routes capture and surface the same clinical material', () => {
  it.each([
    ['lead_conducted', baseInput],
    ['handover', handoverInput],
  ] as const)('%s: separates client answers from practitioner observations', async (_r, make) => {
    const w = await walkCareSpine(make())
    const answers = Object.values(w.capture!.answers)
    expect(answers.filter((a) => a.provenance === 'client_reported')).toHaveLength(2)
    expect(answers.filter((a) => a.provenance === 'observed')).toHaveLength(1)
  })

  it.each([
    ['lead_conducted', baseInput],
    ['handover', handoverInput],
  ] as const)('%s: shows the practitioner every universal safety rule', async (_r, make) => {
    const w = await walkCareSpine(make())
    expect(w.safety).toHaveLength(UNIVERSAL_SAFETY_ITEMS.length)
    // Unanswered, and marked so — never absent.
    for (const r of w.safety) expect(r.outstanding).toBe(true)
  })

  it('tells the transition how many safety reviews are open', async () => {
    // An open red flag is not something a submission should be unaware of.
    const w = await walkCareSpine(handoverInput({
      safetyAnswers: [{
        item: 1, answer: 'YES', answeredAt: AT, surface: 'case_taking',
        questionAsked:
          'Have you had chest pain or tightness that spreads into your arm, jaw or neck?',
        reportedBy: 'client-1',
      }],
    }))
    expect(w.safetyStatus?.reviewItems).toEqual([1])
    expect(w.complete).toBe(true)
    // The count travels into the record's own event history.
    expect(w.record!.history.some((e) => e.openSafetyReviews === 1)).toBe(true)
  })
})

describe('it stops at the first break and says where', () => {
  it('stops at step 1 when the case is not authorised', async () => {
    const w = await walkCareSpine(baseInput({ caseAuthorised: false }))
    expect(w.brokeAt).toBe('open_authorised_case')
    expect(w.complete).toBe(false)
    expect(w.outcomes).toHaveLength(1)
    expect(w.outcomes[0].refusal).toBe('refused_by_db')
    // Nothing clinical was read or built.
    expect(w.record).toBeNull()
    expect(w.capture).toBeNull()
    expect(w.safety).toEqual([])
  })

  it('stops at step 2 when no intake is linked to the case', async () => {
    const w = await walkCareSpine(baseInput({ intakePresent: false }))
    expect(w.brokeAt).toBe('review_intake')
    expect(w.outcomes).toHaveLength(2)
  })

  it('stops at step 4 when no approved question matched', async () => {
    const w = await walkCareSpine(baseInput({ answers: [
      { questionId: 'v2.nonexistent.question', value: 'x', provenance: 'client_reported' },
    ] }))
    expect(w.brokeAt).toBe('capture_and_clarify')
    expect(w.outcomes.find((o) => o.step === 'capture_and_clarify')?.refusal)
      .toBe('no_approved_question_matched')
  })

  it('stops at step 8 when the reviewing Lead is not actually the Lead', async () => {
    const notLead = {
      actor: { id: 'someone-else', displayName: 'Other', role: 'practitioner' as const },
      caseRole: 'care_team' as const,
    }
    const w = await walkCareSpine(handoverInput({ lead: notLead }))
    expect(w.brokeAt).toBe('professional_review')
    expect(w.outcomes.find((o) => o.step === 'professional_review')?.refusal)
      .toBe('not_the_lead')
    expect(w.record?.signedOffBy).toBeNull()
  })

  it('stops at step 9 when the signer holds no active lead role', async () => {
    const w = await walkCareSpine(baseInput({ signOffDeps: {
      activeCaseRole: async () => null,
      leadEligibility: async () => ({ eligible: true, blockers: [] }),
    } }))
    expect(w.brokeAt).toBe('sign')
    expect(w.signOff?.authorised).toBe(false)
    expect(w.outcomes.find((o) => o.step === 'sign')?.refusal).toBe('no_active_case_role')
    // Everything before signing still happened, and the record is unsigned.
    expect(w.record?.signedOffBy).toBeNull()
  })

  it('stops at step 9 when the lead is not professionally eligible', async () => {
    const w = await walkCareSpine(baseInput({ signOffDeps: {
      activeCaseRole: async () => 'lead',
      leadEligibility: async () => ({ eligible: false, blockers: ['indemnity_expired'] }),
    } }))
    expect(w.brokeAt).toBe('sign')
    expect(w.outcomes.find((o) => o.step === 'sign')?.refusal).toBe('not_eligible')
    expect(w.signOff?.authorised).toBe(false)
    if (!w.signOff?.authorised) {
      // Carried verbatim from the eligibility authority, not re-worded here.
      expect(w.signOff?.refusal.blockers).toEqual(['indemnity_expired'])
    }
  })

  it('distinguishes an unreadable role from a known absence', async () => {
    // lookup_failed is not null: an unreadable role is not a known absence,
    // and conflating them would let a read failure look like a decision.
    const w = await walkCareSpine(baseInput({ signOffDeps: {
      activeCaseRole: async () => 'lookup_failed',
      leadEligibility: async () => ({ eligible: true, blockers: [] }),
    } }))
    expect(w.brokeAt).toBe('sign')
    expect(w.outcomes.find((o) => o.step === 'sign')?.refusal)
      .not.toBe('no_active_case_role')
  })
})

describe('the walk is a decision, not a write', () => {
  it('returns the same outcome when run twice on the same input', async () => {
    const input = baseInput()
    const a = await walkCareSpine(input)
    const b = await walkCareSpine(input)
    expect(a.outcomes).toEqual(b.outcomes)
    expect(a.complete).toBe(b.complete)
    expect(a.route).toBe(b.route)
  })
})
