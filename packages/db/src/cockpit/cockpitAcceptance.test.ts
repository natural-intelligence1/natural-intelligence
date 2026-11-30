// ─── WP3 §16 — Admin Cockpit acceptance tests ────────────────────────────────
//
// Six groups: administrator security, eligibility presentation, cast
// operations, role boundaries, the banner and switch, and regression.
//
// WHY SOME OF THESE READ SOURCE FILES
//
// Several properties WP3 has to guarantee are structural rather than
// behavioural — "every Cockpit route proves the viewer is an admin", "no
// eligibility rule is spelled in TypeScript", "the cast definition contains no
// fabricated professional evidence". A behavioural test cannot show the
// absence of a thing across a whole surface; reading the sources can.
//
// They live in packages/db because vitest already runs here. The alternative
// was adding a test runner and config to the admin app, which is a larger
// change than the tests are worth, and the import direction only exists inside
// a test.

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  TEST_CAST, TEAM_SLOTS, COCKPIT_ROLES, COCKPIT_AUDIT_ACTIONS,
  filterPeople, searchPeople, explainAssignmentError,
  type PersonRow,
} from './adminCockpit'
import {
  AUTHORITY_LABEL, AUTHORITY_IS_CURRENT, BLOCKER_TEXT, NEVER_OVERRIDDEN_BLOCKERS,
} from './authority'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '../../../..')
const ADMIN_APP = join(ROOT, 'apps/admin')
const M0071 = join(ROOT, 'supabase/migrations/0071_effective_test_authority.sql')
const SCAFFOLD = join(HERE, '__fixtures__/effectiveAuthorityScaffold.sql')

const read = (p: string) => readFileSync(p, 'utf8')

/**
 * Source with comments removed.
 *
 * Any test asserting that something is ABSENT must look at code, not prose.
 * Both of these files legitimately DISCUSS the thing they must not do — the
 * banner's header explains why it never touches localStorage, and the cast
 * definition names the blockers it deliberately leaves unset — and a raw
 * substring match scored that documentation as a violation.
 *
 * The `(?<!:)` guard keeps `https://` out of the line-comment rule.
 */
/** SQL with its -- comments removed. codeOnly() understands JavaScript
 *  comments; a .sql file needs its own, or the prose explaining what a
 *  migration deliberately does NOT do reads as if it does it. */
const sqlOnly = (p: string) =>
  read(p).split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')

const codeOnly = (p: string) =>
  read(p)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(?<!:)\/\/.*$/gm, '')

/** Every page behind the Cockpit, by its route file. */
const COCKPIT_PAGES = [
  'app/(protected)/people/page.tsx',
  'app/(protected)/people/[userId]/page.tsx',
  'app/(protected)/cases/page.tsx',
  'app/(protected)/cases/[caseId]/page.tsx',
  'app/(protected)/testing-mode/page.tsx',
]

/** The fixture-backed visual preview. Deliberately NOT in COCKPIT_PAGES: it is
 *  dev-only and unauthenticated by design, and has its own stricter tests. */
const VISUAL_PREVIEW = 'app/dev/cockpit-visual/page.tsx'

// ─── 1. Administrator security ───────────────────────────────────────────────

