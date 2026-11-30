// ─── packages/db/src/cockpit/adminCockpit.ts ─────────────────────────────────
// The Admin Cockpit's read layer: People, Person detail, the Case team panel
// and the master testing switch.
//
// IT DECIDES NOTHING.
//
// Every eligibility verdict here comes from the database functions 0064, 0071
// and 0072 installed. This module shapes and labels them for a screen and
// nothing else — it does not re-derive a category, re-check a credential, or
// infer what a blocker means. A structural test asserts that no eligibility
// rule is spelled in TypeScript, because a second implementation is a second
// answer, and the one on screen would be the one nobody tested.
//
// WHY THE ADMIN CLIENT
//
// practitioner_eligibility() is, since 0071, revoked from `authenticated`:
// an ordinary client may ask only about itself, through
// my_practitioner_eligibility(). The Cockpit runs server-side as the service
// role, which retains EXECUTE. admin_practitioner_eligibility() is NOT used
// here, because it checks auth.uid() is an admin and the service role has no
// uid — it is the route for a future browser-side admin call, not this one.
//
// The CALLER is responsible for having proved the viewer is an admin. Every
// route that uses this module sits inside the (protected) layout, which
// redirects a non-admin before any of it runs.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../types'
import type { AuthorityState, TestingModeState } from './authority'

type AdminClient = SupabaseClient<Database>

// ─── The master testing switch ───────────────────────────────────────────────

// The switch's SHAPE, the three states and the withholding rule all live in
// ./authority, which has no imports and is safe in a browser bundle. Only the
// READ lives here, because only the read needs a database client.
export { authorityActionsBlocked, TESTING_MODE_UNKNOWN_REASON } from './authority'
export type { TestingModeStatus, TestingModeState } from './authority'

export async function getTestingMode(supabase: AdminClient): Promise<TestingModeState> {
  const { data, error } = await supabase
    .from('testing_mode')
    .select('enabled, new_cases_default_test, changed_by, changed_at')
    .limit(1)
    .maybeSingle()

  // A failed read, or a missing singleton row, is UNKNOWN — never off.
  if (error || !data) {
    return {
      status: 'unknown', enabled: false, newCasesDefaultTest: null,
      changedBy: null, changedByName: null, changedAt: null,
      readError: error?.message ?? 'The testing_mode row could not be read.',
    }
  }

  // A non-boolean `enabled` means the row exists but cannot be interpreted.
  // Treating that as off would be the same mistake in a smaller disguise.
  if (typeof data.enabled !== 'boolean') {
    return {
      status: 'unknown', enabled: false, newCasesDefaultTest: null,
      changedBy: null, changedByName: null, changedAt: null,
      readError: 'The testing_mode switch holds no readable boolean value.',
    }
  }

  let changedByName: string | null = null
  if (data.changed_by) {
    const { data: p } = await supabase
      .from('profiles').select('full_name').eq('id', data.changed_by).maybeSingle()
    changedByName = p?.full_name ?? null
  }

  return {
    status: data.enabled ? 'on' : 'off',
    enabled: data.enabled,
    newCasesDefaultTest:
      typeof data.new_cases_default_test === 'boolean' ? data.new_cases_default_test : null,
    changedBy: data.changed_by ?? null,
    changedByName,
    changedAt: data.changed_at ?? null,
    readError: null,
  }
}

// ─── Eligibility, as the database reports it ─────────────────────────────────

/** The three clinical case roles, plus the non-clinical one 0072 added. */
export const COCKPIT_ROLES = ['lead', 'care_team', 'student', 'contributor'] as const
export type CockpitRole = (typeof COCKPIT_ROLES)[number]

/** How a slot is described to the Founder. The database has three clinical
 *  role values; the Cockpit shows five slots, because a Case Taker and a
 *  Supervised Practitioner are different jobs that happen to share the
 *  `student` label, and a Specialist is a `care_team` member with a scoped
 *  contribution. Keeping them distinct on screen is a WP3 requirement; the
 *  underlying role is carried alongside so nothing is invented. */
export const TEAM_SLOTS = [
  { slot: 'lead',        label: 'Lead Practitioner',      role: 'lead',        clinical: true  },
  { slot: 'case_taker',  label: 'Case Taker / Student',   role: 'student',     clinical: true  },
  { slot: 'supervised',  label: 'Supervised Practitioner', role: 'student',    clinical: true  },
  { slot: 'specialist',  label: 'Specialist',             role: 'care_team',   clinical: true  },
  { slot: 'coach',       label: 'Coach',                  role: 'contributor', clinical: false },
] as const

