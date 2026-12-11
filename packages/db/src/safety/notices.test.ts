// ─── The approved safety notices ────────────────────────────────────────────
//
// This is the copy a client sees at the moment they report something that
// might be an emergency. These tests hold it character-exact and enforce
// CV06's prohibition as a rule rather than a thing to remember.

import { describe, it, expect } from 'vitest'
import {
  NOTICE_A_GENERAL, NOTICE_B_MENTAL_HEALTH, NOTICE_C_EATING, SAFETY_NOTICES,
  BANNED_NOTICE_PHRASES, BANNED_RESPONSE_TIME_PATTERNS, CV07_NO_PAUSE,
  REVIEW_SERVICE_LEVEL, MENTAL_HEALTH_SAVE_AND_CONTINUE, SAFETY_NOTICE_SOURCE,
  NOTICE_TIMING,
} from './notices'

const ALL = [NOTICE_A_GENERAL, NOTICE_B_MENTAL_HEALTH, NOTICE_C_EATING]

describe('the approved emergency signposting is intact', () => {
  it('names 999 and A&E in both the general and mental-health notices', () => {
    // The single most important thing on this surface: tell the client to get
    // emergency help themselves rather than wait for NI.
    expect(NOTICE_A_GENERAL).toContain('call 999 or go to A&E')
    expect(NOTICE_B_MENTAL_HEALTH).toContain('call 999 or go to A&E')
  })

  it('names NHS 111 in both', () => {
    expect(NOTICE_A_GENERAL).toContain('NHS 111')
    expect(NOTICE_B_MENTAL_HEALTH).toContain('NHS 111')
  })

  it('carries the approved crisis lines verbatim', () => {
    expect(NOTICE_B_MENTAL_HEALTH).toContain('Samaritans any time, free, on 116 123')
    expect(NOTICE_B_MENTAL_HEALTH).toContain('text SHOUT to 85258')
    expect(NOTICE_C_EATING).toContain('Beat’s helpline is 0808 801 0677')
  })

  it('tells the client plainly that answers are not watched in real time', () => {
    // Without this, a client might wait for NI instead of calling 999.
    expect(NOTICE_A_GENERAL).toContain('not watched in real time')
    expect(NOTICE_A_GENERAL).toContain('please don’t wait for us if you are worried')
    expect(NOTICE_B_MENTAL_HEALTH).toContain('doesn’t see answers in real time')
  })

  it('says it is not a diagnosis', () => {
    expect(NOTICE_A_GENERAL).toContain('This is not a diagnosis')
  })

  it('exposes all three variants under their approved letters', () => {
    expect(SAFETY_NOTICES.a).toBe(NOTICE_A_GENERAL)
    expect(SAFETY_NOTICES.b).toBe(NOTICE_B_MENTAL_HEALTH)
    expect(SAFETY_NOTICES.c).toBe(NOTICE_C_EATING)
  })
})

describe('CV06\'s prohibition is enforced, not remembered', () => {
  it('never says "flagged"', () => {
    for (const n of ALL) expect(n.toLowerCase()).not.toContain('flagged')
  })

  it('never promises a call', () => {
    for (const n of ALL) {
      const l = n.toLowerCase()
      expect(l).not.toContain('we’ll call you')
      expect(l).not.toContain("we'll call you")
      expect(l).not.toContain('we will call you')
    }
  })

  it('never reassures', () => {
    for (const n of ALL) expect(n.toLowerCase()).not.toContain('nothing to worry about')
  })

  it('never promises a response time', () => {
    for (const n of ALL) {
      for (const p of BANNED_RESPONSE_TIME_PATTERNS) {
        expect(p.test(n), `${p} matched: ${n}`).toBe(false)
      }
    }
  })

  it('uses "urgent" only for NHS 111 advice, never about the client', () => {
    // CV06 bans calling the client's situation urgent — NI makes no severity
    // assessment. The approved text does use the word, but only in "For urgent
    // advice, call NHS 111", which is signposting, not an assessment.
    for (const n of ALL) {
      const occurrences = n.toLowerCase().split('urgent').length - 1
      const permitted = n.toLowerCase().split('urgent advice').length - 1
      expect(occurrences, `unpermitted "urgent" in: ${n}`).toBe(permitted)
    }
  })

  it('keeps the banned list populated, so the guard cannot be emptied', () => {
    expect(BANNED_NOTICE_PHRASES.length).toBeGreaterThan(3)
    expect(BANNED_NOTICE_PHRASES).toContain('flagged')
    expect(BANNED_NOTICE_PHRASES).toContain('nothing to worry about')
  })
})

describe('CV07 and the service level', () => {
  it('records that no rule pauses the intake', () => {
    expect(CV07_NO_PAUSE).toContain('No rule pauses the intake')
    expect(CV07_NO_PAUSE).toContain('not left at a dead end')
  })

  it('keeps the review service level away from the client', () => {
    // Telling a client "within 1 working day" IS the response-time promise
    // CV06 forbids, so the approved service level is internal only.
    expect(REVIEW_SERVICE_LEVEL.clientFacing).toBe(false)
    for (const n of ALL) expect(n).not.toContain('1 working day')
  })

  it('offers mental-health clients the approved way out', () => {
    expect(MENTAL_HEALTH_SAVE_AND_CONTINUE).toBe('Save and continue later')
  })

  it('describes both notice timings', () => {
    expect(NOTICE_TIMING.now).toBe('at the point of answer')
    expect(NOTICE_TIMING.end).toBe('once, at the end of the intake')
  })
})

describe('provenance', () => {
  it('names the validated source and its controls', () => {
    expect(SAFETY_NOTICE_SOURCE.document).toBe('NI Intake V4 — Clinical Validation Reply')
    expect(SAFETY_NOTICE_SOURCE.date).toBe('2026-10-03')
    expect(SAFETY_NOTICE_SOURCE.validationStatus).toBe('CLOSED — APPROVED WITH AMENDMENTS')
    expect(SAFETY_NOTICE_SOURCE.classification).toBe('previously_clinically_validated')
    expect([...SAFETY_NOTICE_SOURCE.controls]).toEqual(['CV06', 'CV07', 'CV11'])
  })
})
