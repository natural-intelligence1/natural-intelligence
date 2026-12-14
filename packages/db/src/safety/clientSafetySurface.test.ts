// ─── packages/db/src/safety/clientSafetySurface.test.ts ─────────────────────
// Structural rules for the client-facing safety block.
//
// ── WHY A STRUCTURAL TEST AND NOT ONLY A UNIT TEST ──────────────────────────
//
// The properties that matter here are properties of the SOURCE, not of a
// return value. "The notice is shown before the save is awaited" cannot be
// asserted by calling a function — it is the order of two statements in a
// component. Neither can "no answer disables a later question".
//
// So these rules read the real files. Each one earned its place by being a
// mistake that was either made here or made a fortnight ago in the same
// shape, and every one of them is checked against comment-stripped source,
// because this codebase documents its own near-misses and a rule that reads
// prose as code fires on the explanation of the thing it forbids.
//
// ── AND WHY SURFACE_INTEGRATION IS CHECKED AGAINST THE FILESYSTEM ───────────
//
// SURFACE_INTEGRATION recorded `initial_health_form: 'integrated'` while
// nothing in apps/web imported the layer at all. A record of integration that
// nothing verifies is a comment with a type annotation. The last test here
// makes the claim answer to the filesystem.

import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  SAFETY_NOTICES, BANNED_NOTICE_PHRASES, BANNED_RESPONSE_TIME_PATTERNS,
} from './notices'
import { SURFACE_INTEGRATION, SAFETY_SURFACES, SAFETY_ANSWERS } from './universalSafety'

const WEB = join(__dirname, '../../../../apps/web/app/dashboard/safety')
const F = {
  page:   join(WEB, 'page.tsx'),
  block:  join(WEB, 'SafetyQuestions.tsx'),
  action: join(WEB, 'actions.ts'),
}

const read = (p: string) => readFileSync(p, 'utf8')

/**
 * Source with comments removed.
 *
 * Without this, every rule below fires on the paragraph explaining it. The
 * files deliberately record what they must not do, in words, next to the code
 * that does not do it.
 */