export type TeamSlot = (typeof TEAM_SLOTS)[number]['slot']

export interface EligibilityVerdict {
  readonly role: CockpitRole
  readonly eligible: boolean
  readonly blockers: readonly string[]
}

/**
 * Actual professional eligibility, straight from the spine.
 *
 * `contributor` is routed to contributor_eligibility() by the database, not
 * by a branch here — this function asks the same question for every role and
 * lets 0072 decide which rules apply.
 */
export async function getActualEligibility(
  supabase: AdminClient, practitionerId: string, role: CockpitRole,
): Promise<EligibilityVerdict> {
  if (role === 'contributor') {
    const { data, error } = await supabase.rpc('contributor_eligibility' as never, {
      p_practitioner_id: practitionerId,
    } as never)
    const row = Array.isArray(data) ? data[0] : data
    if (error || !row) return { role, eligible: false, blockers: ['eligibility_unavailable'] }
    const r = row as { eligible?: unknown; blockers?: unknown }
    return {
      role,
      eligible: r.eligible === true,
      blockers: Array.isArray(r.blockers) ? (r.blockers as string[]) : [],
    }
  }

  const { data, error } = await supabase.rpc('practitioner_eligibility' as never, {
    p_practitioner_id: practitionerId, p_case_role: role,
  } as never)
  const row = Array.isArray(data) ? data[0] : data
  if (error || !row) return { role, eligible: false, blockers: ['eligibility_unavailable'] }
  const r = row as { eligible?: unknown; blockers?: unknown }
  return {
    role,
    eligible: r.eligible === true,
    blockers: Array.isArray(r.blockers) ? (r.blockers as string[]) : [],
  }
}

/**
 * The five authority states the Founder has to be able to tell apart.
 *
 * The distinction that matters most is the middle one: WOULD_BE_ELIGIBLE is a
 * hypothetical, and the brief forbids showing a hypothetical as current
 * authority. It is reached only when the switch is OFF or the person is not
 * assigned — so it always reads as "if enabled and assigned", never as "can".
 */
// The states, their words and the blocker glossary live in ./authority, which
// has no imports at all and is therefore safe to pull into a browser bundle.
// They are re-exported here so every existing importer keeps working and there
// is still exactly one definition of each.
export {
  AUTHORITY_LABEL, AUTHORITY_IS_CURRENT, BLOCKER_TEXT, NEVER_OVERRIDDEN_BLOCKERS,
} from './authority'
export type { AuthorityState } from './authority'

/** What the database says about one person, on one case, in one role. */
export interface EffectiveVerdict {
  readonly actualEligible: boolean
  readonly actualBlockers: readonly string[]
  readonly effectiveEligible: boolean
  readonly overrideUsed: boolean
  readonly overrideActive: boolean
  readonly available: boolean
}

/**
 * Effective eligibility, asked of 0071 directly.
 *
 * This is the SAME function the assignment trigger, the case-access gate and
 * the signing RPC consult. Asking it here rather than recomputing the rule is
 * what stops the screen and the database disagreeing — and a screen that
 * disagrees with the database about authority is worse than no screen.
 *
 * It takes an actor id, so it is callable only by the service role; the
 * Cockpit runs as the service role behind the admin layout.
 */
export async function getEffectiveEligibility(
  supabase: AdminClient, practitionerId: string, caseId: string, role: CockpitRole,
): Promise<EffectiveVerdict> {
  const { data, error } = await supabase.rpc('effective_eligibility' as never, {
    p_actor: practitionerId, p_case_id: caseId, p_case_role: role,
  } as never)
  const row = Array.isArray(data) ? data[0] : data
  if (error || !row) {
    return {
      actualEligible: false, actualBlockers: ['eligibility_unavailable'],
      effectiveEligible: false, overrideUsed: false, overrideActive: false,
      available: false,
    }
  }
  const r = row as Record<string, unknown>
  return {
    actualEligible: r.actual_eligible === true,
    actualBlockers: Array.isArray(r.actual_blockers) ? (r.actual_blockers as string[]) : [],
    effectiveEligible: r.effective_eligible === true,
    overrideUsed: r.override_used === true,
    overrideActive: r.override_active === true,
    available: true,
  }
}