describe('§16.1 administrator security', () => {
  it('has every Cockpit page on disk', () => {
    for (const p of COCKPIT_PAGES) {
      expect(existsSync(join(ADMIN_APP, p)), p).toBe(true)
    }
  })

  it('proves the viewer is an administrator on every Cockpit page', () => {
    // The (protected) layout already checks. These pages check AGAIN, because
    // a layout is not a security boundary a route should lean on: a future
    // refactor that moves a page out of the group would silently expose it.
    for (const p of COCKPIT_PAGES) {
      const src = read(join(ADMIN_APP, p))
      expect(src, `${p} must read the signed-in user`).toContain('auth.getUser()')
      expect(src, `${p} must redirect an unauthenticated viewer`).toMatch(/redirect\('\/login'\)/)
      expect(src, `${p} must check the admin role`).toMatch(/role !== 'admin'/)
    }
  })

  it('re-proves administrator status inside every write action', () => {
    const src = read(join(ADMIN_APP, 'app/actions/cockpit.ts'))
    const names = [...src.matchAll(/export async function (\w+)/g)].map((m) => m[1])

    // Sanity: the actions we expect to exist, do.
    for (const expected of [
      'assignCaseRole', 'endCaseRole', 'setTestingMode',
      'setNewCaseDefault', 'loadTestCast', 'clearTestCast',
    ]) {
      expect(names, 'missing action').toContain(expected)
    }

    // Each action body must call requireAdmin(). A server action is a POST
    // endpoint; "the page checked" is not a defence it can rely on.
    for (const name of names) {
      const start = src.indexOf(`export async function ${name}`)
      const next = names
        .map((n) => src.indexOf(`export async function ${n}`))
        .filter((i) => i > start)
        .sort((a, b) => a - b)[0] ?? src.length
      const body = src.slice(start, next)
      expect(body, `${name} must call requireAdmin()`).toContain('requireAdmin()')
    }
  })

  it('mutates AS THE ADMINISTRATOR wherever RLS allows it', () => {
    // This is not a style preference. enforce_case_team_role_rules() grants a
    // Founder-authorised test assignment only when auth.uid() is a non-null
    // admin. Written as the service role, auth.uid() is NULL, that branch can
    // never be true, and EVERY test assignment is refused — the precise thing
    // testing mode exists to permit. The same NULL left ended roles audited
    // with actor_id = NULL and let both designation guards skip their
    // administrator check.
    const src = codeOnly(join(ADMIN_APP, 'app/actions/cockpit.ts'))

    // case_team_roles and profiles both carry an is_admin() policy, so every
    // write to them must go through the acting client.
    for (const m of src.matchAll(/await\s+(\w+(?:\.\w+)?)\s*\n?\s*\.?from\('(case_team_roles|profiles)'\)([\s\S]{0,120}?)(insert|update|delete)\(/g)) {
      const [, client, table, , verb] = m
      expect(client, `${verb} on ${table} must act as the admin, not ${client}`)
        .toBe('who.acting')
    }

    // And the supplementary audit row must be gone: one event, one row.
    expect(src, 'the supplementary end-audit row should no longer exist')
      .not.toContain('cockpit.case_role.ended_by')
  })

  it('names a reason wherever it still uses the service role', () => {
    // The service role is legitimate where no admin policy exists, but each
    // such use must say so — an unexplained `who.service` is how the
    // attribution gap gets reintroduced.
    const raw = read(join(ADMIN_APP, 'app/actions/cockpit.ts'))
    const lines = raw.split('\n')
    lines.forEach((line, i) => {
      if (!/=\s*who\.service\b/.test(line)) return
      const preamble = lines.slice(Math.max(0, i - 12), i).join('\n')
      expect(
        /SERVICE ROLE|service role|service_role/i.test(preamble),
        `line ${i + 1} takes the service client with no stated reason`,
      ).toBe(true)
    })
  })

  it('keeps the visual preview absent in production and free of real data', () => {
    const src = codeOnly(join(ADMIN_APP, VISUAL_PREVIEW))

    // 1. Absent in Production AND in preview builds — a 404, not a 403.
    expect(src).toContain('isDevOnlyEnvironment()')
    expect(src).toMatch(/if \(!isDevOnlyEnvironment\(\)\) notFound\(\)/)

    // 2. It cannot disclose anything even if it did render: no database client,
    //    no request context, no session. Every value in it is a literal.
    //    Either property alone would be sufficient; both are required.
    for (const forbidden of [
      'createAdminClient', 'createServerSupabaseClient',
      'auth.getUser', 'cookies(', 'headers(',
    ]) {
      expect(src, `the visual preview must not use ${forbidden}`).not.toContain(forbidden)
    }

    // 3. It must say what kind of evidence it is, inside the screenshot.
    expect(src).toMatch(/not end-to-end/i)
  })

  it('exempts exactly one path from the auth middleware, under a dev-only gate', () => {
    const src = codeOnly(join(ADMIN_APP, 'middleware.ts'))

    // The exemption must be gated. An ungated early return here would be a
    // genuine production authentication bypass.
    expect(src).toMatch(/isDevOnlyEnvironment\(\)/)
    expect(src).toMatch(
      /pathname === DEV_VISUAL_PREVIEW && isDevOnlyEnvironment\(\)/,
    )
    expect(src).toContain("'/dev/cockpit-visual'")

    // And it must be the ONLY early return before the session check. Counting
    // them is what stops a second, less careful exemption being added later.
    const beforeSessionCheck = src.slice(0, src.indexOf('createServerClient('))
    const earlyReturns = beforeSessionCheck.match(/return\s+NextResponse/g) ?? []
    expect(earlyReturns, 'exactly one pre-auth early return is permitted')
      .toHaveLength(1)

    // The public route list must not have grown.
    expect(src).toMatch(/PUBLIC_ROUTES = \['\/login', '\/auth\/callback'\]/)
  })

  it('never reaches the service role from a client component', () => {
    // A 'use client' file that imported the db root barrel would pull
    // next/headers and node:crypto into the browser bundle — and would break
    // the production build while type-check and the dev server stayed silent.
    const clientFiles = [
      'app/(protected)/people/[userId]/AssignToCaseForm.tsx',
      'app/(protected)/cases/[caseId]/SlotPanel.tsx',
      'app/(protected)/testing-mode/SwitchControls.tsx',
      'app/(protected)/testing-mode/CastControls.tsx',
    ]
    for (const f of clientFiles) {
      expect(
        read(join(ADMIN_APP, f)).startsWith("'use client'"),
        `${f} should be a client component`,
      ).toBe(true)
      const src = codeOnly(join(ADMIN_APP, f))
      expect(src, `${f} must not create an admin client`).not.toContain('createAdminClient')
      // A value import from the root barrel is the trap. Type-only is fine.
      const valueImport = /import\s+\{(?![^}]*\btype\b)[^}]*\}\s+from\s+'@natural-intelligence\/db'/
      expect(src, `${f} must not value-import the server-only root barrel`)
        .not.toMatch(valueImport)
    }
  })
})

