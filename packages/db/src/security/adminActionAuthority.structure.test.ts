// ─── Every admin server action proves its own authority ──────────────────────
//
// WHY A STRUCTURAL TEST. middleware.ts admits any session and says so: "Role
// check happens in the protected layout (server component), not here." A
// layout guards a PAGE. A server action executes on a POST to the route, and
// the layout's redirect runs when the route re-renders — after the mutation.
//
// Six actions were relying on that inheritance: createResource, updateResource,
// createEvent, updateEvent, saveAdminNotes and updateSupportStatus. Each
// checked `if (!user) throw`, which proves a session exists and nothing about
// whose it is, then mutated through createAdminClient() — the service role, so
// RLS does not stand behind it either. Four write public-facing content with a
// status taken from the submitted form.
//
// This test fails if a new action joins them.

import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const REPO = new URL('../../../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const ADMIN = join(REPO, 'apps', 'admin', 'app')

/** Anything that establishes the caller is an ADMINISTRATOR, not merely signed in. */
const AUTHORITY_PROOFS = [
  'requireAdminContext',   // the shared helper
  'requireAdmin',          // the per-file helpers that predate it
]

/** A session check that is NOT an authority check. Named so it reads clearly. */
const AUTHENTICATION_ONLY = /if \(!user\) throw new Error\('Unauthenticated'\)/

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else if (entry === 'actions.ts' || entry === 'cockpit.ts') out.push(full)
  }
  return out
}

/** Source with comments stripped, so prose about a pattern is not the pattern. */
function codeOf(path: string): string {
  return readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
}

const files = walk(ADMIN).filter((f) => codeOf(f).includes("'use server'") || codeOf(f).includes('"use server"'))

describe('admin server actions', () => {
  it('finds the action files at all — a passing sweep over nothing proves nothing', () => {
    expect(files.length).toBeGreaterThanOrEqual(8)
  })

  it('every file with exported actions proves administrative authority', () => {
    const offenders = files
      .filter((f) => /^export async function/m.test(codeOf(f)))
      .filter((f) => !AUTHORITY_PROOFS.some((p) => codeOf(f).includes(p)))
      .map((f) => relative(REPO, f).replace(/\\/g, '/'))
    expect(offenders).toEqual([])
  })

  it('no action file relies on a bare session check as its only gate', () => {
    const offenders = files
      .filter((f) => AUTHENTICATION_ONLY.test(codeOf(f)))
      .filter((f) => !AUTHORITY_PROOFS.some((p) => codeOf(f).includes(p)))
      .map((f) => relative(REPO, f).replace(/\\/g, '/'))
    expect(offenders).toEqual([])
  })

  it('no action file reaches for the service role without proving authority first', () => {
    const offenders = files
      .filter((f) => codeOf(f).includes('createAdminClient'))
      .filter((f) => !AUTHORITY_PROOFS.some((p) => codeOf(f).includes(p)))
      .map((f) => relative(REPO, f).replace(/\\/g, '/'))
    expect(offenders).toEqual([])
  })

  it('the shared helper refuses an unreadable profile rather than passing it', () => {
    const helper = codeOf(join(ADMIN, 'lib', 'adminAuthority.ts'))
    expect(helper).toMatch(/if \(error\) throw/)
    expect(helper).toMatch(/profile\?\.role !== 'admin'/)
  })

  it('the shared helper hands back an auditor bound to the verified identity', () => {
    expect(codeOf(join(ADMIN, 'lib', 'adminAuthority.ts')))
      .toMatch(/strictAuditorFor\(supabase, adminClient\)/)
  })
})

// ─── The session itself ──────────────────────────────────────────────────────
// The sweep above walks actions.ts and cockpit.ts. app/actions/auth.ts is
// neither, which is exactly why this hole went unseen: adminLogin cannot prove
// administrative authority before the fact — it is the thing that establishes
// the session — so it needs its own assertion, not inclusion in the sweep.
describe('audit failures are not silent', () => {
  // recordAdminAction RETURNS { recorded: false, reason } so a caller can
  // decide; every admin action ignored it, and every one audits AFTER its
  // mutation. A refused audit_logs insert therefore left a material change
  // with no row and no signal at all. strictAuditorFor throws instead.
  it('no admin action file reaches for the non-throwing auditor', () => {
    const offenders = files.filter((f) => /[^t]auditorFor\s*\(/.test(codeOf(f)))
    expect(offenders.map((f) => relative(REPO, f))).toEqual([])
  })

  it('the shared helper hands back the throwing auditor', () => {
    const helper = codeOf(join(ADMIN, 'lib', 'adminAuthority.ts'))
    expect(helper).toContain('strictAuditorFor')
    expect(helper).not.toMatch(/[^t]auditorFor\s*\(/)
  })
})

describe('the admin login', () => {
  const authSrc = codeOf(join(ADMIN, 'actions', 'auth.ts'))

  it('is where it is expected to be', () => {
    expect(authSrc).toContain('adminLogin')
  })

  it('checks the role after signing in, not merely that sign-in succeeded', () => {
    expect(authSrc).toMatch(/role/)
    expect(authSrc).toMatch(/!==\s*'admin'/)
  })

  it('signs a non-administrator back out rather than leaving a half-session', () => {
    const gate = authSrc.slice(authSrc.indexOf("!== 'admin'"))
    expect(gate).toMatch(/signOut\(\)/)
  })

  it('treats an unreadable profile as not-an-admin', () => {
    expect(authSrc).toMatch(/profileError\s*\|\|/)
  })
})

describe('the guard itself can fail', () => {
  it('detects a file that mutates through the service role with no authority proof', () => {
    const planted = `'use server'
import { createAdminClient } from '@natural-intelligence/db'
export async function doSomething() {
  const adminClient = createAdminClient()
  await adminClient.from('resources').insert({ title: 'x' })
}`
    const stripped = planted.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
    expect(stripped.includes('createAdminClient')).toBe(true)
    expect(AUTHORITY_PROOFS.some((p) => stripped.includes(p))).toBe(false)
  })

  it('does not count a mention in a comment as a proof', () => {
    const planted = `'use server'
// This file would normally call requireAdminContext but does not.
import { createAdminClient } from '@natural-intelligence/db'
export async function doSomething() { createAdminClient() }`
    const stripped = planted.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
    expect(AUTHORITY_PROOFS.some((p) => stripped.includes(p))).toBe(false)
  })
})
