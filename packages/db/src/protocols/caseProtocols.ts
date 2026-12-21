// ─── The case Protocol: load, draft, sign ────────────────────────────────────
//
// versionItems.ts and workspace.ts hold the rules. This module is the part
// that touches the database for a PRACTITIONER-LED case, and it exists because
// those two modules were recovered from feat/protocol-adoption-signing without
// the storage layer that branch paired them with (migration 0061, which stays
// frozen — the table itself reached Production by a later route).
//
// THREE THINGS THAT ARE EASY TO GET WRONG HERE
//
// 1. assigned_by is not decoration. The practitioner read policy on
//    member_protocols is `assigned_by = auth.uid()`, so a Lead who drafts a
//    Protocol without recording themselves there cannot read their own draft
//    back. The row would exist and be invisible to its author. draftCaseProtocol
//    therefore always sets it.
//
// 2. Signing is authorised by the guard, never by this module. The RLS update
//    policy lets an active Lead move an unsigned row to signed, which is
//    necessary but nowhere near sufficient — assertProtocolSigningAuthorised
//    checks eleven further things, including that the signature is attributed
//    to the actor and that an NI Verified Practitioner is not the sole Lead.
//    The write happens only after it returns.
//
// 3. A refusal and a failed read are different answers. Every load below
//    throws on error rather than returning an empty list, because "this case
//    has no Protocol" and "the Protocol could not be read" must not arrive at
//    the workspace as the same thing.

import type { SupabaseClient } from '@supabase/supabase-js'
import { validateItemInput } from './versionItems'
 import type {
  ProtocolVersionItem, ProtocolVersionItemInput, ProtocolVersionRef,
} from './versionItems'
import {
  assertProtocolSigningAuthorised, rpcEligibilityResolver,
  type CareTeamMembership, type PractitionerClass, type V2Actor,
  type SigningAttribution,
} from '../intakeV2'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any>

const VERSION_COLUMNS = 'id, version, signed_at, signed_by, supersedes, member_id, case_id'
const ITEM_COLUMNS =
  'id, protocol_id, name, item_type, dose, timing, duration_weeks, instructions, ' +
  'rationale, display_order, is_active, source_template_item_id, drafted_source, ' +
  'drafted_by, last_edited_by, created_at, updated_at'

export interface CaseProtocolsView {
  /** Every version on this case, newest version number first. */
  versions: ProtocolVersionRef[]
  /** The version the workspace should open on, or null when none exists. */
  current: ProtocolVersionRef | null
  /** Items belonging to `current` only. */
  items: ProtocolVersionItem[]
}

/**
 * The version a practitioner should land on: the newest unsigned draft if one
 * exists, otherwise the newest signed version. A draft is where the work is;
 * a signed version is the record.
 */
export function selectOpeningVersion(
  versions: readonly ProtocolVersionRef[],
): ProtocolVersionRef | null {
  if (versions.length === 0) return null
  const byVersionDesc = [...versions].sort((a, b) => b.version - a.version)
  return byVersionDesc.find((v) => v.signed_at === null) ?? byVersionDesc[0]
}

export async function loadCaseProtocols(
  client: AnyClient,
  caseId: string,
): Promise<CaseProtocolsView> {
  const { data: rows, error } = await client
    .from('member_protocols')
    .select(VERSION_COLUMNS)
    .eq('case_id', caseId)
    .order('version', { ascending: false })
  if (error) throw new Error(`loadCaseProtocols failed [${error.code}]: ${error.message}`)

  const versions = (rows ?? []) as unknown as ProtocolVersionRef[]
  const current = selectOpeningVersion(versions)
  if (!current) return { versions, current: null, items: [] }

  const { data: itemRows, error: itemError } = await client
    .from('protocol_version_items')
    .select(ITEM_COLUMNS)
    .eq('protocol_id', current.id)
    .order('display_order', { ascending: true })
  if (itemError) {
    throw new Error(`loadCaseProtocols items failed [${itemError.code}]: ${itemError.message}`)
  }

  return { versions, current, items: (itemRows ?? []) as unknown as ProtocolVersionItem[] }
}

export interface DraftCaseProtocolInput {
  caseId: string
  memberId: string
  name: string
  /** The drafting practitioner. Recorded as assigned_by — see note 1 above. */
  practitionerId: string
}

export async function draftCaseProtocol(
  client: AnyClient,
  input: DraftCaseProtocolInput,
): Promise<ProtocolVersionRef> {
  const name = input.name.trim()
  if (!name) throw new Error('A Protocol needs a name before it can be drafted.')

  const { data, error } = await client
    .from('member_protocols')
    .insert({
      case_id:     input.caseId,
      member_id:   input.memberId,
      name,
      assigned_by: input.practitionerId,
      version:     1,
      signed_at:   null,
      signed_by:   null,
    })
    .select(VERSION_COLUMNS)
    .single()
  if (error) throw new Error(`draftCaseProtocol failed [${error.code}]: ${error.message}`)
  return data as unknown as ProtocolVersionRef
}

// ── Signing ─────────────────────────────────────────────────────────────────

/** loadCaseTeam's shape, narrowed to what the signing guard actually reads. */
export interface TeamRowForSigning {
  practitionerId: string
  displayName: string
  teamRole: CareTeamMembership['teamRole']
  active: boolean
}

/**
 * Adapt the case-team view to the membership shape the guard expects.
 *
 * The guard's visibility test is `assignment.status === 'assigned'`, and the
 * case-team view expresses the same fact as `active` (ended_at is null). The
 * mapping is deliberately one-to-one: inventing an 'assigned' status for an
 * ended role would hand authority to someone whose role has finished.
 */
