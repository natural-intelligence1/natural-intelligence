'use server'
// ─── Plan / Protocol server actions ─────────────────────────────────────────
//
// The Protocol domain layer (packages/db/src/protocols) was recovered from
// feat/protocol-adoption-signing, where it was written against migration 0061.
// 0061 stays frozen; the table reached Production through 0079, and 0080 added
// the Lead write authority. This file is the only thing that calls that layer
// from a screen, so it is where a mistake becomes a security hole rather than
// a failing test.
//
// ── WHICH CLIENT WRITES, AND WHY IT MATTERS MORE THAN IT LOOKS ─────────────
//
// Two Supabase clients are in play and they are not interchangeable.
//
//   the practitioner's client   carries their JWT, so RLS applies. EVERY write
//                               below goes through it, which is what makes
//                               0080's `is_active_case_lead(case_id)` an
//                               actual check rather than a decoration.
//
//   the admin client            bypasses RLS. Used for exactly one thing:
//                               reading client_cases, which has NO
//                               practitioner SELECT policy at all (only
//                               service_role and the member's own row). A
//                               practitioner genuinely cannot read the case
//                               row, so resolving the client it belongs to
//                               needs it — and it happens only AFTER the gate
//                               has authorised this practitioner on this case.
//
// Writing with the admin client would have been easier and would have silently
// removed the Lead check from every operation here. It is not used for a
// single write.
//
// ── WHO AND WHAT ROLE ──────────────────────────────────────────────────────
//
// Neither is a parameter, for the reasons the case-taking actions set out:
// identity comes from getUser(), and the role is the database's business.
// Signing additionally runs assertProtocolSigningAuthorised, which re-derives
// the team and eligibility server-side and refuses a signature attributed to
// anyone but the actor.

import { revalidatePath } from 'next/cache'
import { createServerSupabaseClient, createAdminClient } from '@natural-intelligence/db'
import { loadCaseWorkspaceHeader } from '@natural-intelligence/db/careRecord'
import { loadCaseTeam } from '@natural-intelligence/db/careRecord'
import {
  loadCaseProtocols, draftCaseProtocol, signCaseProtocol, loadPractitionerClasses,
  addCaseProtocolItem, updateCaseProtocolItem,
  type CaseProtocolsView,
} from '@natural-intelligence/db/protocols'
import {
  validateItemInput, assertEditable,
  type ProtocolVersionItemInput, type ProtocolVersionItem,
} from '@natural-intelligence/db/protocols'
import { ProtocolSigningRefused } from '@natural-intelligence/db/intakeV2'

export type PlanRefusal =
  | 'auth' | 'not_on_case' | 'no_protocol' | 'not_editable'
  | 'invalid_item' | 'refused_by_db' | 'signing_refused' | 'no_client'

export type PlanResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: PlanRefusal; message: string }

const REFUSAL_TEXT: Record<PlanRefusal, string> = {
  auth: 'Your session has expired. Please sign in again.',
  not_on_case: 'This case is not available to you.',
  no_protocol: 'No Protocol has been drafted on this case yet.',
  not_editable: 'This version is signed. Revise it to make further changes.',
  invalid_item: 'That item is incomplete and was not saved.',
  refused_by_db: 'The database refused this write. You may not be the active '
    + 'Lead Responsible Practitioner for this case, or your eligibility may '
    + 'not be current.',
  signing_refused: 'The signature was refused.',
  no_client: 'This case has no client recorded, so a Protocol cannot be drafted.',
}

const refuse = <T,>(code: PlanRefusal, message?: string): PlanResult<T> =>
  ({ ok: false, code, message: message ?? REFUSAL_TEXT[code] })

async function gate(caseId: string): Promise<
  | { ok: true; practitionerId: string; caseStatus: string; leadId: string | null }
  | { ok: false; code: 'auth' | 'not_on_case' }
> {
  const supabase = createServerSupabaseClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return { ok: false, code: 'auth' }

  const seen = await loadCaseWorkspaceHeader(supabase, createAdminClient(), caseId)
  if (seen.state === 'refused') return { ok: false, code: 'not_on_case' }

  return {
    ok: true,
    practitionerId: user.id,
    caseStatus: seen.header.status,
    leadId: seen.header.lead?.practitionerId ?? null,
  }
}

export interface PlanSnapshot extends CaseProtocolsView {
  viewerId: string
  isLeadForCase: boolean
  caseStatus: string
}

