// ─── Authority states and their words ────────────────────────────────────────
//
// PURE. ZERO IMPORTS. CLIENT-SAFE.
//
// This module exists for a structural reason, not a stylistic one. The db
// package's root barrel re-exports server.ts (next/headers) and consent/server
// (node:crypto), which makes it server-only by construction. A client
// component that imported these constants through that barrel would drag
// server code into the browser bundle and break the production build — while
// type-checking and the dev server both stayed perfectly happy.
//
// So the constants a client component legitimately needs live here, imported
// through the `@natural-intelligence/db/cockpit/authority` subpath, and
// adminCockpit.ts re-exports them. One definition, reachable from both sides.

// ─── The master testing switch, as a shape ───────────────────────────────────

/**
 * THREE states, not two.
 *
 * A failed read is NOT "off". This is the correction that matters most in the
 * whole Cockpit, so it is worth stating plainly why.
 *
 * The database grants override authority; this code only describes it. If the
 * switch is genuinely ON and the read fails, the database carries on granting
 * overrides while a two-state reading concludes "off", hides the banner, and
 * presents every verdict as settled professional eligibility. The interface
 * would be at its most reassuring exactly when it knew least.
 *
 * So an unreadable switch is reported as `unknown`: the banner shouts, and
 * authority-sensitive actions are withheld until the state can be
 * established. Withholding is safe in both directions — if the switch is
 * really off, the worst case is an administrator waiting; if it is really on,
 * nobody has been told a comforting lie.
 */
export type TestingModeStatus = 'on' | 'off' | 'unknown'

export interface TestingModeState {
  /** The authoritative switch. Never read from an environment variable or
   *  from browser storage: those can disagree with the database, and the
   *  database is what actually grants authority. */
  readonly status: TestingModeStatus
  /** True ONLY when the switch was read and is on. Never true for `unknown`,
   *  so no caller can mistake "we could not tell" for "overrides are live". */
  readonly enabled: boolean
  /** Whether a newly created case is designated test. NULL when unknown — it
   *  is not defaulted, because a fabricated default is how a screen starts
   *  lying. */
  readonly newCasesDefaultTest: boolean | null
  readonly changedBy: string | null
  readonly changedByName: string | null
  readonly changedAt: string | null
  /** Why the read failed, for the warning banner. Only the message is carried,
   *  never the full error object. */
  readonly readError: string | null
}

/**
 * Authority-sensitive actions are withheld while the switch state is unknown.
 *
 * A UI precaution on top of database enforcement, never instead of it: 0071
 * refuses an unauthorised assignment whatever this returns.
 */
export function authorityActionsBlocked(state: TestingModeState): boolean {
  return state.status === 'unknown'
}

export const TESTING_MODE_UNKNOWN_REASON =
  'Testing-mode status cannot be established. Overrides may or may not be active. '
  + 'Authority-sensitive actions are withheld until this is resolved.'

// ─── Authority states ────────────────────────────────────────────────────────

/**
 * The five authority states the Founder has to be able to tell apart, plus an
 * honest sixth for "we could not ask".
 *
 * The distinction that matters most is WOULD_BE_ELIGIBLE: it is a
 * hypothetical, and a hypothetical must never be presented as current
 * authority. It is excluded from AUTHORITY_IS_CURRENT below, which is the
 * machine-checkable form of that rule.
 */
export type AuthorityState =
  | 'ELIGIBLE'              // professionally eligible, no override involved
  | 'OVERRIDE_ACTIVE'       // currently authorised through the testing override
  | 'WOULD_BE_ELIGIBLE'     // would pass IF the switch were on AND they were assigned
  | 'NOT_ELIGIBLE'          // not eligible, and the override would not help
  | 'NEVER_PERMITTED'       // an adverse finding: no override can ever reach it
  | 'UNKNOWN'               // the spine could not be asked; nothing is claimed

export const AUTHORITY_LABEL: Record<AuthorityState, string> = {
  ELIGIBLE: 'Professionally eligible',
  OVERRIDE_ACTIVE: 'Authorised through testing override',
  WOULD_BE_ELIGIBLE: 'Would be eligible under testing mode, if enabled and assigned',
  NOT_ELIGIBLE: 'Not professionally eligible',
  NEVER_PERMITTED: 'Not permitted, even under testing mode',
  UNKNOWN: 'Cannot be established',
}

/**
 * Which states assert authority the person CURRENTLY holds.
 *
 * Only the two the database can grant. Everything else is a forecast, a
 * refusal or an admission of ignorance, and none of those may gate an action
 * or be drawn as though it were settled.
 */
export const AUTHORITY_IS_CURRENT: Record<AuthorityState, boolean> = {
  ELIGIBLE: true,
  OVERRIDE_ACTIVE: true,
  WOULD_BE_ELIGIBLE: false,   // hypothetical — never current authority
  NOT_ELIGIBLE: false,
  NEVER_PERMITTED: false,
  UNKNOWN: false,
}

/**
 * Plain English for the blocker codes 0064/0071/0072 return.
 *
 * LABELLING, NOT LOGIC. Nothing branches on this map. Whether a blocker is
 * overridable is answered by overridable_eligibility_blockers() in the
 * database, never by which group a code appears under here — the grouping is
 * for the reader.
 *
 * Absent evidence and adverse findings are worded differently on purpose: the
 * first is "we do not have it yet", the second is "we have it and it is a
 * problem". The override reaches only the first kind.
 */
export const BLOCKER_TEXT: Record<string, string> = {
  // ── Absent evidence: inside the published override scope ──────────────────
  practitioner_class_not_set: 'Professional category not yet established',
  credential_missing: 'No qualification evidence recorded',
  credentials_not_verified: 'Qualification evidence recorded but not yet verified',
  scope_missing: 'No scope of practice recorded',
  scope_not_approved: 'Scope of practice recorded but not yet approved',
  scope_role_not_permitted: 'Approved scope does not yet cover this role',
  indemnity_missing: 'No indemnity insurance recorded',
  indemnity_unverified: 'Indemnity recorded but not yet verified',
  indemnity_requirement_unknown: 'Indemnity requirement not yet determined',
  indemnity_insufficient: 'Indemnity cover below the level required for this role',
  no_current_agreement_acceptance: 'No current professional agreement acceptance',

  // ── Adverse findings: outside the override scope, permanently ─────────────
  dbs_outstanding: 'DBS check outstanding — an adverse finding, never overridden',
  credential_revoked: 'Qualification revoked — an adverse finding, never overridden',
  scope_suspended: 'Scope of practice suspended — an adverse finding, never overridden',
  practitioner_not_active: 'Practitioner record is not active',
  lead_requires_verified_category: 'An NI Verified Practitioner cannot be the sole Lead',

  // ── A read failure, not a finding about the person ────────────────────────
  eligibility_unavailable: 'The eligibility spine could not be reached',
}

/** The adverse findings, named so the switch panel can state its limits
 *  concretely. These are listed because each is ABSENT from the database's
 *  published override scope — this array is documentation of that fact, and a
 *  test asserts the two never overlap. */
export const NEVER_OVERRIDDEN_BLOCKERS = [
  'dbs_outstanding',
  'credential_revoked',
  'scope_suspended',
  'practitioner_not_active',
  'lead_requires_verified_category',
] as const
