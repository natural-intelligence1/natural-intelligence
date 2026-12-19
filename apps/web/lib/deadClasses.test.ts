/*
 * Tailwind classes this project does not emit.
 *
 * The design system replaces Tailwind's default font-weight scale with its own:
 * light / regular / medium / semibold / bold. There is no `normal`, so
 * `font-normal` — the name every Tailwind habit reaches for — generates no CSS
 * at all. It fails silently: the markup says "not bold", nothing happens, and
 * the element keeps whatever it inherited.
 *
 * That is not theoretical. On the membership page it left a table cell's
 * description inheriting the browser's bold <th>, rendering at weight 700 where
 * the markup plainly asked for 400. It was found by reading a computed style in
 * the browser, not by looking — which is the problem with a class that does
 * nothing: there is no error, no warning, and the page looks deliberate.
 *
 * KNOWN_OCCURRENCES is a debt list, not an exemption. Those files predate this
 * test; most are inside <p>, where inheriting 400 anyway makes the dead class
 * harmless, and three are on live clinical screens that should not be restyled
 * at the same time as a website page. Fixing them is a small, separate change
 * with its own visual check. What this test prevents is a thirteenth.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..')

/** Weight names the design tokens actually define. */
const EMITTED = ['light', 'regular', 'medium', 'semibold', 'bold']

/** Tailwind defaults that this project's scale does NOT emit. */
const DEAD = [
  'font-normal', 'font-thin', 'font-extralight', 'font-black', 'font-extrabold',
  // The design tokens define no feedback scale, so these emit no CSS at all.
  // They are easy to write because they read exactly like a design system that
  // does have them; the repo's error styling is the red-* scale. Caught once on
  // the interest form, where an error message would have rendered unstyled.
  'bg-feedback-error-surface', 'text-feedback-error-text',
  'bg-feedback-success-surface', 'text-feedback-success-text',
]

/**
 * Files that already contained a dead class when this test was written, with
 * their counts. Reduce these; do not add to them. A file that is fixed should be
 * deleted from the list, and the test will then hold it fixed.
 */
const KNOWN_OCCURRENCES: Readonly<Record<string, number>> = {
  'app/dashboard/intake/IntakeForm.tsx': 5,
  'app/dashboard/lifetracker/CheckinForm.tsx': 1,
  'app/dashboard/rootfinder/SymptomCloud.tsx': 1,
  'app/dashboard/rootfinder/[sessionId]/page.tsx': 1,
  'app/page.tsx': 1,
}

function sources(): string[] {
  const out: string[] = []
  for (const root of ['app', 'components', 'lib']) {
    let entries: string[] = []
    try {
      entries = readdirSync(join(WEB, root), { recursive: true, encoding: 'utf8' }) as string[]
    } catch { continue }
    for (const e of entries) {
      const rel = `${root}/${String(e).split('\\').join('/')}`
      if (!/\.(tsx?|css)$/.test(rel)) continue
      if (rel.includes('node_modules/') || rel.endsWith('lib/deadClasses.test.ts')) continue
      out.push(rel)
    }
  }
  return out.sort()
}

/**
 * Comments are stripped before counting, because a class named in prose does
 * nothing — and the comment explaining this very defect has to name it to be
 * worth reading. The guard is about what the browser sees, not what the file
 * says. The positive control below proves a real className is still caught.
 *
 * `//` preceded by `:` is left alone so a URL in a string is not truncated.
 */
function withoutComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
}

function countDead(text: string): number {
  const code = withoutComments(text)
  return DEAD.reduce(
    (n, cls) => n + (code.match(new RegExp(`\\b${cls}\\b`, 'g'))?.length ?? 0),
    0,
  )
}

describe('the font-weight scale', () => {
  // Read from disk rather than imported: the package exposes no ./tokens.js
  // subpath, and a dynamic import of one fails at transform time even inside a
  // catch. The point is to read the real scale, not to exercise module
  // resolution.
  it('names regular, not normal — which is why font-normal emits nothing', () => {
    const file = join(WEB, '../../packages/design-tokens/tokens.js')
    const src = readFileSync(file, 'utf8')
    // Declared as `const fontWeight = { … }`, not as an object property.
    const block = src.match(/(?:const\s+fontWeight\s*=|fontWeight:)\s*\{([^}]*)\}/)
    expect(block, 'no fontWeight block in tokens.js').not.toBeNull()
    const names = [...block![1].matchAll(/(\w+)\s*:/g)].map((m) => m[1]).sort()
    expect(names).toEqual([...EMITTED].sort())
    expect(names).not.toContain('normal')
  })
})

describe('no new dead weight class', () => {
  const files = sources()

  it('has sources to check, so a passing run means something', () => {
    expect(files.length).toBeGreaterThan(20)
  })

  it('finds a dead class only where one is already recorded', () => {
    const found: Record<string, number> = {}
    for (const rel of files) {
      const n = countDead(readFileSync(join(WEB, rel), 'utf8'))
      if (n > 0) found[rel] = n
    }
    // Equality in both directions: a new file fails, and a file that was fixed
    // must be removed from the list rather than left there earning nothing.
    expect(found).toEqual(KNOWN_OCCURRENCES)
  })

  it('does not count the live classes as dead', () => {
    for (const w of EMITTED) expect(countDead(`font-${w}`)).toBe(0)
  })

  // Positive controls. Stripping comments must not have blunted the check:
  // a real className still counts, and only the comment stops counting.
  it('still catches a dead class in real markup', () => {
    expect(countDead('<span className="text-sm font-normal" />')).toBe(1)
    expect(countDead('cn("font-normal", x)')).toBe(1)
    expect(countDead('className={`font-normal ${y}`}')).toBe(1)
  })

  it('ignores a dead class named in a comment', () => {
    expect(countDead('/* font-normal emits nothing */')).toBe(0)
    expect(countDead('// use font-regular, never font-normal')).toBe(0)
  })

  it('does not truncate a URL when stripping line comments', () => {
    expect(countDead('const u = "https://x.test/a" // font-normal')).toBe(0)
    expect(countDead('const u = "https://x.test/font-normal"')).toBe(1)
  })
})
