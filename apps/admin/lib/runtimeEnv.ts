// ─── Cockpit runtime gates ───────────────────────────────────────────────────
//
// There is deliberately NO "is this production?" function here.
//
// An earlier draft of this file had one. It was a second answer to a question
// the codebase already answers authoritatively in
// packages/db/src/environment.ts, and a second answer is how two parts of a
// system come to disagree about whether they are allowed to do something.
// `isDevOnlyEnvironment()` is also the stricter of the two: it refuses Vercel
// PREVIEW builds as well as Production, because Vercel sets
// NODE_ENV=production for previews.
//
// Enabling testing mode is therefore available only in a provably local
// development or test context — which is the right reading of the Founder's
// constraint, since there is no separate hosted testing environment to enable
// it in.
//
// A plain module, NOT a server action: an exported action would be a POST
// endpoint reporting the environment to anyone who called it.

/**
 * Whether the four controlled test-cast aliases have been confirmed as
 * configured and reachable.
 *
 * FAILS CLOSED — an unset variable means "not confirmed". Provisioning
 * accounts on addresses that may not receive mail would create identities
 * nobody can sign in as, and removing them afterwards is not something this
 * interface should be doing.
 */
export function castAliasesConfirmed(): boolean {
  return process.env.NI_TEST_CAST_ALIASES_CONFIRMED === 'true'
}
