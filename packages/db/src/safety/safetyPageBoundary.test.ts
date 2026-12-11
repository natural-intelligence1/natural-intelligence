// ─── safetyPageBoundary.test.ts ─────────────────────────────────────────────
// What the Safety surface must never be able to say.
//
// Modelled on previewPageBoundary.test.ts, for the same reason: checking a
// page by eye proves the state of one commit, and the commit that matters is
// the later one where somebody adds a reassuring summary line because the
// table looked alarming.
//
// The clinical failure this guards is narrow and specific. Today no client-
// facing block asks the universal questions, so every rule is unanswered. A
// page that renders "No red flags" over that state would be stating a negative
// clinical finding that nobody established — the approved guidance is explicit
// that uncertainty is "treated as unresolved, not as a No", and silence is
// weaker than uncertainty.
//
// Six rules:
//
//   1. NO REASSURING ABSOLUTE. "No red flags", "all clear", "nothing of
//      concern" — none may appear, however the data looks.
//   2. NO BANNED CV06 PHRASE, the same list the notices themselves are held to.
//   3. NO RESPONSE-TIME PROMISE. "Within 1 working day" is internal.
//   4. NO FIXTURE OR SEED IMPORT. An invented answer on this surface is worse
//      than an empty one.
//   5. THE UNASKED DISTINCTION MUST BE PRESENT. Not a prohibition but a
//      requirement: the page has to say that unasked is not a No.
//   6. NO HARDCODED CONDITION ITEM LIST. 27, 28, 29 is an approved clinical
//      rule; a second copy in markup is the copy that goes stale.

import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BANNED_NOTICE_PHRASES, BANNED_RESPONSE_TIME_PATTERNS } from './notices'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '../../../..')

const SAFETY_PAGE = join(
  REPO, 'apps/care/app/cases/[caseId]/(workspace)/safety/page.tsx')

/** Comments explain what the page deliberately does NOT do, and quote the very
 *  phrases being banned. Stripping them is the difference between a guard and
 *  a guard that fires on its own documentation. */
function renderedText(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split('\n')
    .filter((l) => !/^\s*\/\//.test(l))
    .join('\n')
}

/**
 * The page's words as a reader meets them, on one line.
 *
 * JSX wraps prose across lines and splits it across adjacent string literals
 * ('…and does not ' + 'wait for this review'), so a phrase that reads as three
 * words in the browser is "does not\n        wait" in the file. Without this,
 * every multi-word check silently passes by missing its target — the worst
 * outcome for a guard, because it looks like evidence.
 */
function prose(src: string): string {
  return renderedText(src)
    .replace(/'\s*\+\s*'/g, '')   // rejoin adjacent literals
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

describe('the Safety page exists and is the real thing', () => {
  it('is present', () => {
    expect(existsSync(SAFETY_PAGE), `missing: ${SAFETY_PAGE}`).toBe(true)
  })

  it('is no longer a placeholder', () => {
    const src = readFileSync(SAFETY_PAGE, 'utf8')
    // Stripped, not raw: the header comment explains what this replaced, and
    // a guard that fires on its own documentation is noise.
    expect(renderedText(src)).not.toContain('NotYetAvailable')
    expect(src).toContain('practitionerSafetyView')
  })

  it('renders on demand, never prerendered', () => {
    // An authority-sensitive page served from a previous visitor's result is
    // the one cache this surface must not have.
    expect(readFileSync(SAFETY_PAGE, 'utf8')).toMatch(/dynamic\s*=\s*'force-dynamic'/)
  })
})

describe('it cannot state a negative finding nobody established', () => {
  const text = () => renderedText(readFileSync(SAFETY_PAGE, 'utf8'))

  // Assertive forms only. "No red flags" is NOT banned outright, because the
  // page's most important sentence is "this is not the same as the client
  // having no red flags" — a blunt ban would delete the denial along with the
  // claim. What must never appear is the claim standing on its own.
  it.each([
    /\bno red flags (found|identified|reported|detected)\b/,
    /\bno (safety )?concerns\b/,
    /\ball clear\b/,
    /\bnothing of concern\b/,
    /\bnothing to report\b/,
    /\bnone (found|identified|reported)\b/,
    /\bno issues\b/,
    /\blooks fine\b/,
    /\bappears normal\b/,
    /\bclient is safe\b/,
    /\bscreened? clear\b/,
  ])('never asserts %s', (pattern) => {
    expect(prose(readFileSync(SAFETY_PAGE, 'utf8'))).not.toMatch(pattern)
  })

  it('says plainly that an unasked question is not a No', () => {
    const t = prose(readFileSync(SAFETY_PAGE, 'utf8'))
    expect(t).toContain('not the same as the client having no red flags')
    expect(t).toMatch(/nobody has (put|asked)/)
  })

  it('distinguishes not-asked from No in the status column', () => {
    expect(text()).toContain("'Not asked'")
  })
})

describe('it is held to the approved notice rules', () => {
  const text = () => renderedText(readFileSync(SAFETY_PAGE, 'utf8'))

  it.each([...BANNED_NOTICE_PHRASES])('never uses the banned phrase %s', (phrase) => {
    expect(prose(readFileSync(SAFETY_PAGE, 'utf8'))).not.toContain(phrase.toLowerCase())
  })

  it('promises no response time', () => {
    // "Reviewed within 1 working day" is an internal service level. On a
    // client-adjacent surface it becomes a promise NI has not made.
    for (const pattern of BANNED_RESPONSE_TIME_PATTERNS) {
      expect(prose(readFileSync(SAFETY_PAGE, 'utf8'))).not.toMatch(pattern)
    }
  })

  it('says emergency signposting does not wait for this review', () => {
    expect(prose(readFileSync(SAFETY_PAGE, 'utf8'))).toContain('does not wait')
  })
})

describe('it invents nothing', () => {
  const src = () => readFileSync(SAFETY_PAGE, 'utf8')

  it('imports no fixture, seed or sample data', () => {
    expect(src()).not.toMatch(/from\s+['"][^'"]*(fixture|seed|sample|demo|mock)/i)
  })

  it('declares its empty answer set rather than hiding it', () => {
    expect(src()).toMatch(/RECORDED_ANSWERS[^=]*=\s*\[\]/)
  })

  it('does not hardcode the condition-gated item numbers', () => {
    // The approved condition covers specific items; the layer reports which.
    // A literal list here would be a second copy of a clinical rule.
    expect(renderedText(src())).not.toMatch(/\[\s*27\s*,\s*28\s*,\s*29\s*\]/)
    expect(src()).toContain('conditionNotEstablishedItems')
  })

  it('takes notice timing from the approved catalogue, not from the row', () => {
    expect(src()).toContain('annexCatalogueItem')
  })
})

describe('it adds no second authority gate', () => {
  it('relies on the workspace layout, which runs the database gate', () => {
    const src = readFileSync(SAFETY_PAGE, 'utf8')
    // A second gate would be a second answer to a question the layout already
    // answers, and two answers is how they come to disagree.
    expect(renderedText(src)).not.toContain('can_access_case_care_profile')
    expect(renderedText(src)).not.toContain('loadCaseWorkspaceHeader')
    const layout = join(
      REPO, 'apps/care/app/cases/[caseId]/(workspace)/layout.tsx')
    expect(readFileSync(layout, 'utf8')).toContain('loadCaseWorkspaceHeader')
  })
})