// ─── 2. Eligibility presentation ─────────────────────────────────────────────

describe('§16.2 eligibility presentation', () => {
  it('spells no eligibility rule in TypeScript', () => {
    // The module that CLASSIFIES must not contain the blocker vocabulary it
    // classifies against. If a scope list were restated here it could drift
    // from the database, and the screen's answer would be the one people saw.
    const src = codeOnly(join(HERE, 'adminCockpit.ts'))
    const scopeCodes = [
      'practitioner_class_not_set', 'credential_missing', 'credentials_not_verified',
      'scope_missing', 'scope_not_approved', 'scope_role_not_permitted',
      'indemnity_missing', 'indemnity_unverified', 'indemnity_requirement_unknown',
      'indemnity_insufficient', 'no_current_agreement_acceptance',
    ]
    for (const code of scopeCodes) {
      expect(src, `adminCockpit.ts must not restate the blocker ${code}`).not.toContain(code)
    }
    // It must instead ask the database for the scope.
    expect(src).toContain('overridable_eligibility_blockers')
  })

  it('keeps the client-safe authority module free of imports', () => {
    const src = read(join(HERE, 'authority.ts'))
    expect(src).not.toMatch(/^\s*import\s/m)
  })

  it('has readable text for every blocker the database can return', () => {
    for (const code of NEVER_OVERRIDDEN_BLOCKERS) {
      expect(BLOCKER_TEXT[code], `no wording for ${code}`).toBeTruthy()
    }
    expect(BLOCKER_TEXT.eligibility_unavailable).toBeTruthy()
  })

  it('words an adverse finding differently from absent evidence', () => {
    // Absent evidence says "not recorded / not yet". An adverse finding must
    // say it is never overridden, because that is the distinction that governs
    // whether testing mode can touch it.
    for (const code of ['dbs_outstanding', 'credential_revoked', 'scope_suspended']) {
      expect(BLOCKER_TEXT[code].toLowerCase()).toContain('never overridden')
    }
    expect(BLOCKER_TEXT.credential_missing.toLowerCase()).not.toContain('never overridden')
  })

  it('labels every authority state, and marks only two as current', () => {
    const states = Object.keys(AUTHORITY_IS_CURRENT) as (keyof typeof AUTHORITY_IS_CURRENT)[]
    for (const s of states) expect(AUTHORITY_LABEL[s]).toBeTruthy()
    expect(states.filter((s) => AUTHORITY_IS_CURRENT[s]))
      .toEqual(['ELIGIBLE', 'OVERRIDE_ACTIVE'])
  })

  it('never presents the hypothetical state as current authority', () => {
    expect(AUTHORITY_IS_CURRENT.WOULD_BE_ELIGIBLE).toBe(false)
    expect(AUTHORITY_LABEL.WOULD_BE_ELIGIBLE).toMatch(/would be/i)
    expect(AUTHORITY_LABEL.WOULD_BE_ELIGIBLE).toMatch(/if enabled and assigned/i)
  })

  it('shows an unestablished category as not set, never as blank', () => {
    const src = read(join(ADMIN_APP, 'app/(protected)/people/page.tsx'))
    expect(src).toContain('Not set')
    expect(src).toContain('practitionerCategory === null')
  })
})

