/*
 * The held-copy guard.
 *
 * The brief's requirement is blunt: no unapproved percentage claim may reach
 * Production, and do not rely on a `data-held` attribute to find them — the
 * design source's own "100%" orb carries none.
 *
 * So this walks the app's rendered source rather than trusting any marker, and
 * fails if a held claim appears anywhere a page could print it. It is the one
 * test that would have to fail before the claim could ship.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ALL_HELD,
  MEMBERSHIP_BENEFIT,
  WHERE_THE_FEE_GOES,
  PERCENTAGE_COMMITMENT_RELEASED,
  renderable,
} from './heldCopy'

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..')

/** Every source file a page could render from, excluding this module and its test. */
function renderableSources(): string[] {
  const out: string[] = []
  for (const root of ['app', 'components', 'lib']) {
    let entries: string[] = []
    try {
      entries = readdirSync(join(WEB, root), { recursive: true, encoding: 'utf8' }) as string[]
    } catch { continue }
    for (const e of entries) {
      const rel = `${root}/${String(e).split('\\').join('/')}`
      if (!/\.(tsx?|mdx?)$/.test(rel)) continue
      if (rel.includes('node_modules/')) continue
      if (rel.endsWith('lib/heldCopy.ts') || rel.endsWith('lib/heldCopy.test.ts')) continue
      out.push(rel)
    }
  }
  return out.sort()
}

describe('the percentage commitment is held', () => {
  it('is not released — releasing it is a Founder decision, not a code change', () => {
    expect(PERCENTAGE_COMMITMENT_RELEASED).toBe(false)
  })

  it('renders the purpose without the figure', () => {
    expect(renderable(MEMBERSHIP_BENEFIT)).toBe(MEMBERSHIP_BENEFIT.substitute)
    expect(renderable(WHERE_THE_FEE_GOES)).toBe(WHERE_THE_FEE_GOES.substitute)
    for (const s of ALL_HELD) expect(renderable(s)).not.toContain('100%')
  })

  it('keeps the approved wording, so nothing is lost and release is one line', () => {
    expect(MEMBERSHIP_BENEFIT.held).toContain('100%')
    expect(WHERE_THE_FEE_GOES.held).toContain('100%')
  })
})

describe('no held claim appears anywhere a page could print it', () => {
  // Deliberately not looking for a data-held attribute: the design source's own
  // "100%" orb has none, which is why the brief says not to rely on one.
  const sources = renderableSources()

  it('finds sources to check at all, so a passing run means something', () => {
    expect(sources.length).toBeGreaterThan(20)
  })

  it.each([
    ['a bare 100% claim about fees', /100\s*%[^\n]{0,80}(fee|membership|subsidis|workshop)/i],
    ['a fees-then-100% claim',       /(fee|membership)[^\n]{0,80}100\s*%/i],
    ['the annual-figures promise',   /publish the figures every year/i],
  ])('no source contains %s', (_label, pattern) => {
    const offenders = sources.filter((rel) =>
      pattern.test(readFileSync(join(WEB, rel), 'utf8')))
    expect(offenders).toEqual([])
  })
})
