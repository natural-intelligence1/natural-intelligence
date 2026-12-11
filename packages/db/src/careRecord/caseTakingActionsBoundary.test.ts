// ─── caseTakingActionsBoundary.test.ts ──────────────────────────────────────
// THE SERVER ACTIONS ARE A SEPARATE ENTRY POINT, SO THEY ARE A SEPARATE GATE.
//
// (workspace)/layout.tsx runs can_access_case_care_profile before any case
// content renders, and that protects the page. It does not protect a server
// action: an action is reachable by anyone who can POST to the route, whether
// or not they ever loaded the page. "Auth is inherited" was the exact mistake
// the workspace layout's own header records having made and corrected.
//
// These checks read the actions file. A unit test with a stubbed client would
// prove the gate refuses when called; only reading the source proves there is
// no path that forgot to call it — including one added long after anyone
// remembers why it mattered.

import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '../../../..')
const ACTIONS = join(
  REPO, 'apps/care/app/cases/[caseId]/(workspace)/intake/actions.ts')

const RAW = readFileSync(ACTIONS, 'utf8')

/** Code with the prose removed: the header explains the rules at length and
 *  names the very things the rules forbid. */
const CODE = RAW
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')

/** Every exported server action, with its parameter list and its body. */
function actions(): Array<{ name: string; params: string; body: string }> {
  const out: Array<{ name: string; params: string; body: string }> = []
  const re = /export async function (\w+)\(([\s\S]*?)\)\s*:\s*Promise</g
  const starts = [...CODE.matchAll(re)]
  starts.forEach((m, i) => {
    const from = m.index! + m[0].length
    const to = i + 1 < starts.length ? starts[i + 1].index! : CODE.length
    out.push({ name: m[1], params: m[2], body: CODE.slice(from, to) })
  })
  return out
}

describe('the actions file exists and is a server module', () => {
  it('is found, so nothing below is vacuously true', () => {
    expect(existsSync(ACTIONS)).toBe(true)
    expect(actions().length).toBeGreaterThanOrEqual(5)
  })

  it("begins with 'use server'", () => {
    expect(RAW.trimStart().startsWith("'use server'")).toBe(true)
  })
})

