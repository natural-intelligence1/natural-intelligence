// ─── Case-taking persistence — BACKEND FOUNDATION ───────────────────────────
//
// This barrel deliberately exposes ONLY the case-taking domain, its sign-off
// authority and the single write path. The Consultation Cockpit pilot modules
// (pilot, mappingPack, diggingEdges, capture, safetyLinks, annex1, guidance,
// sectionStatus, studentMode, worklog, synopsisContribution) live on
// ux/calm-client-and-cockpit and are NOT part of this release.
//
// STATUS: LIVE / DORMANT. Migration 0066 creates the tables and the
// authority, immutability and revision triggers. Nothing in the practitioner
// interface is wired to them yet — no autosave, no answer persistence, no
// observations, no safety answers, no section progress, no UI sign-off, no
// Lead submission. That wiring is a later, separate decision.
//
//   caseTakingActor.ts     who is acting, and the display name for attribution
//   caseTaking.ts          the state machine and the completion offer. Persists
//                          NOTHING — in-memory only, and a structural test
//                          enforces that it gains no database write
//   caseTakingSignOff.ts   THE authority guard and THE only supported writer
//                          of signed_off_at / signed_off_by

export {
  CASE_TAKING_ACTOR_ROLES, isCaseTakingActorRole,
} from './caseTakingActor'
export type {
  CaseTakingActorRole, CaseTakingActorIdentity,
} from './caseTakingActor'

export {
  CASE_ROLES, CASE_TAKING_STATES, CASE_TAKING_STATE_LABELS,
  CASE_TAKING_REFUSALS, CASE_TAKING_REFUSAL_MESSAGES,
  isCaseRole, isEditable, isLead, roleLabel, completionOffer,
  newCaseTakingRecord, submitToLead, beginLeadReview, markReadyForSignOff,
  signOff, amendAfterSignOff, applyCompletion,
} from './caseTaking'
export type {
  CaseRole, CaseTakingState, CaseTakingActor, CaseTakingAction, CompletionOffer,
  CaseTakingRecord, CaseTakingEvent, CaseTakingResult, CaseTakingRefusalCode,
  TransitionInput,
} from './caseTaking'

// THE canonical authority guard and the single write path for case-taking
// sign-off. caseTaking.ts above is the in-memory state machine and persists
// nothing; anything that actually signs a stored session goes through here,
// because the 0066 database trigger cannot gate a service-role caller.
export {
  CASE_TAKING_SIGNOFF_GUARD_VERSION, SIGNABLE_CASE_TAKING_STATES,
  SIGNING_CASE_ROLE, CASE_TAKING_SIGNOFF_REFUSALS,
  CASE_TAKING_SIGNOFF_REFUSAL_MESSAGES,
  authoriseCaseTakingSignOff, assertCaseTakingSignOffAuthorised,
  CaseTakingSignOffRefused, signOffCaseTakingSession,
  caseTeamRoleResolver, leadEligibilityResolver,
} from './caseTakingSignOff'
export type {
  CaseTakingSignOffRefusalCode, CaseTakingSignOffRefusal,
  CaseTakingSignOffRequest, CaseTakingSignOffDeps, CaseTakingSignOffAttribution,
  CaseTakingSignOffAuthorisation, CaseTakingSignOffOutcome,
  CaseTakingSessionUnderSignature, LeadEligibilityVerdict,
  ActiveCaseRoleResolver, LeadEligibilityResolver,
  SignOffClient, SignOffWriteClient,
} from './caseTakingSignOff'

// ─── Admin Cockpit (WP3) ─────────────────────────────────────────────────────
// Read layer for People, Person detail, the Case team panel and the master
// testing switch. It shapes what the database decides and decides nothing
// itself — every eligibility verdict comes from 0064/0071/0072.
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
} from './adminCockpit'
export type {
  TestingModeState, TestingModeStatus, CockpitRole, TeamSlot,
  EligibilityVerdict, EffectiveVerdict, OverrideScope, AuthorityState,
  PersonRow, PeopleFilter, CaseTeamMember, CaseTeamView,
  EligibilityEvidence, RoleEligibility, PractitionerRecord,
  PersonCaseRole, PersonDetail, CaseSummary, AuditRow, TestCastMember,
} from './adminCockpit'

// ─── Synthetic case provenance ───────────────────────────────────────────────
//
// A test designation records an INTENTION; it is not evidence that a case's
// contents are fictional. These were written as a deny-list and then left
// unexported and unimported — dead code, which is worse than no guard because
// it reads like one. They are exported here and wired into the one call site
// in apps/admin/app/actions/cockpit.ts. The real control is migration 0085,
// in the database, where every caller passes; this is the pre-flight that
// explains the refusal before the round trip.
export {
  CASES_DENIED_TO_THE_TEST_CAST, DENIED_CASE_REFUSAL, mayReceiveTestCast,
  SYNTHETIC_CLIENT, SYNTHETIC_LEAD, SYNTHETIC_CASE_PICTURE,
  SYNTHETIC_CASE_PROVENANCE,
} from './syntheticCase'

// ─── Consultation Cockpit domain modules ─────────────────────────────────────
//
// Brought across from ux/calm-client-and-cockpit for Sprint 1. These are the
// pilot mapping pack, the digging-edge graph, capture, safety links, guidance,
// section status, student mode, the worklog and the synopsis contribution —
// the vocabulary the Case Taking Workspace is built from.
//
// NOTHING HERE PERSISTS OR DECIDES CLINICAL AUTHORITY. The authoritative
// case-taking state machine and the single sign-off write path remain the
// versions above, which WP1–WP3 hardened; these modules are deliberately not
// allowed to supersede them.
//
// `export *` rather than a transcribed name list: a hand-copied list is how a
// re-export silently loses a symbol, and the compiler reports a genuine
// collision here immediately.
export * from './pilot'
export * from './mappingPack'
export * from './annex1'
export * from './conceptReference'
export * from './diggingEdges'
export * from './capture'
export * from './safetyLinks'
export * from './guidance'
export * from './sectionStatus'
export * from './studentMode'
export * from './worklog'
export * from './synopsisContribution'
export * from './reviewOutcomes'

// Annex 1 in full (37 approved red-flag rules) and Annex 2 (NI case-taking
// guidance). Faithfully extracted approved clinical content — see each file's
// header for provenance and for what is deliberately NOT wired yet.
export * from './annex1Catalogue'
export * from './annex2Guidance'

// Annex 1 against the intake's real scope: which approved rules the intake
// could ask at all. Proposed section mappings are NOT validated content.
export * from './annex1Coverage'
