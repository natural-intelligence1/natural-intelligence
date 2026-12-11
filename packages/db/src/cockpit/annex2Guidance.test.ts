// ─── Annex 2, NI case-taking guidance ───────────────────────────────────────
//
// Position tests over clinically validated content. They hold the extraction
// complete and the wiring claim honest — nothing here tests logic, because
// guidance content has none.

import { describe, it, expect } from 'vitest'
import {
  ANNEX_2_GUIDANCE, ANNEX_2_SOURCE, ANNEX_2_AREAS,
  guidanceForArea, guidanceLandingIn, summariseAnnex2,
} from './annex2Guidance'
import { ANNEX_1_SOURCE } from './annex1'

describe('the guidance is present and attributed', () => {
  it('carries every approved row', () => {
    expect(ANNEX_2_GUIDANCE).toHaveLength(35)
    expect(summariseAnnex2().rows).toBe(35)
  })

  it('comes from the same validated document as Annex 1', () => {
    expect(ANNEX_2_SOURCE.document).toBe(ANNEX_1_SOURCE.document)
    expect(ANNEX_2_SOURCE.date).toBe(ANNEX_1_SOURCE.date)
    expect(ANNEX_2_SOURCE.annex).toBe('Annex 2')
    expect(ANNEX_2_SOURCE.classification).toBe('previously_clinically_validated')
  })

  it('covers the consultation from pre-consultation through to the Plan', () => {
    expect(ANNEX_2_AREAS).toHaveLength(23)
    expect(ANNEX_2_AREAS[0]).toBe('Pre-consultation')
    expect(ANNEX_2_AREAS).toContain('Synopsis')
    expect(ANNEX_2_AREAS).toContain('Plan')
    for (const a of ANNEX_2_AREAS) expect(guidanceForArea(a).length).toBeGreaterThan(0)
  })

  it('gives every row a field, guidance and a destination', () => {
    for (const g of ANNEX_2_GUIDANCE) {
      expect(g.field.trim().length).toBeGreaterThan(0)
      expect(g.guidance.trim().length).toBeGreaterThan(0)
      expect(g.incorporateAs.trim().length).toBeGreaterThan(0)
    }
  })

  it('finds guidance by where the source says it lands', () => {
    // The source names the Call Sheet as a destination for several rows.
    expect(guidanceLandingIn('call sheet').length).toBeGreaterThan(0)
    expect(guidanceLandingIn('no such surface')).toEqual([])
  })
})

describe('it does not overstate its own reach', () => {
  it('says plainly that nothing reads it yet', () => {
    expect(ANNEX_2_SOURCE.wiringStatus).toBe('available_not_yet_wired')
    expect(summariseAnnex2().unwired).toBe(true)
  })
})