// ─── 3. Cast operations ──────────────────────────────────────────────────────

describe('§16.3 test cast operations', () => {
  it('defines exactly four controlled identities on controlled aliases', () => {
    expect(TEST_CAST).toHaveLength(4)
    for (const m of TEST_CAST) {
      expect(m.email).toMatch(/^ni-test-[a-z]+@natural-intelligence\.uk$/)
    }
    expect(new Set(TEST_CAST.map((m) => m.email)).size).toBe(4)
    expect(new Set(TEST_CAST.map((m) => m.slot)).size).toBe(4)
  })

  it('fabricates no professional evidence in the cast definition', () => {
    const forbidden = [
      'category', 'registration', 'registrationBody', 'registrationNumber',
      'dbs', 'dbsStatus', 'indemnity', 'insurance', 'scope', 'qualification',
      'credential', 'trustLevel', 'tier',
    ]
    for (const m of TEST_CAST) {
      for (const key of Object.keys(m)) {
        expect(forbidden, `cast member ${m.slot} carries ${key}`).not.toContain(key)
      }
    }
  })

  it('fabricates no professional evidence when it writes the practitioner row', () => {
    // The loader moved from a TypeScript loop into load_test_cast(), because
    // all-or-nothing is not achievable from a client with no transaction. The
    // guard follows it: the practitioner insert is now SQL, and it must still
    // set nothing professional.
    const sql = sqlOnly(join(ROOT, 'supabase/migrations/0075_attribution_must_be_earned.sql'))
    const start = sql.indexOf('insert into public.practitioners')
    expect(start, 'load_test_cast must insert a practitioner row').toBeGreaterThan(-1)
    const insert = sql.slice(start, sql.indexOf(';', start))
    for (const col of [
      'category', 'registration_body', 'registration_number', 'registration_status',
      'dbs_status', 'dbs_checked_at', 'insurance_provider', 'insurance_expiry',
      'indemnity_required', 'scope_of_practice', 'scope_status',
      'credentials_verification_status', 'practitioner_tier', 'trust_level',
    ]) {
      expect(insert, `the cast loader must not set ${col}`).not.toContain(col)
    }
  })

  it('loads the cast in ONE call, so a failure cannot leave it half-built', () => {
    const src = codeOnly(join(ADMIN_APP, 'app/actions/cockpit.ts'))
    // One RPC, not a loop of writes. The loop that remains provisions auth
    // accounts, which is not SQL and is idempotent rather than atomic.
    expect(src).toContain("rpc('load_test_cast'")
    const start = src.indexOf('export async function loadTestCast')
    const body = src.slice(start, src.indexOf('export async function clearTestCast'))
    for (const forbidden of [
      "from('case_team_roles')", "from('client_practitioner_links')",
      "from('practitioners').insert", "from('profiles')\n      .update",
    ]) {
      expect(body, `assembly must happen in SQL, not via ${forbidden}`)
        .not.toContain(forbidden)
    }
  })

  it('never logs or returns a cast password', () => {
    const src = codeOnly(join(ADMIN_APP, 'app/actions/cockpit.ts'))
    // A generated password is fine; printing or returning one is not.
    expect(src).toContain('password:')
    expect(src).not.toMatch(/console\.(log|info|warn|error)\([^)]*password/i)
    expect(src).not.toMatch(/message:[^\n]*password/i)
  })

  it('clears the cast by ENDING roles, never deleting them', () => {
    // Also now SQL. clear_test_cast() must set ended_at and must contain no
    // delete of a role or a care link anywhere.
    const sql = sqlOnly(join(ROOT, 'supabase/migrations/0075_attribution_must_be_earned.sql'))
    const start = sql.indexOf('function public.clear_test_cast')
    expect(start, 'clear_test_cast must exist').toBeGreaterThan(-1)
    const body = sql.slice(start)
    expect(body).toContain('ended_at = now()')
    expect(body, 'clearing must never delete a row')
      .not.toMatch(/delete\s+from\s+public\.(case_team_roles|client_practitioner_links)/i)

    // And it must stay usable with the switch off: withdrawing authority must
    // not depend on the thing being withdrawn.
    expect(body, 'clearing must not require testing mode to be on')
      .not.toContain('testing_mode_off')
  })

  it('keeps the care-link policy to the operations it can justify', () => {
    // FOR ALL would hand administrators a DELETE they must not have: a care
    // link records who was responsible and when, so it is ended, never removed.
    const sql = sqlOnly(join(ROOT, 'supabase/migrations/0074_admin_may_create_care_link.sql'))
    expect(sql, '0074 must not grant FOR ALL').not.toMatch(/for\s+all/i)
    for (const cmd of ['for select', 'for insert', 'for update']) {
      expect(sql.toLowerCase(), `0074 should grant ${cmd}`).toContain(cmd)
    }
    expect(sql.toLowerCase(), '0074 must never grant delete').not.toContain('for delete')
  })

  it('withholds loading until the aliases are confirmed', () => {
    const src = read(join(ADMIN_APP, 'app/actions/cockpit.ts'))
    expect(src).toContain('castAliasesConfirmed()')
    const env = read(join(ADMIN_APP, 'lib/runtimeEnv.ts'))
    // Default MUST be off: an unset variable may not enable provisioning.
    expect(env).toContain("=== 'true'")
  })

  it('requires an explained end for every role it ends', () => {
    const src = read(join(ADMIN_APP, 'app/actions/cockpit.ts'))
    const start = src.indexOf('export async function endCaseRole')
    const body = src.slice(start, src.indexOf('export async function', start + 10))
    expect(body).toContain('end_reason')
    expect(body, 'an unexplained end must be refused').toMatch(/if \(!reason\)/)
  })
})