export async function readPlan(caseId: string): Promise<PlanResult<PlanSnapshot>> {
  const who = await gate(caseId)
  if (!who.ok) return refuse(who.code)

  try {
    const view = await loadCaseProtocols(createServerSupabaseClient(), caseId)
    return {
      ok: true,
      value: {
        ...view,
        viewerId: who.practitionerId,
        isLeadForCase: who.leadId === who.practitionerId,
        caseStatus: who.caseStatus,
      },
    }
  } catch {
    return refuse('refused_by_db')
  }
}

export async function createPlanDraft(
  caseId: string, name: string,
): Promise<PlanResult<{ protocolId: string }>> {
  const who = await gate(caseId)
  if (!who.ok) return refuse(who.code)

  // client_cases is unreadable to a practitioner by policy, so this one read
  // uses the admin client — after the gate, and for nothing else.
  const { data: caseRow } = await createAdminClient()
    .from('client_cases').select('client_id').eq('id', caseId).maybeSingle()
  const memberId = (caseRow as { client_id?: string } | null)?.client_id
  if (!memberId) return refuse('no_client')

  try {
    // Written with the PRACTITIONER's client, so 0080's Lead check runs.
    const drafted = await draftCaseProtocol(createServerSupabaseClient(), {
      caseId, memberId, name, practitionerId: who.practitionerId,
    })
    revalidatePath(`/cases/${caseId}/plan`)
    return { ok: true, value: { protocolId: drafted.id } }
  } catch {
    return refuse('refused_by_db')
  }
}

export async function addPlanItem(
  caseId: string, protocolId: string, input: ProtocolVersionItemInput,
): Promise<PlanResult<{ itemId: string }>> {
  const who = await gate(caseId)
  if (!who.ok) return refuse(who.code)

  const problems = validateItemInput(input)
  if (problems.length > 0) return refuse('invalid_item', problems.join(' '))

  const supabase = createServerSupabaseClient()
  const view = await loadCaseProtocols(supabase, caseId)
  const target = view.versions.find((v) => v.id === protocolId)
  if (!target) return refuse('no_protocol')
  try { assertEditable(target) } catch { return refuse('not_editable') }

  const nextOrder = view.items.length === 0
    ? 0
    : Math.max(...view.items.map((i) => i.display_order)) + 1

  try {
    const created = await addCaseProtocolItem(supabase, {
      protocolId, input, practitionerId: who.practitionerId, displayOrder: nextOrder,
    })
    revalidatePath(`/cases/${caseId}/plan`)
    return { ok: true, value: { itemId: created.id } }
  } catch {
    return refuse('refused_by_db')
  }
}

export async function editPlanItem(
  caseId: string, itemId: string, patch: Partial<ProtocolVersionItemInput>,
): Promise<PlanResult<null>> {
  const who = await gate(caseId)
  if (!who.ok) return refuse(who.code)

  try {
    await updateCaseProtocolItem(
      createServerSupabaseClient(), itemId, patch, who.practitionerId)
  } catch {
    return refuse('refused_by_db')
  }

  revalidatePath(`/cases/${caseId}/plan`)
  return { ok: true, value: null }
}

/** Soft removal: is_active=false, so the signed record keeps its history. */
export async function removePlanItem(
  caseId: string, itemId: string,
): Promise<PlanResult<null>> {
  return editPlanItem(caseId, itemId, { is_active: false } as Partial<ProtocolVersionItemInput>)
}

export async function signPlan(
  caseId: string, protocolId: string,
): Promise<PlanResult<{ signedAt: string }>> {
  const who = await gate(caseId)
  if (!who.ok) return refuse(who.code)

  const supabase = createServerSupabaseClient()
  const view = await loadCaseProtocols(supabase, caseId)
  const target = view.versions.find((v) => v.id === protocolId)
  if (!target) return refuse('no_protocol')

  // The team and the practitioner classes are re-read server-side. Nothing the
  // browser sent is trusted to describe who holds what role.
  const team = await loadCaseTeam(createAdminClient(), caseId)
  const classes = await loadPractitionerClasses(
    createAdminClient(), team.map((t) => t.practitionerId))

  try {
    const attribution = await signCaseProtocol(supabase, {
      protocol: target,
      allVersions: view.versions,
      caseId,
      caseStatus: who.caseStatus,
      actor: { practitionerId: who.practitionerId, role: 'practitioner' },
      team: team.map((t) => ({
        practitionerId: t.practitionerId,
        displayName: t.displayName,
        teamRole: t.teamRole,
        active: t.active,
      })),
      practitionerClasses: classes,
    })
    revalidatePath(`/cases/${caseId}/plan`)
    return { ok: true, value: { signedAt: attribution.at } }
  } catch (e) {
    if (e instanceof ProtocolSigningRefused) {
      return refuse('signing_refused', e.message)
    }
    return refuse('refused_by_db')
  }
}

export type { ProtocolVersionItem }