/**
 * Turn a database verdict into one of the five labels, WITHOUT re-deciding it.
 *
 * Current authority is never computed here: ELIGIBLE, OVERRIDE_ACTIVE and
 * NEVER_PERMITTED all come straight from what 0071 returned.
 *
 * WOULD_BE_ELIGIBLE is the one composed answer, and it is composed precisely
 * because the database will not answer a hypothetical: with the switch OFF,
 * effective_eligibility() correctly reports "no". Saying "would be eligible if
 * enabled and assigned" needs that counterfactual, so it is built from the
 * scope list the database publishes — and it is labelled as a hypothetical
 * everywhere it appears, never as authority the person currently holds.
 */
/** The approved override scope, as the database publishes it. */
export interface OverrideScope {
  readonly blockers: readonly string[]
  readonly available: boolean
}

/**
 * Read the override scope from 0071.
 *
 * The list is NOT restated in TypeScript. If this read fails the scope is
 * unavailable and nothing is classified, rather than a shorter or longer list
 * being assumed — a guessed scope is how a hypothetical turns into a claim.
 */
export async function getOverrideScope(supabase: AdminClient): Promise<OverrideScope> {
  const { data, error } = await supabase.rpc(
    'overridable_eligibility_blockers' as never, {} as never,
  )
  if (error || !Array.isArray(data)) return { blockers: [], available: false }
  return { blockers: data as string[], available: true }
}

/**
 * Turn a database verdict into one label. PURE, and deliberately so.
 *
 * Synchronous, no client, no I/O: everything it can say is a function of what
 * the database already returned. That is what makes the central safety property
 * testable rather than merely asserted —
 *
 *   NO COMBINATION OF INPUTS PRODUCES CURRENT AUTHORITY
 *   THAT THE DATABASE DID NOT ALREADY GRANT.
 *
 * ELIGIBLE comes from `actualEligible`. OVERRIDE_ACTIVE requires
 * `effectiveEligible`, which only 0071 can set. NEVER_PERMITTED is decided
 * against the scope list 0071 publishes. The one composed answer,
 * WOULD_BE_ELIGIBLE, is a hypothetical and is excluded from
 * AUTHORITY_IS_CURRENT, so it cannot gate an action however it is rendered.
 */
export function classifyAuthority(
  verdict: EffectiveVerdict,
  scope: OverrideScope,
  opts: { isTestIdentity: boolean; caseIsTest: boolean; assigned: boolean },
): AuthorityState {
  // The spine could not be asked. Claim nothing in either direction.
  if (!verdict.available) return 'UNKNOWN'

  // Genuine professional eligibility, unconditionally. No override involved,
  // so an unavailable scope cannot affect this answer.
  if (verdict.actualEligible) return 'ELIGIBLE'

  // Live authority the database has already granted. Stated before the scope
  // check, because a granted override is a fact, not a forecast, and it must
  // not become UNKNOWN just because the scope list failed to load.
  if (verdict.effectiveEligible && opts.assigned) return 'OVERRIDE_ACTIVE'

  // Beyond here, every answer depends on knowing what the override may reach.
  if (!scope.available) return 'UNKNOWN'

  // One blocker outside the approved scope and no override can ever reach it.
  if (verdict.actualBlockers.some((b) => !scope.blockers.includes(b))) return 'NEVER_PERMITTED'

  // Everything in scope, and the designations are right: it would pass once
  // the switch is on and the person is assigned. Explicitly hypothetical.
  if (opts.isTestIdentity && opts.caseIsTest) return 'WOULD_BE_ELIGIBLE'

  return 'NOT_ELIGIBLE'
}

// ─── People ──────────────────────────────────────────────────────────────────

export interface PersonRow {
  readonly id: string
  readonly fullName: string | null
  readonly accountRole: string
  readonly isTestData: boolean
  readonly isPractitioner: boolean
  /** NULL means NOT YET ESTABLISHED. It is never inferred and never defaulted
   *  to a category: an empty professional class is a fact about the record,
   *  not a gap to be filled in by the interface. */
  readonly practitionerCategory: string | null
  readonly practitionerStatus: string | null
  readonly practitionerActive: boolean | null
  readonly activeRoles: readonly { caseId: string; role: string }[]
}

