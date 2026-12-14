// ─── Revoking from PUBLIC does not revoke from anon ──────────────────────────
//
// Supabase grants EXECUTE on functions in `public` to the anon, authenticated
// and service_role ROLES explicitly — not through the PUBLIC pseudo-role. So
//
//     revoke all on function public.f(uuid) from public;
//
// strips a grant that was never the one doing the work and leaves anon's in
// place. 0075 knew this and wrote two lines per function. 0077 wrote one, and
// shipped three anon-executable security-definer functions to Production, one
// of which answered a question about a real client's consent posture.
//
// The test is deliberately scoped to functions a migration TRIED to restrict:
// a `revoke ... from public` is the author stating an intent to withhold. If
// that intent is stated, it has to be carried out against the role that
// actually holds the grant. Migrations that never revoke at all are a separate
// question and are not indicted here.
//
// Evaluated across the whole migration set rather than per file, because a
// later migration legitimately completes an earlier one's revoke — which is
// exactly what 0078 does for 0077.

import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const REPO = new URL('../../../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const MIGRATIONS = join(REPO, 'supabase', 'migrations')

const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()

/** Strip -- comments so the prose explaining the trap is not mistaken for the fix. */
function codeOf(file: string): string {
  return readFileSync(join(MIGRATIONS, file), 'utf8')
    .split('\n')
    .filter((l) => !/^\s*--/.test(l))
    .join('\n')
}

const all = files.map(codeOf).join('\n')

/**
 * Revoked from PUBLIC in a migration file, but no such function exists in
 * Production — so 0078 deliberately leaves it out: `revoke` on a function that
 * is not there aborts the migration. Verified against pg_proc, not assumed.
 */
const NOT_IN_PRODUCTION = new Set(['is_intake_preview_account'])

/** Bare function names appearing in `revoke ... on function public.NAME(...) from ROLE`. */
function revokedFrom(role: string): Set<string> {
  const names = new Set<string>()
  const re = new RegExp(
    String.raw`revoke\s+(?:all|execute)[^;]*?on\s+function\s+public\.(\w+)\s*\([^;]*?from\s+${role}\s*;`,
    'gi',
  )
  for (const m of all.matchAll(re)) names.add(m[1])
  return names
}

describe('migration grant hygiene', () => {
  it('finds the migrations at all — a passing sweep over nothing proves nothing', () => {
    expect(files.length).toBeGreaterThan(50)
    expect(all).toContain('revoke')
  })

  it('every function revoked from PUBLIC is also revoked from anon', () => {
    const fromPublic = revokedFrom('public')
    const fromAnon = revokedFrom('anon')
    expect(fromPublic.size).toBeGreaterThan(0)

    const missing = [...fromPublic]
      .filter((n) => !fromAnon.has(n))
      .filter((n) => !NOT_IN_PRODUCTION.has(n))
      .sort()
    expect(missing, 'revoked from PUBLIC but not from anon — anon keeps its own grant').toEqual([])
  })

  it('names the three 0077 functions specifically, so the known case cannot silently regress', () => {
    const fromAnon = revokedFrom('anon')
    for (const fn of ['pack_sharing_live', 'pack_reader_scope', 'generate_review_pack_entry']) {
      expect(fromAnon.has(fn), `${fn} must be revoked from anon`).toBe(true)
    }
  })
})

describe('the hygiene check itself can fail', () => {
  it('a public-only revoke is detected as missing its anon counterpart', () => {
    const sample = 'revoke all on function public.made_up_fn(uuid) from public;'
    const re = /revoke\s+(?:all|execute)[^;]*?on\s+function\s+public\.(\w+)\s*\([^;]*?from\s+public\s*;/gi
    const found = [...sample.matchAll(re)].map((m) => m[1])
    expect(found).toEqual(['made_up_fn'])
    const anonRe = /revoke\s+(?:all|execute)[^;]*?on\s+function\s+public\.(\w+)\s*\([^;]*?from\s+anon\s*;/gi
    expect([...sample.matchAll(anonRe)]).toHaveLength(0)
  })
})
