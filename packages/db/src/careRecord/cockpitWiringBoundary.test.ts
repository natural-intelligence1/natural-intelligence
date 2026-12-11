// ─── The operational workspace carries no fiction, and no way to choose ────
//
// WHY A STRUCTURAL TEST AND NOT ONLY A BEHAVIOURAL ONE.
//
// The behaviours that matter here — writes attributed to the signed-in
// practitioner, authority read from case_team_roles, refusals from the
// database — are covered against real PostgreSQL elsewhere. What those tests
// cannot catch is the fiction coming BACK: a fake practitioner const restored
// for convenience, a role selector reinstated "just for testing", a
// localStorage draft added to smooth over a save failure. Each of those would
// pass every behavioural test, because each is about what the browser decides
// before any request is made.
//
// So this reads the actual files. It is deliberately narrow: it asserts about
// the shape of the two call sites and the component's contract, and it says
// out loud where that guarantee is thin (see the notes on each rule).

import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const CARE = join(__dirname, '..', '..', '..', '..', 'apps', 'care')
const COCKPIT = join(CARE, 'components', 'cockpit', 'ConsultationCockpit.tsx')
const PROPS = join(CARE, 'components', 'cockpit', 'cockpitProps.ts')
const OPERATIONAL = join(CARE, 'app', 'cases', '[caseId]', '(workspace)', 'intake', 'page.tsx')
const CLIENT = join(CARE, 'app', 'cases', '[caseId]', '(workspace)', 'intake', 'CockpitClient.tsx')
const PREVIEW = join(CARE, 'app', 'review', 'cockpit', 'page.tsx')

/** Comments stripped, so prose ABOUT a thing never counts as the thing. */
function code(path: string): string {
  return readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
    .split('\n')
    .filter((l) => !l.trimStart().startsWith('//'))
    .join('\n')
}

describe('the files exist where the wiring expects them', () => {
  it('has all five', () => {
    for (const p of [COCKPIT, PROPS, OPERATIONAL, CLIENT, PREVIEW]) {
      expect(existsSync(p), p).toBe(true)
    }
  })
})