export async function listPeople(supabase: AdminClient): Promise<PersonRow[]> {
  const [{ data: profiles }, { data: practitioners }, { data: roles }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, role, is_test_data'),
    supabase.from('practitioners').select('id, category, status, is_active'),
    supabase.from('case_team_roles').select('case_id, practitioner_id, team_role').is('ended_at', null),
  ])

  const pracById = new Map((practitioners ?? []).map((p) => [p.id, p]))
  const rolesById = new Map<string, { caseId: string; role: string }[]>()
  for (const r of roles ?? []) {
    const list = rolesById.get(r.practitioner_id) ?? []
    list.push({ caseId: r.case_id, role: r.team_role })
    rolesById.set(r.practitioner_id, list)
  }

  return (profiles ?? []).map((p) => {
    const prac = pracById.get(p.id)
    return {
      id: p.id,
      fullName: p.full_name ?? null,
      accountRole: p.role,
      isTestData: p.is_test_data === true,
      isPractitioner: !!prac,
      practitionerCategory: prac?.category ?? null,
      practitionerStatus: prac?.status ?? null,
      practitionerActive: prac ? prac.is_active === true : null,
      activeRoles: rolesById.get(p.id) ?? [],
    }
  }).sort((a, b) => (a.fullName ?? '').localeCompare(b.fullName ?? ''))
}

/** The filters the overview offers. `role` buckets map onto what the records
 *  actually say; there is no separate "student" or "coach" account type, so
 *  those buckets are derived from the case roles a person holds. */
export type PeopleFilter =
  | 'all' | 'clients' | 'practitioners' | 'students' | 'coaches'
  | 'administrators' | 'test' | 'eligible' | 'not_eligible'

export function filterPeople(
  people: readonly PersonRow[],
  filter: PeopleFilter,
  eligibleIds: ReadonlySet<string>,
): PersonRow[] {
  switch (filter) {
    case 'clients':         return people.filter((p) => p.accountRole === 'user')
    case 'practitioners':   return people.filter((p) => p.isPractitioner)
    case 'students':        return people.filter((p) => p.activeRoles.some((r) => r.role === 'student'))
    case 'coaches':         return people.filter((p) => p.activeRoles.some((r) => r.role === 'contributor'))
    case 'administrators':  return people.filter((p) => p.accountRole === 'admin')
    case 'test':            return people.filter((p) => p.isTestData)
    case 'eligible':        return people.filter((p) => eligibleIds.has(p.id))
    case 'not_eligible':    return people.filter((p) => p.isPractitioner && !eligibleIds.has(p.id))
    default:                return [...people]
  }
}

export function searchPeople(people: readonly PersonRow[], q: string): PersonRow[] {
  const needle = q.trim().toLowerCase()
  if (!needle) return [...people]
  return people.filter((p) =>
    (p.fullName ?? '').toLowerCase().includes(needle) ||
    p.accountRole.toLowerCase().includes(needle) ||
    (p.practitionerCategory ?? '').toLowerCase().includes(needle))
}

// ─── Case team ───────────────────────────────────────────────────────────────

export interface CaseTeamMember {
  readonly id: string
  readonly practitionerId: string
  readonly practitionerName: string | null
  readonly role: string
  readonly supervisorId: string | null
  readonly supervisorName: string | null
  readonly startedAt: string | null
  readonly endedAt: string | null
  readonly endReason: string | null
}

export interface CaseTeamView {
  readonly caseId: string
  readonly caseStatus: string
  readonly caseIsTest: boolean
  readonly clientId: string
  readonly clientName: string | null
  readonly active: readonly CaseTeamMember[]
  /** Ended roles. Shown, never deleted: assignment history is the record of
   *  who was responsible when, and clearing a cast must not erase it. */
  readonly history: readonly CaseTeamMember[]
}

