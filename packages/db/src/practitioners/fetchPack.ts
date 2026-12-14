// ─── packages/db/src/practitioners/fetchPack.ts ──────────────────────────────
// Retrieving a pack, with the three outcomes kept apart.
//
// getReviewPackForCase does `if (error || !data) return null`. Three different
// things therefore arrive at the workspace as the same null:
//
//   * the client has no pack yet              → an empty clinical record
//   * the reader is not authorised to see it  → RLS returned no rows
//   * the query failed                        → the table is missing, the
//                                               connection dropped, a column
//                                               was renamed
//
// A practitioner shown "no information recorded" when the truth is "you are
// not authorised" or "the read failed" is being told something false about
// their client. The brief of 14 December names this directly: failed or
// unauthorised retrieval must be distinguishable from an empty clinical
// record. So this module returns which one it was, and the workspace says so.
//
// RLS cannot tell "unauthorised" from "absent" by itself — both are zero rows.
// Distinguishing them needs a second question the reader IS allowed to ask:
// do they hold an active work item or an un-ended team role on this case? If
// they do and there are no packs, the record is empty. If they do not, they
// were refused. That second question reads only the caller's own rows, so it
// grants nothing.

import type { SupabaseClient } from '@supabase/supabase-js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any>

export const PACK_OUTCOMES = ['pack', 'empty_record', 'not_authorised', 'read_failed'] as const
export type PackOutcome = (typeof PACK_OUTCOMES)[number]

export interface PackRow {
  id: string
  case_id: string
  pseudonym: string
  pack: Record<string, unknown>
  pack_version: number
  generated_at: string
  /** Present once 0077 is applied. */
  audience_scope?: string
  source_latest_at?: string | null
  source_item_count?: number
}

export type FetchPackResult =
  | { outcome: 'pack'; row: PackRow; stale: boolean }
  | { outcome: 'empty_record'; message: string }
  | { outcome: 'not_authorised'; message: string }
  | { outcome: 'read_failed'; message: string; detail: string }

/** Only ever these columns. Audit and source linkage live on another table. */
const SAFE_COLUMNS = 'id, case_id, pseudonym, pack, pack_version, generated_at'

/**
 * Does the caller hold a live relationship with this case? Reads only rows the
 * caller's own RLS already returns, so asking costs no access. Returns null
 * when the question itself could not be answered — which is not a No.
 */
async function callerHoldsCase(client: AnyClient, caseId: string): Promise<boolean | null> {
  const work = await (client as AnyClient)
    .from('case_practitioner_work')
    .select('id')
    .eq('case_id', caseId)
    .in('status', ['assigned', 'in_review', 'escalated'])
    .limit(1)
  if (!work.error && (work.data?.length ?? 0) > 0) return true

  const role = await (client as AnyClient)
    .from('case_team_roles')
    .select('id')
    .eq('case_id', caseId)
    .is('ended_at', null)
    .limit(1)
  if (!role.error && (role.data?.length ?? 0) > 0) return true

  // Both queries failing is not evidence of absence.
  if (work.error && role.error) return null
  return false
}

/**
 * The latest pack for a case, with the outcome named.
 *
 * `latestSourceAt` lets the caller say whether the record has moved since the
 * pack was built. Pass it when you know it; omit it and `stale` is false,
 * which is the honest answer to a question nobody asked rather than a claim
 * that the pack is current.
 */
export async function fetchReviewPack(
  client: AnyClient, caseId: string, latestSourceAt?: string | null,
): Promise<FetchPackResult> {
  const { data, error } = await (client as AnyClient)
    .from('practitioner_review_packs')
    .select(SAFE_COLUMNS)
    .eq('case_id', caseId)
    .order('pack_version', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) {
    // PGRST116 is "no rows" from maybeSingle on some versions — not a failure.
    const code = (error as { code?: string }).code
    if (code !== 'PGRST116') {
      return {
        outcome: 'read_failed',
        message: 'The review pack could not be read. This is NOT a statement that the record is empty.',
        detail: `${code ?? 'unknown'}: ${error.message ?? 'no message'}`,
      }
    }
  }

  if (data) {
    const row = data as PackRow
    const sourceAt = row.source_latest_at ?? null
    const stale = Boolean(latestSourceAt && sourceAt && latestSourceAt > sourceAt)
    return { outcome: 'pack', row, stale }
  }

  const holds = await callerHoldsCase(client, caseId)
  if (holds === null) {
    return {
      outcome: 'read_failed',
      message: 'Whether you are authorised for this case could not be established, so what you are seeing cannot be relied on.',
      detail: 'neither the work-item nor the team-role check could be answered',
    }
  }
  if (holds === false) {
    return {
      outcome: 'not_authorised',
      message: 'You do not hold active work or a current team role on this case. '
        + 'Nothing here says anything about the client — you are simply not authorised to see it.',
    }
  }
  return {
    outcome: 'empty_record',
    message: 'No review pack has been generated for this case yet. '
      + 'An administrator generates one; a practitioner cannot.',
  }
}

export const FETCH_PACK_NOTE = {
  what: 'Retrieval with the outcome named, so an empty record and a refusal never look alike.',
  outcomes: PACK_OUTCOMES,
  why: 'A practitioner shown "no information recorded" when the truth is "not authorised" or "the read failed" is being told something false about their client.',
} as const