describe('the Cockpit takes its subject rather than inventing one', () => {
  const src = code(COCKPIT)

  it('names no invented practitioner, client or work reference', () => {
    // The three fiction consts by name, and the invented people themselves.
    for (const gone of ['ACTORS', 'CLIENT_LINE', 'LEAD_NAME', 'WORK_REFERENCE',
                        'Amara Okafor', 'Elin Marsh', 'Rosa Penhallow', 'NI-W-0217',
                        'prac-lead', 'prac-1', 'stu-1']) {
      expect(src, `fiction back in the component: ${gone}`).not.toContain(gone)
    }
  })

  it('has no setter for the real case role', () => {
    // setPreviewRole exists and is fine — it only moves the PREVIEW cast.
    // A setter named for the real role is what must not come back.
    expect(src).not.toMatch(/setCaseRole/)
    expect(src).toMatch(/const caseRole: CaseRole = preview \? previewRole : subject\.takingActor\.caseRole/)
  })

  it('takes the role from the subject the server supplied', () => {
    expect(src).toMatch(/subject\.takingActor\.caseRole/)
  })

  it('seeds its state from the initial props, not from an empty record', () => {
    expect(src).toMatch(/useState<CaptureState>\(\(\) => initial\.capture\)/)
    expect(src).toMatch(/initial\.record \?\? newCaseTakingRecord/)
  })

  it('does not use localStorage, sessionStorage or a cookie as the record', () => {
    // The brief's words: never the authoritative clinical record. The
    // component holds answers in React state and writes them through; it must
    // not acquire a browser-side store to paper over a failed save.
    for (const banned of ['localStorage', 'sessionStorage', 'indexedDB', 'document.cookie']) {
      expect(src, `browser storage in the Cockpit: ${banned}`).not.toContain(banned)
    }
  })

  it('writes only through the persistence prop', () => {
    // No Supabase client, no store import, no fetch of its own. The only
    // write surface is the one the server handed it.
    for (const banned of ['createClient', 'createServerSupabaseClient', 'createAdminClient',
                          'startCaseTaking(', 'saveAnswer(supabase', 'from(\'case_taking']) {
      expect(src, `second write path in the Cockpit: ${banned}`).not.toContain(banned)
    }
  })

  it('never claims saved while a write is outstanding or failed', () => {
    // The header's save state is derived, in this order: no persistence means
    // in-session-only; any failure means error; anything in flight means
    // saving; only then saved.
    const m = src.match(/saveState=\{[\s\S]*?\}/)
    expect(m, 'no derived saveState found').toBeTruthy()
    const expr = m![0]
    expect(expr).toContain("!persistence ? 'in_session_only'")
    expect(expr).toContain("readiness.failed > 0 ? 'error'")
    expect(expr).toContain("readiness.saving > 0 ? 'saving'")
    // 'saved' is the LAST branch — it cannot be reached while either count is
    // above zero. Order is the guarantee, so assert the order.
    expect(expr.indexOf("'saved'")).toBeGreaterThan(expr.indexOf("readiness.saving"))
  })

  it('refuses to hand on or sign a record with an outstanding write', () => {
    expect(src).toMatch(/if \(!readiness\.ready && readiness\.reason\)/)
  })

  it('cannot fire a completion action twice', () => {
    expect(src).toMatch(/if \(submitting\) return/)
    expect(src).toMatch(/setSubmitting\(true\)/)
    // The reset is in a finally, so a thrown error does not wedge the button.
    expect(src).toMatch(/finally \{\s*setSubmitting\(false\)\s*\}/)
  })

  it('does not advance the local record when the server refused', () => {
    // The early return between the failure branch and setTakingRecord is the
    // whole mechanism: without it the screen would show a submitted record
    // the database never accepted.
    const failAt = src.indexOf('setToast(`Not completed:')
    const advanceAt = src.indexOf('setTakingRecord(result.record)')
    expect(failAt).toBeGreaterThan(-1)
    expect(advanceAt).toBeGreaterThan(failAt)
    const between = src.slice(failAt, advanceAt)
    expect(between).toMatch(/return/)
  })

  it('signs only through the persistence prop\'s sign()', () => {
    expect(src).toMatch(/await persistence\.sign\(\)/)
    // and names no signature column, for the same reason the store does not
    for (const banned of ['signed_off_at', 'signed_off_by', 'writeSignature']) {
      expect(src, `signature write in the Cockpit: ${banned}`).not.toContain(banned)
    }
  })

  it('renders the role selector only when a preview cast is supplied', () => {
    // Not hidden, not disabled: the JSX is inside `preview && (...)`, so with
    // no preview prop there is no element at all.
    const at = src.indexOf('Review as')
    expect(at, 'the selector label moved or vanished').toBeGreaterThan(-1)
    const before = src.slice(0, at)
    expect(before.lastIndexOf('{preview && (')).toBeGreaterThan(before.lastIndexOf('</div>') - 400)
    expect(src).toMatch(/\{preview && \(/)
  })
})

describe('the operational page passes no fiction and no preview', () => {
  const src = code(OPERATIONAL)
  const client = code(CLIENT)

  it('is a server component that gates before it reads', () => {
    expect(src).not.toMatch(/^'use client'/m)
    const gateAt = src.indexOf('readViewerOnCase')
    const readAt = src.indexOf('readConsultation(')
    expect(gateAt).toBeGreaterThan(-1)
    expect(readAt).toBeGreaterThan(gateAt)
  })

  it('refuses when the viewer holds no case role', () => {
    expect(src).toMatch(/if \(!viewer\.caseRole\)/)
  })

  it('does not render an empty consultation when the READ failed', () => {
    // A failed read and a case with nothing recorded look identical on
    // screen, and only one of them is true.
    expect(src).toMatch(/if \(!consultation\.ok\)/)
    const failAt = src.indexOf('if (!consultation.ok)')
    const projectAt = src.indexOf('projectCockpitState(')
    expect(projectAt).toBeGreaterThan(failAt)
  })

  it('states stored answers it cannot display rather than omitting them', () => {
    expect(src).toMatch(/unplaceableAnswers\.length > 0/)
  })

  it('passes no preview prop', () => {
    expect(src).not.toMatch(/preview=/)
    expect(client).not.toMatch(/preview=/)
    expect(client).not.toMatch(/preview:/)
  })

  it('carries none of the invented people', () => {
    for (const gone of ['Amara Okafor', 'Elin Marsh', 'Rosa Penhallow', 'NI-W-0217',
                        'prac-lead', 'stu-1', 'Synthetic case', 'demo-case']) {
      expect(src, `fiction on the operational page: ${gone}`).not.toContain(gone)
      expect(client, `fiction in the client wrapper: ${gone}`).not.toContain(gone)
    }
  })

  it('takes the case role from the database and does not default it', () => {
    expect(src).toMatch(/viewer\.caseRole/)
    // A fallback would be the selector by another name: a role the browser
    // got without the database granting it.
    expect(src).not.toMatch(/caseRole: ['"]/)
    expect(src).not.toMatch(/caseRole\s*\?\?\s*['"]/)
    expect(src).not.toMatch(/caseRole\s*\|\|\s*['"]/)
  })

  it('binds the server actions and nothing else', () => {
    expect(client).toMatch(/^'use client'/m)
    for (const fn of ['recordAnswer', 'recordObservation', 'recordSafetyAnswer',
                      'moveConsultation', 'signOffConsultation']) {
      expect(client, `missing action: ${fn}`).toContain(fn)
    }
    // No client, no store, no role.
    for (const banned of ['createClient', 'createAdminClient', 'caseTakingStore',
                          'caseRole', 'service_role']) {
      expect(client, `client wrapper reaches past the actions: ${banned}`).not.toContain(banned)
    }
  })
})

describe('the synthetic preview is the only place the fiction lives', () => {
  const src = code(PREVIEW)

  it('is guarded by the environment AND the flag', () => {
    expect(src).toMatch(/if \(!isDevOnlyEnvironment\(\)\) notFound\(\)/)
    expect(src).toMatch(/COCKPIT_PILOT_REVIEW_ENABLED !== '1'/)
    // The environment check must come first: it is the one a configuration
    // slip cannot switch on.
    expect(src.indexOf('isDevOnlyEnvironment'))
      .toBeLessThan(src.indexOf('COCKPIT_PILOT_REVIEW_ENABLED'))
  })

  it('passes persistence={null}, so there is nothing to write to', () => {
    expect(src).toMatch(/persistence=\{null\}/)
  })

  it('is the only caller that supplies a preview cast', () => {
    expect(src).toMatch(/preview=\{PREVIEW\}/)
  })

  it('holds the fiction that left the component', () => {
    // Positive assertion: the invented people still exist, here, where a
    // reviewer can see both completion paths without a practitioner record.
    for (const kept of ['Amara Okafor', 'Elin Marsh', 'Rosa Penhallow', 'NI-W-0217']) {
      expect(src, `the preview lost its cast: ${kept}`).toContain(kept)
    }
  })
})