export async function getCaseTeam(
  supabase: AdminClient, caseId: string,
): Promise<CaseTeamView | null> {
  const { data: c } = await supabase
    .from('client_cases')
    .select('id, client_id, status, is_test_data')
    .eq('id', caseId)
    .maybeSingle()
  if (!c) return null

  const { data: client } = await supabase
    .from('profiles').select('full_name').eq('id', c.client_id).maybeSingle()

  const { data: roles } = await supabase
    .from('case_team_roles')
    .select('id, practitioner_id, team_role, supervisor_id, started_at, ended_at, end_reason')
    .eq('case_id', caseId)
    .order('started_at', { ascending: true })

  const ids = new Set<string>()
  for (const r of roles ?? []) {
    ids.add(r.practitioner_id)
    if (r.supervisor_id) ids.add(r.supervisor_id)
  }
  const { data: names } = ids.size
    ? await supabase.from('profiles').select('id, full_name').in('id', [...ids])
    : { data: [] as { id: string; full_name: string | null }[] }
  const nameById = new Map((names ?? []).map((n) => [n.id, n.full_name ?? null]))

  const shape = (r: NonNullable<typeof roles>[number]): CaseTeamMember => ({
    id: r.id,
    practitionerId: r.practitioner_id,
    practitionerName: nameById.get(r.practitioner_id) ?? null,
    role: r.team_role,
    supervisorId: r.supervisor_id ?? null,
    supervisorName: r.supervisor_id ? nameById.get(r.supervisor_id) ?? null : null,
    startedAt: r.started_at ?? null,
    endedAt: r.ended_at ?? null,
    endReason: r.end_reason ?? null,
  })

  return {
    caseId: c.id,
    caseStatus: c.status,
    caseIsTest: c.is_test_data === true,
    clientId: c.client_id,
    clientName: client?.full_name ?? null,
    active: (roles ?? []).filter((r) => !r.ended_at).map(shape),
    history: (roles ?? []).filter((r) => r.ended_at).map(shape),
  }
}

/**
 * Human-readable text for a database refusal.
 *
 * The database messages are precise but written for a developer. These are
 * written for the Founder, and they deliberately keep the blocker list,
 * because "not assignable" without saying what is missing is the kind of
 * error that sends someone hunting through tables.
 */
export function explainAssignmentError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('not assignable as')) {
    const blockers = message.split(':').slice(-1)[0]?.trim()
    return `The database refused this assignment because the person does not meet the requirements for that role${blockers ? `: ${blockers}` : ''}. Turning testing mode on allows missing evidence to be set aside, but never an adverse finding such as an outstanding DBS check.`
  }
  if (m.includes('uniq_active_lead_per_case') || m.includes('duplicate key')) {
    return 'This case already has an active Lead Practitioner. End the existing Lead assignment first, or replace it.'
  }
  if (m.includes('uniq_active_role_per_practitioner_case')) {
    return 'That person already holds an active role on this case. One active role per person per case.'
  }
  if (m.includes('supervisor')) {
    return 'A Student or supervised role needs a named supervisor who already holds an active non-student role on this case. Assign the Lead first.'
  }
  if (m.includes('ni verified practitioner') || m.includes('category 3')) {
    return 'An NI Verified Practitioner (Category 3) cannot be the sole Lead Responsible Practitioner. This governance rule is never relaxed by testing mode.'
  }
  if (m.includes('only an administrator')) {
    return 'Only an administrator may change a test designation.'
  }
  if (m.includes('violates row-level security') || m.includes('permission denied')) {
    return 'The database refused this write. The Cockpit may read freely but may only '
      + 'assign roles that the eligibility spine permits — this refusal is that rule working.'
  }
  return message
}

// ─── Person detail ───────────────────────────────────────────────────────────

/** The evidence behind a verdict, as practitioner_eligibility() reports it.
 *  Every field may be NULL, and a NULL is rendered as not established — never
 *  as a zero, a blank, or an assumed state. */
export interface EligibilityEvidence {
  readonly category: string | null
  readonly requiredCover: number | null
  readonly actualCover: number | null
  readonly indemnityExpiry: string | null
  readonly credentialState: string | null
  readonly scopeState: string | null
  readonly agreementState: string | null
  readonly evaluatedAt: string | null
}

export interface RoleEligibility {
  readonly role: CockpitRole
  readonly eligible: boolean
  readonly blockers: readonly string[]
  readonly evidence: EligibilityEvidence | null
  readonly available: boolean
}

/**
 * Per-role eligibility WITH the evidence behind it.
 *
 * contributor_eligibility() returns only a verdict and blockers — 0072 gave
 * the non-clinical role a deliberately narrower rule set — so `evidence` is
 * null for that role rather than padded out with fields it never computed.
 */
