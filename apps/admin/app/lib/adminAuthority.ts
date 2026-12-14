// ─── apps/admin/app/lib/adminAuthority.ts ────────────────────────────────────
// Administrative authority, proved per action.
//
// NOT a 'use server' module: it exports a helper, not a server action. The
// action files import it.
//
// WHY THIS EXISTS. middleware.ts says, accurately, "Role check happens in the
// protected layout (server component), not here". The middleware admits any
// session; the layout refuses a non-administrator. That protects the PAGE.
//
// A server action is not a page. It executes on a POST to the route, and the
// layout's redirect runs when the route re-renders — AFTER the mutation. So an
// action that checks only `if (!user)` is reachable by any authenticated
// caller, and NI's clients and practitioners hold sessions on the same
// Supabase project. Six actions were in that state: createResource,
// updateResource, createEvent, updateEvent, saveAdminNotes and
// updateSupportStatus. Four of them write public-facing content with a status
// taken from the submitted form; two write and read a support request.
//
// They use createAdminClient(), which is the service role, so RLS does not
// stand behind them either.
//
// "Auth is inherited from the layout" is the same mistake the case-taking
// workspace recorded making and correcting. One line per action closes it.

import { createServerSupabaseClient, createAdminClient, strictAuditorFor } from '@natural-intelligence/db'

export interface AdminContext {
  userId: string
  adminClient: ReturnType<typeof createAdminClient>
  /**
   * Records the action, and THROWS if it could not be recorded.
   *
   * recordAdminAction returns { recorded: false, reason } rather than throwing,
   * so that a caller can decide. Every caller here ignored the return value,
   * and every caller audits AFTER its mutation — so a refused audit_logs insert
   * left a material administrative change with no row and no signal. That is
   * precisely the "audit-write failure silently resulting in an unattributed
   * consequential change" this is required not to do.
   *
   * It cannot be made atomic from here: a sequence of supabase-js calls is not
   * a transaction, and true atomicity would mean an RPC per action. The six
   * genuinely consequential operations — case allocation, both testing-mode
   * writes and both cast operations — ARE atomic already, enforced by database
   * triggers that write the audit row in the same statement. For the rest, the
   * requirement that remains is that the failure must not be SILENT, and the
   * error says plainly that the change was applied and not recorded, because
   * that is the true state and the operator needs to know it.
   */
  audit: ReturnType<typeof strictAuditorFor>
}

/**
 * Proves the caller is an administrator and returns the context an action
 * needs, including an auditor already bound to that verified identity.
 *
 * Throws. An action that forgets to check cannot proceed past this call, which
 * is the point: a returned boolean can be ignored by omission.
 */
export async function requireAdminContext(): Promise<AdminContext> {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthenticated')

  const adminClient = createAdminClient()
  const { data: profile, error } = await adminClient
    .from('profiles').select('role').eq('id', user.id).single()

  // A role that cannot be read is not an administrator. Treating an unreadable
  // profile as a pass would make a database blip into an authority grant.
  if (error) throw new Error(`Could not establish administrative authority: ${error.message}`)
  if (profile?.role !== 'admin') throw new Error('Forbidden')

  return { userId: user.id, adminClient, audit: strictAuditorFor(supabase, adminClient) }
}
