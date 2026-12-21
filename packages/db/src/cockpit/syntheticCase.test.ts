// mayReceiveTestCast is a safety gate, so the cases that matter are the ones
// where it must say NO — above all the 8 November case, whose `is_test_data`
// flag would satisfy load_test_cast's only check.

import { describe, it, expect } from 'vitest'
import {
  mayReceiveTestCast, CASES_DENIED_TO_THE_TEST_CAST,
  SYNTHETIC_CLIENT, SYNTHETIC_LEAD, SYNTHETIC_CASE_PICTURE,
} from './syntheticCase'

describe('mayReceiveTestCast', () => {
  it('refuses the case holding a real person\'s intake', () => {
    expect(mayReceiveTestCast('37603918-0000-0000-0000-000000000000')).toBe(false)
  })

  it('refuses the two older cases on the same ground, not a weaker one', () => {
    expect(mayReceiveTestCast('10d4456a-aaaa-bbbb-cccc-dddddddddddd')).toBe(false)
    expect(mayReceiveTestCast('cccccccc-cccc-cccc-cccc-cccccccccccc')).toBe(false)
  })

  it('refuses regardless of case and surrounding whitespace', () => {
    expect(mayReceiveTestCast('  37603918-0000-0000-0000-000000000000  ')).toBe(false)
    expect(mayReceiveTestCast('37603918-AAAA-BBBB-CCCC-DDDDDDDDDDDD')).toBe(false)
    expect(mayReceiveTestCast('10D4456A-0000-0000-0000-000000000000')).toBe(false)
  })

  it('fails CLOSED on anything it cannot read', () => {
    // A false negative costs a re-run. A false positive hands a real person's
    // intake to four test accounts, so absence of a reason to refuse is not a
    // reason to permit.
    for (const bad of [null, undefined, '', '   ', 'abc', '1234567']) {
      expect(mayReceiveTestCast(bad as string | null | undefined)).toBe(false)
    }
  })

  it('permits a genuinely fresh id', () => {
    expect(mayReceiveTestCast('9f8e7d6c-1111-2222-3333-444444444444')).toBe(true)
  })

  it('does not refuse an id that merely contains a denied prefix elsewhere', () => {
    // The match is anchored at the start; a coincidental substring must not
    // block a legitimate fresh case.
    expect(mayReceiveTestCast('aaaaaaaa-0000-0000-0000-0000376039180')).toBe(true)
  })

  it('names every denied case, so none is dropped silently by a refactor', () => {
    expect(CASES_DENIED_TO_THE_TEST_CAST).toHaveLength(3)
    for (const id of CASES_DENIED_TO_THE_TEST_CAST) {
      expect(mayReceiveTestCast(`${id}-0000-0000-0000-000000000000`)).toBe(false)
    }
  })
})

describe('the identities TEST_CAST does not carry', () => {
  it('provides a client, which the four practitioner aliases do not', () => {
    expect(SYNTHETIC_CLIENT.role).toBe('member')
    expect(SYNTHETIC_CLIENT.clinical).toBe(false)
    expect(SYNTHETIC_CLIENT.email).toMatch(/^ni-test-/)
  })

  it('provides a Lead, who must be clinical to hold the signature', () => {
    expect(SYNTHETIC_LEAD.role).toBe('lead')
    expect(SYNTHETIC_LEAD.clinical).toBe(true)
    expect(SYNTHETIC_LEAD.email).toMatch(/^ni-test-/)
  })

  it('keeps both on the controlled test domain', () => {
    for (const who of [SYNTHETIC_CLIENT, SYNTHETIC_LEAD]) {
      expect(who.email.endsWith('@natural-intelligence.uk')).toBe(true)
      expect(who.displayName).toMatch(/NI Test/)
    }
  })
})

describe('the fictional picture', () => {
  it('reports no red flags, so the journey can be walked end to end', () => {
    const redFlags = SYNTHETIC_CASE_PICTURE.answers.find((a) => a.questionId === 'red_flags')
    expect(redFlags?.answer).toMatch(/none/i)
  })

  it('says on its face that it is fictional', () => {
    expect(SYNTHETIC_CASE_PICTURE.presentingSummary).toMatch(/fictional/i)
  })

  it('carries enough answers to make the pipeline do real work', () => {
    expect(SYNTHETIC_CASE_PICTURE.answers.length).toBeGreaterThanOrEqual(8)
  })
})