// ─── 4. Role boundaries ──────────────────────────────────────────────────────

describe('§16.4 role boundaries', () => {
  it('maps five Founder-facing slots onto real database roles', () => {
    expect(TEAM_SLOTS).toHaveLength(5)
    for (const s of TEAM_SLOTS) {
      expect(COCKPIT_ROLES, `slot ${s.slot} writes an unknown role`).toContain(s.role)
    }
  })

  it('keeps the Coach non-clinical and everything else clinical', () => {
    const coach = TEAM_SLOTS.find((s) => s.slot === 'coach')!
    expect(coach.role).toBe('contributor')
    expect(coach.clinical).toBe(false)
    for (const s of TEAM_SLOTS.filter((x) => x.slot !== 'coach')) {
      expect(s.clinical, `${s.slot} should be clinical`).toBe(true)
    }
    const castCoach = TEST_CAST.find((m) => m.slot === 'coach')!
    expect(castCoach.clinical).toBe(false)
    expect(castCoach.role).toBe('contributor')
  })

  it('treats both student slots as needing a supervisor', () => {
    for (const m of TEST_CAST.filter((x) => x.role === 'student')) {
      expect(m.needsSupervisor, `${m.slot} is a student role`).toBe(true)
    }
    const specialist = TEST_CAST.find((m) => m.slot === 'specialist')!
    expect(specialist.needsSupervisor).toBe(false)
  })

  it('names the database role each slot writes, on screen', () => {
    // So nobody has to guess which stored value a Founder-facing slot means.
    const src = read(join(ADMIN_APP, 'app/(protected)/cases/[caseId]/SlotPanel.tsx'))
    expect(src).toContain('writes ${teamRole}')
  })
})