export function toSigningMemberships(
  rows: readonly TeamRowForSigning[],
): CareTeamMembership[] {
  return rows.map((r) => ({
    practitionerId:  r.practitionerId,
    practitionerName: r.displayName,
    profession:      'other' as CareTeamMembership['profession'],
    teamRole:        r.teamRole,
    assignment: {
      status:     r.active ? 'assigned' : 'ended',
      assignedBy: '',
      assignedAt: '',
    },
    clientApproval: { status: 'pending' },
  })) as CareTeamMembership[]
}

export async function loadPractitionerClasses(
  client: AnyClient,
  practitionerIds: readonly string[],
): Promise<Record<string, PractitionerClass>> {
  const ids = [...new Set(practitionerIds)].filter(Boolean)
  if (ids.length === 0) return {}

  const { data, error } = await client
    .from('practitioners')
    .select('id, category')
    .in('id', ids)
  if (error) {
    throw new Error(`loadPractitionerClasses failed [${error.code}]: ${error.message}`)
  }

  const out: Record<string, PractitionerClass> = {}
  for (const row of (data ?? []) as Array<{ id: string; category: string | null }>) {
    if (row.category) out[row.id] = row.category as PractitionerClass
  }
  return out
}

export interface SignCaseProtocolInput {
  protocol: ProtocolVersionRef
  allVersions: readonly ProtocolVersionRef[]
  caseId: string
  /** client_cases.status, verbatim. Only 'open' may be signed against. */
  caseStatus: string
  actor: { practitionerId: string; role: V2Actor }
  team: readonly TeamRowForSigning[]
  practitionerClasses: Record<string, PractitionerClass>
  at?: string
}

/**
 * Sign a Protocol version.
 *
 * The guard decides; this function only writes afterwards. It throws
 * ProtocolSigningRefused when the guard refuses, so a refusal can never be
 * mistaken for a signature that simply did not persist.
 */
export async function signCaseProtocol(
  client: AnyClient,
  input: SignCaseProtocolInput,
): Promise<SigningAttribution> {
  const at = input.at ?? new Date().toISOString()
  const isSuperseded = input.allVersions.some(
    (v) => v.supersedes === input.protocol.id && v.signed_at !== null,
  )

  const attribution = await assertProtocolSigningAuthorised(
    {
      actor:    input.actor,
      signedBy: input.actor.practitionerId,
      caseId:   input.caseId,
      caseState: (input.caseStatus === 'open' ? 'open' : 'closed') as never,
      protocol: {
        id:        input.protocol.id,
        version:   input.protocol.version,
        signedAt:  input.protocol.signed_at,
        isSuperseded,
      },
      team: toSigningMemberships(input.team),
      practitionerClasses: input.practitionerClasses,
      at,
    },
    { eligibility: rpcEligibilityResolver(client as never) },
  )

  // Guarded on signed_at so a concurrent signature cannot be overwritten: if
  // another request signed this version first, this UPDATE matches no row.
  const { data, error } = await client
    .from('member_protocols')
    .update({ signed_at: at, signed_by: input.actor.practitionerId })
    .eq('id', input.protocol.id)
    .is('signed_at', null)
    .select('id')
  if (error) throw new Error(`signCaseProtocol failed [${error.code}]: ${error.message}`)
  if (!data || data.length === 0) {
    throw new Error('The Protocol was not signed: it was already signed by another request.')
  }

  return attribution
}

// ── Items on a draft ────────────────────────────────────────────────────────
//
// These live here rather than in the server action for two reasons. The
// action's Supabase client is typed against the generated schema, which was
// produced before 0079 added protocol_version_items, so the table is not in
// its union — and more importantly a route handler writing raw table rows is
// how a write path escapes the rules the rest of this module applies.

export interface AddCaseProtocolItemInput {
  protocolId: string
  input: ProtocolVersionItemInput
  practitionerId: string
  /** Appended after the current highest display_order when omitted. */
  displayOrder?: number
}

export async function addCaseProtocolItem(
  client: AnyClient,
  args: AddCaseProtocolItemInput,
): Promise<ProtocolVersionItem> {
  const problems = validateItemInput(args.input)
  if (problems.length > 0) throw new Error(problems.join(' '))

  const { data, error } = await client
    .from('protocol_version_items')
    .insert({
      protocol_id:     args.protocolId,
      name:            args.input.name.trim(),
      item_type:       args.input.item_type,
      dose:            args.input.dose ?? null,
      timing:          args.input.timing ?? null,
      duration_weeks:  args.input.duration_weeks ?? null,
      instructions:    args.input.instructions ?? null,
      rationale:       args.input.rationale ?? null,
      display_order:   args.displayOrder ?? args.input.display_order ?? 0,
      drafted_source:  'practitioner',
      drafted_by:      args.practitionerId,
      last_edited_by:  args.practitionerId,
    })
    .select(ITEM_COLUMNS)
    .single()
  if (error) throw new Error(`addCaseProtocolItem failed [${error.code}]: ${error.message}`)
  return data as unknown as ProtocolVersionItem
}

export async function updateCaseProtocolItem(
  client: AnyClient,
  itemId: string,
  patch: Partial<ProtocolVersionItemInput>,
  practitionerId: string,
): Promise<void> {
  const { error } = await client
    .from('protocol_version_items')
    .update({ ...patch, last_edited_by: practitionerId })
    .eq('id', itemId)
  if (error) throw new Error(`updateCaseProtocolItem failed [${error.code}]: ${error.message}`)
}