describe('every action gates before it writes', () => {
  for (const a of actions()) {
    it(`${a.name} establishes authority before touching the store`, () => {
      const gateAt = Math.min(
        ...[/\bgate\(/, /\bintoOpenSession\(/]
          .map((re) => { const m = a.body.match(re); return m ? m.index! : Infinity }),
      )
      expect(gateAt, `${a.name} never gates`).toBeLessThan(Infinity)

      // The first store call must come after it. Not "somewhere in the
      // function" — after, because a write that precedes its own authority
      // check has already happened by the time the check refuses.
      const storeAt = Math.min(
        ...[
          /startCaseTaking\(/, /saveAnswer\(/, /saveObservation\(/,
          /saveSafetyAnswer\(/, /applyTransition\(/, /loadEntries\(/,
          /signOffCaseTakingSession\(/,
        ].map((re) => { const m = a.body.match(re); return m ? m.index! : Infinity }),
      )
      if (storeAt < Infinity) {
        expect(gateAt, `${a.name} writes before it gates`).toBeLessThan(storeAt)
      }
    })
  }

  it('the gate validates the session against the auth server', () => {
    // getUser() checks with Supabase Auth rather than decoding the JWT
    // locally, so a REVOKED session is caught and not merely an expired one.
    expect(CODE).toContain('auth.getUser()')
    expect(CODE).not.toContain('getSession()')
  })

  it('the gate runs the database authority function, not a local guess', () => {
    expect(CODE).toContain('loadCaseWorkspaceHeader')
    expect(CODE).toMatch(/state === 'refused'/)
  })
})

describe('three things no action accepts from the client', () => {
  const identityish = /\b(practitionerId|actorId|updatedBy|userId|signedOffBy|startedBy)\s*[:?]/
  const roleish = /\b(caseRole|role|effectiveRole|teamRole)\s*[:?]/
  const sessionish = /\bsessionId\s*[:?]/

  for (const a of actions()) {
    it(`${a.name} takes no actor identity`, () => {
      // Taken from getUser(). A parameter would be a value worth forging.
      expect(a.params, `${a.name}(${a.params})`).not.toMatch(identityish)
    })

    it(`${a.name} takes no role`, () => {
      // Not a parameter AND not derived here: nothing in the file needs it.
      // 0072 requires has_clinical_case_role on every write and 0066's trigger
      // requires the active Lead to start a consultation, so the database
      // decides. ConsultationCockpit.tsx holds a client-side setCaseRole —
      // harmless while nothing persisted, and it must never reach a write.
      expect(a.params, `${a.name}(${a.params})`).not.toMatch(roleish)
    })

    it(`${a.name} takes no session id`, () => {
      // A practitioner authorised on case A could otherwise name a session
      // belonging to case B, and the policies on case_taking_answers are
      // scoped by session_id — so the open session is looked up from the case
      // that authority was actually checked against.
      expect(a.params, `${a.name}(${a.params})`).not.toMatch(sessionish)
    })
  }

  it('the whole file never derives a case role', () => {
    for (const forbidden of [
      'has_clinical_case_role', 'practitioner_eligibility',
      'activeCaseRole', 'authoriseCaseTakingSignOff',
    ]) {
      expect(CODE, `derives ${forbidden}`).not.toContain(forbidden)
    }
  })
})

describe('it writes as the practitioner', () => {
  it('uses the admin client only inside the gate, never for a write', () => {
    // loadCaseWorkspaceHeader takes it for the read that happens AFTER its own
    // refusal. No store call may receive it.
    const uses = [...CODE.matchAll(/createAdminClient\(\)/g)]
    expect(uses.length, 'more than one admin client use').toBe(1)
    const gateBody = CODE.slice(CODE.indexOf('async function gate('))
    expect(gateBody.indexOf('createAdminClient()')).toBeGreaterThan(-1)

    for (const a of actions()) {
      expect(a.body, `${a.name} uses the admin client`)
        .not.toContain('createAdminClient')
    }
  })

  it('every store call gets the practitioner client', () => {
    expect(CODE).toContain('createServerSupabaseClient()')
    expect(CODE).not.toContain('service_role')
    expect(CODE).not.toContain('SUPABASE_SERVICE_ROLE')
  })
})

describe('signing goes through the one canonical path', () => {
  it('no action mentions a signature column or the signed state as a target', () => {
    expect(CODE).not.toMatch(/signed_off_at/)
    expect(CODE).not.toMatch(/signed_off_by/)
    // 'signed_off' may appear only as a FROM-state or in a refusal message,
    // never as a destination the caller can ask for.
    const move = actions().find((a) => a.name === 'moveConsultation')!
    expect(move.params).not.toMatch(/to:[^)]*'signed_off'/)
  })

  it('signs ONLY by delegating to the canonical path', () => {
    // This rule CHANGED, and the change is the point. It used to read "does
    // not import the signing path", which was right while nothing here
    // signed. The Cockpit must be able to sign, through the canonical
    // operation — so the rule is now delegation rather than abstinence, and
    // what must stay true is that this file performs no signature write of
    // its own.
    expect(CODE).toContain('signOffCaseTakingSession')
    expect(CODE).not.toContain('writeSignature')
  })

  it('performs no signature write of its own', () => {
    // signOffCaseTakingSession owns the UPDATE. The request fields this file
    // fills — signedOffBy, signedOffAt — are that function's API, not column
    // names, which is why the blunt column check still passes on the facts.
    expect(CODE).not.toMatch(/signed_off_at/)
    expect(CODE).not.toMatch(/signed_off_by/)
    expect(CODE).not.toMatch(/from\(\s*['"`]case_taking_sessions/)
    expect(CODE).not.toMatch(/\.update\(/)
  })

  it('gates before the canonical signer is even called', () => {
    const fn = CODE.slice(CODE.indexOf('export async function signOffConsultation'))
    const gateAt = fn.indexOf('gate(caseId)')
    const signAt = fn.indexOf('signOffCaseTakingSession(')
    expect(gateAt).toBeGreaterThan(-1)
    expect(signAt).toBeGreaterThan(gateAt)
  })

  it('cannot sign in another practitioner\'s name', () => {
    // signedOffBy is the gated actor, never an argument. The canonical guard
    // separately refuses actor and signedOffBy differing, so the loop is
    // closed at both ends.
    const fn = CODE.slice(CODE.indexOf('export async function signOffConsultation'))
    expect(fn).toMatch(/signedOffBy:\s*who\.practitionerId/)
    const params = fn.slice(fn.indexOf('(') + 1, fn.indexOf(')'))
    expect(params).not.toMatch(/signedOffBy/)
  })
})

describe('a refusal explains itself without disclosing anything', () => {
  it('has a sentence for every refusal code', () => {
    const block = CODE.slice(CODE.indexOf('REFUSAL_TEXT'))
    for (const code of [
      'auth', 'not_on_case', 'no_open_session', 'refused_by_db',
      'already_open', 'already_signed', 'not_found', 'invalid_entry_shape',
    ]) {
      expect(block, `no message for ${code}`).toContain(code)
    }
  })

  it('tells a practitioner who is not on the team nothing about the case', () => {
    // The layout answers a refusal with notFound(), because "this case exists
    // but you may not see it" is itself a disclosure about someone else's care
    // relationships. The action's wording must not undo that.
    const text = CODE.slice(CODE.indexOf('not_on_case:'), CODE.indexOf('no_open_session:'))
    expect(text).not.toMatch(/exists|belongs|another practitioner|not your/i)
  })
})