// ─── 5. Banner and switch ────────────────────────────────────────────────────

describe('§16.5 banner and switch', () => {
  const banner = () => codeOnly(join(ADMIN_APP, 'app/components/TestingModeBanner.tsx'))

  it('renders all three states, and treats none of them as silent', () => {
    const src = banner()
    expect(src).toContain("state.status === 'unknown'")
    expect(src).toContain("state.status === 'on'")
    // The OFF branch must render something. The original bug was a bare
    // `if (!state.enabled) return null`, which made a failed read invisible.
    expect(src, 'OFF must not return null').not.toMatch(/if \(!state\.enabled\) return null/)
    expect(src).toContain('Normal authority')
  })

  it('shouts rather than whispers when the state is unknown', () => {
    const src = banner()
    const start = src.indexOf("state.status === 'unknown'")
    const body = src.slice(start, start + 1800)
    expect(body, 'unknown must interrupt, not merely inform').toContain('role="alert"')
  })

  it('is rendered on every protected admin surface', () => {
    const layout = read(join(ADMIN_APP, 'app/(protected)/layout.tsx'))
    expect(layout).toContain('<TestingModeBanner')
    expect(layout).toContain('getTestingMode')
  })

  it('never reads the switch from an environment variable or browser storage', () => {
    for (const f of [
      'app/components/TestingModeBanner.tsx',
      'app/(protected)/testing-mode/SwitchControls.tsx',
    ]) {
      const src = codeOnly(join(ADMIN_APP, f))
      expect(src, `${f} must not read the switch from the environment`)
        .not.toMatch(/process\.env\.\w*TESTING/i)
      expect(src, `${f} must not cache the switch client-side`)
        .not.toMatch(/localStorage|sessionStorage|document\.cookie/)
    }
  })

  it('makes turning the switch OFF unconditionally available', () => {
    // The asymmetry IS the safety property. Every condition that might tempt
    // one to disable the OFF control is a condition in which it is most needed.
    const src = codeOnly(join(ADMIN_APP, 'app/(protected)/testing-mode/SwitchControls.tsx'))
    const offStart = src.indexOf("enabled: 'false'")
    const offBlock = src.slice(Math.max(0, offStart - 400), offStart + 200)
    // Only the in-flight guard may disable it.
    expect(offBlock).toContain('disabled={pending}')
    expect(offBlock).not.toContain('enablingAvailable')
    expect(offBlock).not.toMatch(/status === 'unknown'/)
  })

  it('withholds enabling outside a provably local development context', () => {
    const actions = codeOnly(join(ADMIN_APP, 'app/actions/cockpit.ts'))
    // Gated on the ONE canonical environment answer, not a second local copy.
    expect(actions).toMatch(/if \(desired && !isDevOnlyEnvironment\(\)\)/)
    expect(actions).toContain("from '@natural-intelligence/db/environment'")

    // And there must be no competing definition in the admin app, because two
    // answers to "may I do this?" is how two parts of a system disagree.
    const env = codeOnly(join(ADMIN_APP, 'lib/runtimeEnv.ts'))
    expect(env, 'the admin app must not define its own production check')
      .not.toContain('isProductionRuntime')
  })

  it('uses an environment guard that fails closed, including on previews', () => {
    const src = codeOnly(join(HERE, '../environment.ts'))
    expect(src).toContain("env.VERCEL_ENV === 'production'")
    expect(src).toContain("env.NODE_ENV === 'production'")
    // Only development or test may pass. Absent or unrecognised must refuse.
    expect(src).toMatch(/return env\.NODE_ENV === 'development' \|\| env\.NODE_ENV === 'test'/)
  })

  it('withholds authority-sensitive actions while the state is unknown', () => {
    const actions = read(join(ADMIN_APP, 'app/actions/cockpit.ts'))
    expect(actions).toContain('authorityActionsBlocked')
    for (const p of [
      'app/(protected)/people/[userId]/page.tsx',
      'app/(protected)/cases/[caseId]/page.tsx',
    ]) {
      expect(read(join(ADMIN_APP, p)), `${p} must withhold actions`)
        .toContain('authorityActionsBlocked')
    }
  })
})

