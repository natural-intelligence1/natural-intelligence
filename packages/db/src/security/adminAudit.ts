// ─── packages/db/src/security/adminAudit.ts ──────────────────────────────────
// Who did this, written down, derived and never supplied.
//
// THE GAP THIS CLOSES. `audit_logs` has existed since 0069 with exactly the
// right shape, `getAuditTrail` reads it, and the 0071/0075 RPCs write to it
// from inside the database. But of the admin application's own server actions
// — activating a practitioner, pausing one, deciding an application, generating
// a review pack — NONE wrote an audit row. Each verified admin authority
// properly through its own requireAdmin() and then threw the identity away.
// The mutations happened; nothing recorded who made them.
//
// THE RULE, AND IT IS THE SAME ONE 0075 AND 0076 ENFORCE. A non-null actor
// identifier is not evidence of authenticated authority. This writer takes the
// AUTHENTICATED client and derives the actor from the session; there is no
// parameter through which an actor id can arrive. The write itself goes through
// the service-role client because audit_logs is not writable by `authenticated`
// — but the service role chooses nothing about WHO: it only carries a fact the
// authenticated session already established.
//
// A test fails if an `actorId` parameter ever appears.

/** Structural fact, never clinical content. */
export interface AdminActionRecord {
  /** Dotted, past tense: 'practitioner.activated', 'review_pack.generated'. */
  action: string
  resourceType?: string
  resourceId?: string
  /** Structural metadata only — ids, statuses, reasons. Never a symptom, */
  /** an answer or a note. A compliance log that accumulates clinical data */
  /** becomes a second, unprotected copy of the record. */
  metadata?: Record<string, unknown>
}

export type AuditOutcome =
  | { recorded: true; actorId: string }
  | { recorded: false; reason: string }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = any

/**
 * Records an administrative action against the session that performed it.
 *
 * `authed` must be the AUTHENTICATED server client — the actor is read from
 * it. `writer` is the service-role client, used only to insert.
 *
 * Returns rather than throws. An audit failure must not roll back a mutation
 * that already succeeded, and must not be silent either: the caller reports
 * it. Where the audit row matters more than the mutation, write both in one
 * database function instead (see 0075's switch operation).
 */
export async function recordAdminAction(
  authed: AnyClient, writer: AnyClient, record: AdminActionRecord,
): Promise<AuditOutcome> {
  const { data: { user } = { user: null }, error: authError } = await authed.auth.getUser()
  if (authError || !user) {
    return { recorded: false, reason: 'No authenticated session — nothing to attribute this action to.' }
  }

  const { data: profile, error: profileError } = await writer
    .from('profiles').select('role').eq('id', user.id).single()
  if (profileError) {
    return { recorded: false, reason: `Could not read the actor's role: ${profileError.message}` }
  }
  if (profile?.role !== 'admin') {
    return { recorded: false, reason: `Actor ${user.id} is not an administrator (role: ${profile?.role ?? 'none'}).` }
  }

  const { error } = await writer.from('audit_logs').insert({
    actor_id: user.id,
    actor_role: 'admin',
    action: record.action,
    resource_type: record.resourceType ?? null,
    resource_id: record.resourceId ?? null,
    metadata: record.metadata ?? {},
  })
  if (error) return { recorded: false, reason: `audit_logs insert refused: ${error.message}` }

  return { recorded: true, actorId: user.id }
}

/**
 * Binds the writer to one verified session, so an action calls
 * `audit('practitioner.activated', …)` without being able to name an actor.
 */
export function auditorFor(authed: AnyClient, writer: AnyClient) {
  return (record: AdminActionRecord) => recordAdminAction(authed, writer, record)
}

export const ADMIN_AUDIT_NOTE = {
  table: 'audit_logs, created by 0069 — no migration needed',
  derivation: 'the actor comes from the authenticated session; there is no actorId parameter',
  serviceRole: 'used to insert only, because audit_logs is not writable by authenticated; '
    + 'it chooses nothing about who',
  failure: 'returned, not thrown — an audit failure must not roll back a completed mutation, '
    + 'and must not be silent either',
  noClinicalContent: 'metadata carries ids, statuses and reasons; never a symptom, answer or note',
} as const

/**
 * auditorFor, but it THROWS when the action could not be recorded.
 *
 * recordAdminAction returns `{ recorded: false, reason }` so a caller can
 * decide. Every caller in the admin app ignored the return value, and every
 * one of them audits AFTER its mutation — so a refused audit_logs insert left
 * a material administrative change with no row and no signal at all. That is
 * exactly an audit-write failure silently producing an unattributed
 * consequential change.
 *
 * This cannot be made atomic here: a sequence of supabase-js calls is not a
 * transaction, and real atomicity would mean an RPC per action. The six
 * genuinely consequential operations — case allocation, both testing-mode
 * writes and both cast operations — are atomic already, enforced by database
 * triggers that write the audit row in the same statement. For the rest the
 * remaining requirement is that the failure must not be SILENT.
 *
 * The message says the change was applied and is unattributed, because that is
 * the true state and an operator who retries blindly would double-apply it.
 */
export function strictAuditorFor(
  authed: Parameters<typeof auditorFor>[0],
  writer: Parameters<typeof auditorFor>[1],
): (record: AdminActionRecord) => Promise<string> {
  const record = auditorFor(authed, writer)
  return async (entry: AdminActionRecord) => {
    const outcome = await record(entry)
    if (!outcome.recorded) {
      throw new Error(
        `Action "${entry.action}" was APPLIED but could not be recorded in the ` +
        `audit log: ${outcome.reason} The change has taken effect and is ` +
        `unattributed. Do not retry blindly — check audit_logs first.`,
      )
    }
    return outcome.actorId
  }
}
