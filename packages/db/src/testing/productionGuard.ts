/*
 * Thirty test files in this package are gated on nothing more than
 * `NEXT_PUBLIC_SUPABASE_URL` being present:
 *
 *     const HAVE_DB = !!process.env.NEXT_PUBLIC_SUPABASE_URL
 *     describe.skipIf(!HAVE_DB)(...)
 *
 * They then create and delete real rows — practitioners, intake_responses,
 * lifetracker_goals, client_cases, case_practitioner_work, review packs,
 * agreement acceptances — using the SERVICE ROLE, which bypasses RLS entirely.
 * Whatever project that URL names is what they write to.
 *
 * On a machine with NI's own environment loaded, that project is PRODUCTION.
 * `pnpm test` would create rows in the live clinical database, and an
 * interrupted run would leave them there. Two files (the signing and lead
 * governance suites) already demand a second, explicit opt-in. The other
 * twenty-eight do not, including the negative-RLS suite, whose cleanup deletes
 * by member_id.
 *
 * This guard closes that by removing the variable those gates read, so the
 * suites SKIP instead of writing, unless somebody has deliberately said
 * otherwise. It does not touch a URL for any other project: a staging or branch
 * database passes straight through, because the hazard is Production
 * specifically.
 *
 * The standing instruction it enforces, in the Founder's words: keep all testing
 * synthetic and local, and do not use Production real health data as disposable
 * test fixtures.
 *
 * This is a stop-gap. The real answer is to port those suites to the local
 * portable-Postgres harness (see src/cockpit/concurrency/chainSchema.mjs), where
 * they can run for real against synthetic fixtures on every gate run instead of
 * standing down. Until then they skip, and the gate now says so out loud.
 */

/** The live NI project. Anything else is not Production and is not guarded. */
export const PRODUCTION_PROJECT_REF = 'yftxzvdrxnhwpcnsrktn'

/** The one way to say "yes, I mean Production, I have authority, go ahead". */
export const OPT_IN = 'NI_ALLOW_PRODUCTION_WRITES'

export interface GuardVerdict {
  /** True when the URL was withdrawn and the live suites will now skip. */
  withdrew: boolean
  reason: string
}

/**
 * Inspect an environment and decide whether a live-database URL may stand.
 * Pure, so it can be tested without mutating anything.
 */
export function assessEnvironment(env: Record<string, string | undefined>): GuardVerdict {
  const url = env.NEXT_PUBLIC_SUPABASE_URL
  if (!url) {
    return { withdrew: false, reason: 'no database URL — the live suites already skip' }
  }
  if (!url.includes(PRODUCTION_PROJECT_REF)) {
    return { withdrew: false, reason: 'not the Production project — left alone' }
  }
  if (env[OPT_IN] === '1') {
    return { withdrew: false, reason: `${OPT_IN}=1 — deliberate, allowed through` }
  }
  return {
    withdrew: true,
    reason:
      'the database URL names NI PRODUCTION and these suites write with the ' +
      `service role. Withdrawn for this run. Set ${OPT_IN}=1 only with the ` +
      "Founder's authority.",
  }
}

/** Apply the verdict to the real environment. Returns what it decided. */
export function guardProduction(env: NodeJS.ProcessEnv = process.env): GuardVerdict {
  const verdict = assessEnvironment(env as Record<string, string | undefined>)
  if (verdict.withdrew) delete env.NEXT_PUBLIC_SUPABASE_URL
  return verdict
}