// ─── 6. Regression, against the real migration ───────────────────────────────

describe('§16.6 regression — the override scope, as 0071 actually defines it', () => {
  let db: PGlite

  beforeAll(async () => {
    db = new PGlite()
    const strip = (p: string) =>
      read(p).split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')
    await db.exec(read(SCAFFOLD))
    await db.exec(strip(M0071))
  }, 60_000)

  afterAll(async () => { await db?.close() })

  it('never lists an adverse finding as overridable', async () => {
    // This is the claim the whole testing-mode design rests on, checked
    // against the migration rather than against a copy of the list.
    const r = await db.query<{ scope: string[] }>(
      'select overridable_eligibility_blockers() as scope',
    )
    const scope = r.rows[0].scope
    expect(scope.length).toBeGreaterThan(0)
    for (const adverse of NEVER_OVERRIDDEN_BLOCKERS) {
      expect(scope, `${adverse} must NEVER be overridable`).not.toContain(adverse)
    }
  })

  it('has readable wording for every blocker the database says is overridable', async () => {
    const r = await db.query<{ scope: string[] }>(
      'select overridable_eligibility_blockers() as scope',
    )
    for (const code of r.rows[0].scope) {
      expect(BLOCKER_TEXT[code], `no wording for the overridable blocker ${code}`).toBeTruthy()
    }
  })

  it('audits under the action names the database actually writes', async () => {
    // COCKPIT_AUDIT_ACTIONS used to hold invented `cockpit.*` names that no
    // trigger ever wrote, so the audit panel would have shown nothing.
    const r = await db.query<{ def: string }>(`
      select pg_get_functiondef(p.oid) as def from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'audit_case_team_role_change'
    `)
    if (r.rows.length > 0) {
      const def = r.rows[0].def
      expect(def).toContain('case_team_role.assigned')
      expect(def).toContain('case_team_role.ended')
      expect(COCKPIT_AUDIT_ACTIONS).toContain('case_team_role.assigned')
      expect(COCKPIT_AUDIT_ACTIONS).toContain('case_team_role.ended')
    }
    expect(COCKPIT_AUDIT_ACTIONS).toContain('testing_mode.changed')
  })
})

