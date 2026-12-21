export { createClient } from './client'
export { createServerSupabaseClient } from './server'
export { createAdminClient } from './admin'
export * from './email'
export type { Database } from './types'

// UI branching engine (Sprint 16.2 Phase C2)
// Parallel to clinicalScoringRules — different pipeline, different concern.
export * from './intake'

// Clinical Reasoning Trace (Sprint 17)
export * from './crt'

// Admin Cockpit read layer (WP3). Server-side only in practice: it runs as the
// service role, behind the admin (protected) layout.
export {
  COCKPIT_ROLES, TEAM_SLOTS, AUTHORITY_LABEL, AUTHORITY_IS_CURRENT,
  TESTING_MODE_UNKNOWN_REASON,
  getTestingMode, authorityActionsBlocked,
  getActualEligibility, getEffectiveEligibility,
  getOverrideScope, classifyAuthority,
  listPeople, filterPeople, searchPeople,
  getRoleEligibility, getPerson, listCases,
  getAuditTrail, COCKPIT_AUDIT_ACTIONS, TEST_CAST,
  getCaseTeam, explainAssignmentError,
} from './cockpit/adminCockpit'

// Synthetic case provenance — see cockpit/syntheticCase.ts and migration 0085.
export {
  CASES_DENIED_TO_THE_TEST_CAST, DENIED_CASE_REFUSAL, mayReceiveTestCast,
} from './cockpit/syntheticCase'
export type {
  TestingModeState, TestingModeStatus, CockpitRole, TeamSlot,
  EligibilityVerdict, EffectiveVerdict, OverrideScope, AuthorityState,
  PersonRow, PeopleFilter, CaseTeamMember, CaseTeamView,
  EligibilityEvidence, RoleEligibility, PractitionerRecord,
  PersonCaseRole, PersonDetail, CaseSummary, AuditRow, TestCastMember,
} from './cockpit/adminCockpit'

// ── Sprint 3 safety floor ─────────────────────────────────────────────────────
export * from './consent'
export * from './rights'

// Signup / foundational consent. SERVER ONLY — reaches node:crypto. Safe in
// this barrel because the root barrel already re-exports server.ts
// (next/headers) and is therefore server-only by construction; it is NOT
// re-exported from './consent', which a client component imports. See
// packages/db/src/consent/server.ts.
export * from './consent/server'

// Administrative second-factor assurance. Exported so the admin layout can ask
// the one question; nothing here enrols, verifies or removes a factor.
export * from './security/adminAssurance'

// Attributed administrative audit. The actor is derived from the session.
export * from './security/adminAudit'