export async function getRoleEligibility(
  supabase: AdminClient, practitionerId: string, role: CockpitRole,
): Promise<RoleEligibility> {
  const fn = role === 'contributor' ? 'contributor_eligibility' : 'practitioner_eligibility'
  const args = role === 'contributor'
    ? { p_practitioner_id: practitionerId }
    : { p_practitioner_id: practitionerId, p_case_role: role }

  const { data, error } = await supabase.rpc(fn as never, args as never)
  const row = Array.isArray(data) ? data[0] : data
  if (error || !row) {
    return {
      role, eligible: false, blockers: ['eligibility_unavailable'],
      evidence: null, available: false,
    }
  }
  const r = row as Record<string, unknown>
  const num = (v: unknown) => (typeof v === 'number' ? v : v == null ? null : Number(v))
  const str = (v: unknown) => (typeof v === 'string' ? v : null)

  return {
    role,
    eligible: r.eligible === true,
    blockers: Array.isArray(r.blockers) ? (r.blockers as string[]) : [],
    evidence: role === 'contributor' ? null : {
      category: str(r.category),
      requiredCover: num(r.required_cover),
      actualCover: num(r.actual_cover),
      indemnityExpiry: str(r.indemnity_expiry),
      credentialState: str(r.credential_state),
      scopeState: str(r.scope_state),
      agreementState: str(r.agreement_state),
      evaluatedAt: str(r.evaluated_at),
    },
    available: true,
  }
}

export interface PractitionerRecord {
  readonly displayName: string
  readonly status: string
  readonly isActive: boolean
  readonly isTestData: boolean
  readonly category: string | null
  readonly tier: string | null
  readonly trustLevel: string | null
  readonly registrationBody: string | null
  readonly registrationNumber: string | null
  readonly registrationStatus: string | null
  readonly insuranceProvider: string | null
  readonly insuranceExpiry: string | null
  readonly indemnityRequired: boolean | null
  readonly dbsStatus: string | null
  readonly dbsCheckedAt: string | null
  readonly credentialsVerificationStatus: string | null
  readonly scopeOfPractice: string | null
  readonly scopeStatus: string | null
}

export interface PersonCaseRole {
  readonly caseId: string
  readonly role: string
  readonly caseIsTest: boolean
  readonly supervisorId: string | null
  readonly supervisorName: string | null
  readonly startedAt: string | null
  readonly endedAt: string | null
  readonly endReason: string | null
}

export interface PersonDetail {
  readonly id: string
  readonly fullName: string | null
  readonly accountRole: string
  readonly isTestData: boolean
  /** NULL when this identity has no practitioner record at all — a client. */
  readonly practitioner: PractitionerRecord | null
  readonly activeRoles: readonly PersonCaseRole[]
  readonly historicRoles: readonly PersonCaseRole[]
}

export async function getPerson(
  supabase: AdminClient, userId: string,
): Promise<PersonDetail | null> {
  const { data: profile } = await supabase
    .from('profiles').select('id, full_name, role, is_test_data').eq('id', userId).maybeSingle()
  if (!profile) return null

  const [{ data: prac }, { data: roles }] = await Promise.all([
    // One string LITERAL, deliberately. Supabase infers the row type from the
    // select text at compile time, so a concatenated expression silently
    // degrades every column to an error type.
    // eslint-disable-next-line max-len
    supabase.from('practitioners').select('display_name, status, is_active, is_test_data, category, practitioner_tier, trust_level, registration_body, registration_number, registration_status, insurance_provider, insurance_expiry, indemnity_required, dbs_status, dbs_checked_at, credentials_verification_status, scope_of_practice, scope_status').eq('id', userId).maybeSingle(),
    supabase.from('case_team_roles')
      .select('case_id, team_role, supervisor_id, started_at, ended_at, end_reason')
      .eq('practitioner_id', userId).order('started_at', { ascending: false }),
  ])

  // Test designation of each case the person touches, plus supervisor names.
  const caseIds = [...new Set((roles ?? []).map((r) => r.case_id))]
  const supervisorIds = [...new Set((roles ?? []).map((r) => r.supervisor_id).filter(Boolean))]

  const [{ data: cases }, { data: sups }] = await Promise.all([
    caseIds.length
      ? supabase.from('client_cases').select('id, is_test_data').in('id', caseIds)
      : Promise.resolve({ data: [] as { id: string; is_test_data: boolean }[] }),
    supervisorIds.length
      ? supabase.from('profiles').select('id, full_name').in('id', supervisorIds as string[])
      : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
  ])

  const testById = new Map((cases ?? []).map((c) => [c.id, c.is_test_data === true]))
  const supById = new Map((sups ?? []).map((s) => [s.id, s.full_name ?? null]))

  const shape = (r: NonNullable<typeof roles>[number]): PersonCaseRole => ({
    caseId: r.case_id,
    role: r.team_role,
    caseIsTest: testById.get(r.case_id) ?? false,
    supervisorId: r.supervisor_id ?? null,
    supervisorName: r.supervisor_id ? supById.get(r.supervisor_id) ?? null : null,
    startedAt: r.started_at ?? null,
    endedAt: r.ended_at ?? null,
    endReason: r.end_reason ?? null,
  })

  return {
    id: profile.id,
    fullName: profile.full_name ?? null,
    accountRole: profile.role,
    isTestData: profile.is_test_data === true,
    practitioner: prac ? {
      displayName: prac.display_name,
      status: prac.status,
      isActive: prac.is_active === true,
      isTestData: prac.is_test_data === true,
      category: prac.category ?? null,
      tier: prac.practitioner_tier ?? null,
      trustLevel: (prac.trust_level as string | null) ?? null,
      registrationBody: prac.registration_body ?? null,
      registrationNumber: prac.registration_number ?? null,
      registrationStatus: prac.registration_status ?? null,
      insuranceProvider: prac.insurance_provider ?? null,
      insuranceExpiry: prac.insurance_expiry ?? null,
      indemnityRequired: prac.indemnity_required ?? null,
      dbsStatus: prac.dbs_status ?? null,
      dbsCheckedAt: prac.dbs_checked_at ?? null,
      credentialsVerificationStatus: prac.credentials_verification_status ?? null,
      scopeOfPractice: prac.scope_of_practice ?? null,
      scopeStatus: prac.scope_status ?? null,
    } : null,
    activeRoles: (roles ?? []).filter((r) => !r.ended_at).map(shape),
    historicRoles: (roles ?? []).filter((r) => r.ended_at).map(shape),
  }
}

