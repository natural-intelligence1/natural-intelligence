import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import {
  NOT_PUBLIC_PROMOTIONAL,
  PRESERVED_PUBLIC_COPY,
  WITHDRAWN_PUBLIC_COPY,
} from './withdrawnCopy'

/*
 * The Founder directive of 21 December 2026 withdrew a repeated statement from
 * the public website and said, in terms, that it must not be reintroduced in a
 * future release. A note in a planning document cannot enforce that. This can.
 *
 * It reads the actual public pages — not a copy register, not a description of
 * them — and fails if a withdrawn phrase is present or a preserved disclosure
 * has gone missing.
 */

const WEB = join(__dirname, '..')

function sourceFilesUnder(dir: string, skipDirs: readonly string[] = []): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (entry === 'node_modules' || entry === '.next') continue
      if (skipDirs.includes(entry)) continue
      out.push(...sourceFilesUnder(full, skipDirs))
    } else if (/\.(tsx?|mdx?)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) {
      out.push(full)
    }
  }
  return out
}

/** Every file a member of the public can be served copy from. */
function publicSurface(): string[] {
  return [
    ...sourceFilesUnder(join(WEB, 'app'), NOT_PUBLIC_PROMOTIONAL),
    ...sourceFilesUnder(join(WEB, 'components')),
    join(WEB, 'lib', 'copy.ts'),
  ]
}

describe('the withdrawn public copy cannot come back', () => {
  const files = publicSurface()

  it('scans a public surface that is actually there', () => {
    // A deny-list over zero files passes vacuously, which is the failure mode
    // this guard exists to prevent. Pin the shape of what it reads.
    expect(files.length).toBeGreaterThan(20)
    const rel = files.map((f) => relative(WEB, f).replace(/\\/g, '/'))
    expect(rel).toContain('app/page.tsx')
    expect(rel).toContain('app/about/page.tsx')
    expect(rel).toContain('app/ni-care/page.tsx')
    expect(rel).toContain('lib/copy.ts')
    // The authenticated member area carries the consent journey verbatim and
    // is deliberately out of scope.
    expect(rel.some((f) => f.startsWith('app/dashboard/'))).toBe(false)
  })

  for (const phrase of WITHDRAWN_PUBLIC_COPY) {
    it(`no public page says "${phrase}"`, () => {
      const offenders = files
        .filter((f) => readFileSync(f, 'utf8').toLowerCase().includes(phrase.toLowerCase()))
        .map((f) => relative(WEB, f).replace(/\\/g, '/'))
      expect(offenders, `withdrawn wording reintroduced in: ${offenders.join(', ')}`).toEqual([])
    })
  }
})

describe('the disclosures the directive preserves are still present', () => {
  for (const { file, phrase, why } of PRESERVED_PUBLIC_COPY) {
    it(`${file} still carries "${phrase}" — ${why}`, () => {
      const text = readFileSync(join(WEB, file), 'utf8')
      // Whitespace in JSX wraps across lines and &nbsp; is written as an
      // entity, so compare on a flattened form rather than the raw source.
      const flat = text.replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ')
      expect(flat).toContain(phrase)
    })
  }
})
