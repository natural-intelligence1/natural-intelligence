'use server'
// ─── Who is looking, and what they may do on THIS case ─────────────────────
//
// Separate from actions.ts on purpose: that file writes, this one only reads
// the viewer's own standing. Both gate; neither trusts the browser.
//
// The case role is read from case_team_roles, which is the whole point of
// removing the selector from the Cockpit. It is the DATABASE's answer to
// "what authority does this person hold here", and the interface now displays
// that answer rather than offering a choice.

import { createServerSupabaseClient, createAdminClient } from '@natural-intelligence/db'
import { loadCaseWorkspaceHeader } from '@natural-intelligence/db/careRecord'
import type { CaseRole } from '@natural-intelligence/db/cockpit'

export interface ViewerOnCase {
  practitionerId: string
  displayName: string
  /** From case_team_roles. Null when the viewer holds no active role here. */
  caseRole: CaseRole | null
  clientLine: string
  leadName: string | null
  workReference: string | null
}

export async function readViewerOnCase(caseId: string): Promise<ViewerOnCase | null> {
  const supabase = createServerSupabaseClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return null

  const seen = await loadCaseWorkspaceHeader(supabase, createAdminClient(), caseId)
  if (seen.state === 'refused') return null

  // The viewer's ACTIVE role on this case. `ended_at IS NULL` is the activity
  // rule, matching can_access_case_care_profile and the signing guard — a
  // role that has been withdrawn is not a role.
  const { data: roleRows } = await supabase
    .from('case_team_roles')
    .select('team_role')
    .eq('case_id', caseId)
    .eq('practitioner_id', user.id)
    .is('ended_at', null)
    .limit(1)

  const role = Array.isArray(roleRows) && roleRows.length > 0
    ? (roleRows[0] as { team_role?: unknown }).team_role
    : null

  // Their own name, for attributing entries on screen. A failed read gives a
  // neutral label rather than a guess or a blank.
  const { data: me } = await supabase
    .from('profiles').select('full_name').eq('id', user.id).limit(1)
  const name = Array.isArray(me) && me.length > 0
    ? (me[0] as { full_name?: unknown }).full_name
    : null

  return {
    practitionerId: user.id,
    displayName: typeof name === 'string' && name.trim() ? name : 'You',
    caseRole: typeof role === 'string' ? (role as CaseRole) : null,
    // The pseudonymous reference, never a name — the same rule the workspace
    // layout applies to its breadcrumb.
    clientLine: seen.header.reference,
    leadName: seen.header.lead?.name ?? null,
    workReference: seen.header.reference,
  }
}