// ─── People filtering, and refusal wording ───────────────────────────────────

describe('§16.7 people overview and refusal wording', () => {
  const person = (p: Partial<PersonRow>): PersonRow => ({
    id: 'x', fullName: 'A', accountRole: 'user', isTestData: false,
    isPractitioner: false, practitionerCategory: null, practitionerStatus: null,
    practitionerActive: null, activeRoles: [],
    ...p,
  })

  const people: PersonRow[] = [
    person({ id: '1', fullName: 'Client One', accountRole: 'user' }),
    person({ id: '2', fullName: 'Prac Two', accountRole: 'practitioner', isPractitioner: true, practitionerCategory: 'registered_professional' }),
    person({ id: '3', fullName: 'Student Three', accountRole: 'practitioner', isPractitioner: true, activeRoles: [{ caseId: 'c', role: 'student' }] }),
    person({ id: '4', fullName: 'Coach Four', accountRole: 'practitioner', isPractitioner: true, activeRoles: [{ caseId: 'c', role: 'contributor' }] }),
    person({ id: '5', fullName: 'Admin Five', accountRole: 'admin' }),
    person({ id: '6', fullName: 'Test Six', accountRole: 'practitioner', isPractitioner: true, isTestData: true }),
  ]
  const eligible = new Set(['2'])

  it('buckets people the way the records actually say', () => {
    expect(filterPeople(people, 'clients', eligible).map((p) => p.id)).toEqual(['1'])
    expect(filterPeople(people, 'administrators', eligible).map((p) => p.id)).toEqual(['5'])
    expect(filterPeople(people, 'students', eligible).map((p) => p.id)).toEqual(['3'])
    expect(filterPeople(people, 'coaches', eligible).map((p) => p.id)).toEqual(['4'])
    expect(filterPeople(people, 'test', eligible).map((p) => p.id)).toEqual(['6'])
    expect(filterPeople(people, 'eligible', eligible).map((p) => p.id)).toEqual(['2'])
    expect(filterPeople(people, 'all', eligible)).toHaveLength(6)
  })

  it('counts only practitioners as not eligible', () => {
    // A client is not "not eligible" — the question does not apply to them.
    const notEligible = filterPeople(people, 'not_eligible', eligible)
    expect(notEligible.every((p) => p.isPractitioner)).toBe(true)
    expect(notEligible.map((p) => p.id)).not.toContain('1')
  })

  it('searches name, account role and category', () => {
    expect(searchPeople(people, 'coach').map((p) => p.id)).toEqual(['4'])
    expect(searchPeople(people, 'admin').map((p) => p.id)).toEqual(['5'])
    expect(searchPeople(people, 'registered').map((p) => p.id)).toEqual(['2'])
    expect(searchPeople(people, '  ')).toHaveLength(6)
  })

  it('explains a refusal in words, and keeps what was missing', () => {
    const msg = explainAssignmentError(
      'practitioner is not assignable as lead: credential_missing, indemnity_missing',
    )
    expect(msg).toMatch(/does not meet the requirements/i)
    expect(msg).toContain('credential_missing')
    expect(msg).toMatch(/never an adverse finding/i)

    expect(explainAssignmentError('duplicate key value violates unique constraint "uniq_active_lead_per_case"'))
      .toMatch(/already has an active Lead/i)
    expect(explainAssignmentError('supervisor must hold an active role'))
      .toMatch(/named supervisor/i)
    expect(explainAssignmentError('NI Verified Practitioner cannot be sole lead'))
      .toMatch(/never relaxed by testing mode/i)
  })

  it('passes an unrecognised refusal through rather than swallowing it', () => {
    expect(explainAssignmentError('some novel database error')).toBe('some novel database error')
  })
})