function codeOnly(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split('\n')
    .map((l) => {
      const i = l.indexOf('//')
      if (i === -1) return l
      // Not a URL, and not inside a string.
      const before = l.slice(0, i)
      if (/https?:$/.test(before)) return l
      const quotes = (before.match(/['"`]/g) ?? []).length
      return quotes % 2 === 1 ? l : before
    })
    .join('\n')
}

describe('client-facing safety block — the files exist', () => {
  it.each(Object.entries(F))('%s is present', (_name, path) => {
    expect(existsSync(path)).toBe(true)
  })
})

describe('the notice does not wait for the record', () => {
  it('sets the notice before the save is awaited', () => {
    const code = codeOnly(read(F.block))
    const setNotice = code.indexOf('notice: noticeFor(q, value)')
    const save = code.indexOf('await saveClientSafetyAnswer')
    expect(setNotice).toBeGreaterThan(-1)
    expect(save).toBeGreaterThan(-1)
    // The whole safety argument, as one inequality. Someone reporting chest
    // pain must read "call 999" without a network round trip in the way.
    expect(setNotice).toBeLessThan(save)
  })

  it('does not take the notice text from the server action', () => {
    // If the action returned the wording, the notice would depend on the
    // call succeeding — which is the failure this ordering exists to prevent.
    const action = codeOnly(read(F.action))
    expect(action).not.toMatch(/notice/i)
    for (const text of Object.values(SAFETY_NOTICES)) {
      expect(action).not.toContain(text.slice(0, 40))
    }
  })

  it('reports the save outcome separately from the notice', () => {
    const code = codeOnly(read(F.block))
    expect(code).toContain("'not_saved'")
    // A failed save must say so rather than be swallowed.
    expect(code).toMatch(/save === 'not_saved'/)
  })
})

describe('approved wording only', () => {
  it('renders notice text from SAFETY_NOTICES, never a literal', () => {
    const code = codeOnly(read(F.block)) + codeOnly(read(F.page))
    for (const text of Object.values(SAFETY_NOTICES)) {
      // The approved strings must not be retyped into the component: a
      // retyped string is one that drifts from the approval silently.
      expect(code).not.toContain(text.slice(0, 40))
    }
    expect(code).toContain('SAFETY_NOTICES[q.noticeVariant]')
  })

  it('uses none of the phrases CV06 bans', () => {
    const rendered = (read(F.page) + read(F.block)).toLowerCase()
    for (const phrase of BANNED_NOTICE_PHRASES) {
      expect(rendered).not.toContain(phrase.toLowerCase())
    }
  })

  it('promises no response time', () => {
    const rendered = read(F.page) + read(F.block)
    for (const pattern of BANNED_RESPONSE_TIME_PATTERNS) {
      expect(rendered).not.toMatch(pattern)
    }
  })

  it('states the non-monitoring wording statically, not on a trigger', () => {
    const code = codeOnly(read(F.page))
    expect(code).toContain('V2_NON_MONITORING_WORDING')
    expect(code).toMatch(/<p[^>]*>\{V2_NON_MONITORING_WORDING\}<\/p>/)
    // ...and nothing conditional around it. Matching only the <p> let a
    // mutation wrap the whole block in `questions.length > 0 &&` and still
    // pass — the wording was gated and the rule could not see it, which is
    // precisely the thing "static by design" forbids.
    const at = code.indexOf('{V2_NON_MONITORING_WORDING}')
    const before = code.slice(Math.max(0, at - 400), at)
    expect(before).not.toMatch(/&&\s*(<|\()/)
    expect(before).not.toMatch(/\?\s*(<|\()/)
    // The last JSX opened before it must not be a conditional expression.
    expect(before.split('\n').slice(-6).join('\n')).not.toMatch(/\{[^}]*\b(length|answer|state|shown|error)\b[^}]*&&/)
  })
})

describe('CV03 — only a No is a No', () => {
  it('offers exactly Yes, Not sure and No', () => {
    const code = codeOnly(read(F.block))
    expect(code).toContain("value: 'YES'")
    expect(code).toContain("value: 'NOT_SURE'")
    expect(code).toContain("value: 'NO'")
  })

  it('never offers UNANSWERED as a choice', () => {
    const code = codeOnly(read(F.block))
    // It is a state, not a button. Typed out of the choice list entirely.
    expect(code).toContain("Exclude<SafetyAnswer, 'UNANSWERED'>")
    expect(code).not.toMatch(/value:\s*'UNANSWERED'/)
  })

  it('refuses to record UNANSWERED as an answer', () => {
    const action = codeOnly(read(F.action))
    expect(action).toMatch(/answer === 'UNANSWERED'/)
    // And returns before any write.
    const guard = action.indexOf("answer === 'UNANSWERED'")
    const write = action.indexOf('saveIntakeAnswer(')
    expect(guard).toBeLessThan(write)
  })

  it('never substitutes an answer for a missing one', () => {
    const code = codeOnly(read(F.block))
    // THE CV03 VIOLATION, and the one a mutation got past every other rule
    // here: `alreadyAnswered[q.item] ?? 'NO'`. One operator, and every
    // question nobody had answered would render as a reported No — a negative
    // clinical finding manufactured out of silence, shown back to the client
    // as though they had said it, and passed to a practitioner as fact.
    //
    // So: no fallback to any answer, anywhere.
    for (const answer of SAFETY_ANSWERS) {
      expect(code, `a missing answer falls back to ${answer}`)
        .not.toMatch(new RegExp(`(\\?\\?|\\|\\|)\\s*'${answer}'`))
    }
    // The seed must SKIP a question with no prior answer, not fill it in.
    expect(code).toMatch(/if \(!prior \|\| prior === 'UNANSWERED'\) continue/)
  })

  it('pre-selects nothing', () => {
    const code = codeOnly(read(F.block))
    // A default answer would turn silence into a response.
    expect(code).not.toMatch(/useState[^\n]*'NO'/)
    expect(code).not.toMatch(/defaultChecked/)
  })

  it('counts an unanswered or unsure question as still open', () => {
    const code = codeOnly(read(F.block))
    expect(code).toMatch(/!a \|\| a === 'NOT_SURE'/)
  })
})

describe('CV07 — nothing blocks', () => {
  it('disables no control on the basis of an answer', () => {
    const code = codeOnly(read(F.block))
    expect(code).not.toMatch(/\bdisabled\b/)
  })

  it('hides no question on the basis of an answer', () => {
    const code = codeOnly(read(F.block))
    // Every approved question renders; the map is unfiltered.
    expect(code).toContain('questions.map((q)')
    expect(code).not.toMatch(/questions\s*\.filter\([^)]*\)\s*\.map/)
  })

  it('leaves Continue reachable whatever was answered', () => {
    const code = codeOnly(read(F.block))
    // Anchor on the LINK, not the word. The first "Continue" in this file is
    // inside `offersSaveAndContinue`, hundreds of lines above — so a rule
    // that searched from indexOf('Continue') examined the wrong region
    // entirely and waved a gated Continue straight through. A mutation found
    // that; the fix is to match the element.
    const link = code.match(/<Link href="\/dashboard"[^>]*>\s*\n?\s*Continue/)
    expect(link, 'the Continue link is not where this rule expects it').not.toBeNull()
    const at = code.indexOf(link![0])
    // Nothing conditional may stand between the answers and the way out.
    const region = code.slice(Math.max(0, at - 300), at + link![0].length)
    expect(region).not.toMatch(/outstanding\s*[=!]==?\s*0\s*(&&|\?)/)
    expect(region).not.toMatch(/\{\s*(allSaved|complete|done)\s*&&/)
  })
})

describe('one record, one write path', () => {
  it('writes through saveIntakeAnswer and nothing else', () => {
    const action = codeOnly(read(F.action))
    expect(action).toContain('saveIntakeAnswer(')
    // No second persistence mechanism, and no admin client.
    expect(action).not.toMatch(/createAdminClient|service_role|\.from\(/)
  })

  it('recomputes the approved outcome on the server', () => {
    // The client decides their ANSWER. What the answer means is not theirs
    // to send, so the action takes an item and an answer and nothing else.
    const action = codeOnly(read(F.action))
    expect(action).toContain('recordSafetyAnswer({')
    expect(action).toMatch(/item: number,\s*\n?\s*answer: SafetyAnswer,/)
    expect(action).not.toMatch(/notice:|entersReview:\s*(true|false)\s*[,)]/)
  })

  it('records the question alongside the answer', () => {
    const action = codeOnly(read(F.action))
    // A bare YES, against a catalogue since revised, is a fact with no
    // question attached.
    expect(action).toContain('questionAsked')
  })
})

describe('SURFACE_INTEGRATION answers to the filesystem', () => {
  it('claims initial_health_form is integrated, and a real page backs it', () => {
    expect(SURFACE_INTEGRATION.initial_health_form).toBe('integrated')
    expect(existsSync(F.page)).toBe(true)
    expect(read(F.page)).toContain('universalSafetyQuestions')
  })

  it('claims no surface is integrated without something importing the layer', () => {
    // The record said initial_health_form was integrated while nothing in
    // apps/web imported the layer. This is the test that would have caught it.
    const BACKED: Record<string, string[]> = {
      initial_health_form: [F.page],
      case_taking:         [join(__dirname, '../../../../apps/care/app/cases/[caseId]/(workspace)/intake/CockpitClient.tsx')],
      practitioner_review: [join(__dirname, '../../../../apps/care/app/cases/[caseId]/(workspace)/safety/page.tsx')],
    }
    for (const surface of SAFETY_SURFACES) {
      if (SURFACE_INTEGRATION[surface] !== 'integrated') continue
      const files = BACKED[surface]
      expect(files, `${surface} is recorded integrated but no file is named for it`).toBeDefined()
      for (const file of files) {
        expect(existsSync(file), `${surface} claims ${file}, which does not exist`).toBe(true)
        expect(read(file), `${surface} claims ${file}, which does not use the layer`)
          .toMatch(/universalSafety|safetyBlockStatus|universalSafetyQuestions|recordSafetyAnswer|practitionerSafetyView|@natural-intelligence\/db\/safety/)
      }
    }
  })
})
