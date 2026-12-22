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

/*
 * Comments are stripped before matching.
 *
 * Four files carry comments explaining WHY public directory discovery was
 * withdrawn — exactly the sort of comment that should exist. Matching raw text
 * made the guard fail on them, which would have taught the next person to
 * delete the explanation rather than keep it. Only rendered copy is scanned.
 *
 * Only WHOLE-LINE comments are stripped. An earlier version stripped from any
 * "//" not preceded by a colon, and the test below caught it truncating
 * "https://example.test//path" at the second slash — which would also truncate
 * rendered copy containing "//". Every comment this guard needs to skip is a
 * whole-line one, so the narrower rule is both simpler and safe. A TRAILING
 * "// ..." comment is deliberately NOT stripped: if it carries withdrawn
 * wording the guard should still fire.
 */
export function renderedCopyOnly(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')   // block and {/* JSX */} comments
    .replace(/^[ \t]*\/\/.*$/gm, '')      // whole-line comments only
}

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

  it('strips comments without eating rendered copy', () => {
    const sample = [
      '// Public directory discovery is withdrawn.',
      '    // indented explanation of the public directory',
      '/* an older note about the public directory */',
      '{/* a JSX note about the public directory */}',
      "const a = { cta: 'Browse the public directory' }",
      "const url = 'https://example.test//path'",
    ].join('\n')
    const out = renderedCopyOnly(sample)
    // All four comments go; the string literal survives, and so does a URL
    // with a doubled slash in its path.
    expect(out.match(/public directory/gi)).toHaveLength(1)
    expect(out).toContain("cta: 'Browse the public directory'")
    expect(out).toContain('https://example.test//path')
  })

  for (const phrase of WITHDRAWN_PUBLIC_COPY) {
    it(`no public page says "${phrase}"`, () => {
      const offenders = files
        .filter((f) => renderedCopyOnly(readFileSync(f, 'utf8')).toLowerCase()
                         .includes(phrase.toLowerCase()))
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