// ─── Cases ───────────────────────────────────────────────────────────────────

export interface CaseSummary {
  readonly id: string
  readonly clientId: string
  readonly clientName: string | null
  readonly status: string
  readonly isTest: boolean
  readonly createdAt: string | null
  readonly activeRoleCount: number
}

/** The case selector. Test cases first, because during pre-launch testing they
 *  are the only ones a role may be added to. */
export async function listCases(supabase: AdminClient): Promise<CaseSummary[]> {
  const { data: cases } = await supabase
    .from('client_cases')
    .select('id, client_id, status, is_test_data, created_at')
    .order('created_at', { ascending: false })
  if (!cases?.length) return []

  const [{ data: names }, { data: roles }] = await Promise.all([
    supabase.from('profiles').select('id, full_name')
      .in('id', [...new Set(cases.map((c) => c.client_id))]),
    supabase.from('case_team_roles').select('case_id').is('ended_at', null),
  ])
  const nameById = new Map((names ?? []).map((n) => [n.id, n.full_name ?? null]))
  const counts = new Map<string, number>()
  for (const r of roles ?? []) counts.set(r.case_id, (counts.get(r.case_id) ?? 0) + 1)

  return cases
    .map((c) => ({
      id: c.id,
      clientId: c.client_id,
      clientName: nameById.get(c.client_id) ?? null,
      status: c.status,
      isTest: c.is_test_data === true,
      createdAt: c.created_at ?? null,
      activeRoleCount: counts.get(c.id) ?? 0,
    }))
    .sort((a, b) => Number(b.isTest) - Number(a.isTest))
}

// ─── Audit ───────────────────────────────────────────────────────────────────

export interface AuditRow {
  readonly id: string
  readonly actorId: string | null
  readonly actorName: string | null
  readonly actorRole: string | null
  readonly action: string
  readonly resourceType: string | null
  readonly resourceId: string | null
  readonly metadata: Record<string, unknown> | null
  readonly createdAt: string | null
}

/**
 * Read the audit trail.
 *
 * NOTE ON WHAT IS NOT HERE: no clinical content. The Cockpit writes structural
 * facts to audit_logs — who assigned whom, to what role, on which case, under
 * what authority — and never a symptom, an answer or a note. A compliance log
 * that quietly accumulates clinical data becomes a second, unprotected copy of
 * the record.
 */
