/*
 * Runs before every test file in this package (vitest `setupFiles`), which is
 * early enough: each guarded suite reads NEXT_PUBLIC_SUPABASE_URL at module
 * top-level, and setup files execute before the test file is imported.
 *
 * `globalSetup` would be too late and in the wrong place — it runs once, in its
 * own process, so deleting a variable there would not reach the workers.
 */
import { guardProduction } from './productionGuard'

const verdict = guardProduction()

if (verdict.withdrew) {
  // Loud on purpose. Somebody has NI's live environment loaded and has just run
  // the test suite; they should know why the live suites are standing down.
  console.warn(
    '\n  ══ PRODUCTION WRITE GUARD ══\n' +
    `  ${verdict.reason}\n` +
    '  The live-database suites will SKIP rather than write to NI Production.\n',
  )
}