export async function getAuditTrail(
  supabase: AdminClient,
  opts: { resourceId?: string; actions?: readonly string[]; limit?: number } = {},
): Promise<AuditRow[]> {
  let q = supabase
    .from('audit_logs')
    .select('id, actor_id, actor_role, action, resource_type, resource_id, metadata, created_at')
    .order('created_at', { ascending: false })
    .limit(opts.limit ?? 50)

  if (opts.resourceId) q = q.eq('resource_id', opts.resourceId)
  if (opts.actions?.length) q = q.in('action', opts.actions as string[])

  const { data } = await q
  if (!data?.length) return []

  const actorIds = [...new Set(data.map((r) => r.actor_id).filter(Boolean))] as string[]
  const { data: names } = actorIds.length
    ? await supabase.from('profiles').select('id, full_name').in('id', actorIds)
    : { data: [] as { id: string; full_name: string | null }[] }
  const nameById = new Map((names ?? []).map((n) => [n.id, n.full_name ?? null]))

  return data.map((r) => ({
    id: r.id,
    actorId: r.actor_id ?? null,
    actorName: r.actor_id ? nameById.get(r.actor_id) ?? null : null,
    actorRole: r.actor_role ?? null,
    action: r.action,
    resourceType: r.resource_type ?? null,
    resourceId: r.resource_id ?? null,
    metadata: (r.metadata as Record<string, unknown> | null) ?? null,
    createdAt: r.created_at ?? null,
  }))
}

/**
 * The audit actions relevant to the Cockpit.
 *
 * MOST OF THESE ARE WRITTEN BY THE DATABASE, NOT BY THIS APPLICATION.
 * `testing_mode.changed`, `case_team_role.assigned` and `case_team_role.ended`
 * come from AFTER triggers installed by 0069/0071, which is strictly better
 * than an application write: a caller cannot forget them, and cannot skip them
 * by writing the table directly.
 *
 * `cockpit.*` entries are the few things no trigger covers.
 *
 * THE ATTRIBUTION GAP IS CLOSED AT ITS SOURCE.
 *
 * An earlier version listed `cockpit.case_role.ended_by`: a second row the
 * application wrote because audit_case_team_role_change() attributes an END to
 * auth.uid(), which is NULL for a service-role update. That was a patch over
 * the wrong layer — two rows for one event, the authoritative one anonymous,
 * and skippable by any caller that forgot it.
 *
 * The Cockpit now makes those writes AS THE ADMINISTRATOR, so the database
 * writes one correctly attributed row inside the same transaction as the
 * change. The supplementary row is gone, and so is the action name.
 */
export const COCKPIT_AUDIT_ACTIONS = [
  'testing_mode.changed',
  'case_team_role.assigned',
  'case_team_role.ended',
  'profile.test_designation_changed',
  'case.test_designation_changed',
  'case_taking.signed',
  'cockpit.test_cast.loaded',
  'cockpit.test_cast.cleared',
] as const

// ─── The four test identities ────────────────────────────────────────────────

/**
 * The test cast.
 *
 * NOTHING PROFESSIONAL IS INVENTED HERE.
 *
 * There is no category, no registration body, no DBS status, no indemnity and
 * no scope approval in these definitions, because the Founder's brief forbids
 * fabricating any of them and because none is needed: all four of the gaps
 * these identities have —
 *
 *   practitioner_class_not_set, credential_missing, scope_missing,
 *   indemnity_missing, no_current_agreement_acceptance
 *
 * — are inside overridable_eligibility_blockers(), so testing mode can set
 * them aside honestly. Their professional category reads "Not set" on every
 * screen, which is true, and is exactly what the Founder should see.
 *
 * `isActive` is true because that is a true statement about the account, not a
 * professional claim: practitioner_not_active is NOT overridable, so an
 * inactive cast member could never hold a role at all.
 */
export interface TestCastMember {
  readonly slot: TeamSlot
  readonly email: string
  readonly displayName: string
  readonly role: CockpitRole
  readonly clinical: boolean
  readonly needsSupervisor: boolean
}

export const TEST_CAST: readonly TestCastMember[] = [
  {
    slot: 'case_taker', email: 'ni-test-casetaker@natural-intelligence.uk',
    displayName: 'NI Test — Case Taker', role: 'student',
    clinical: true, needsSupervisor: true,
  },
  {
    slot: 'supervised', email: 'ni-test-supervised@natural-intelligence.uk',
    displayName: 'NI Test — Supervised Practitioner', role: 'student',
    clinical: true, needsSupervisor: true,
  },
  {
    slot: 'specialist', email: 'ni-test-specialist@natural-intelligence.uk',
    displayName: 'NI Test — Specialist', role: 'care_team',
    clinical: true, needsSupervisor: false,
  },
  {
    slot: 'coach', email: 'ni-test-coach@natural-intelligence.uk',
    displayName: 'NI Test — Coach', role: 'contributor',
    clinical: false, needsSupervisor: false,
  },
] as const
