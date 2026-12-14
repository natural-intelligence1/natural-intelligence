// Barrel export for the practitioners helper module.

export type {
  PractitionerStatus,
  WorkType,
  WorkStatus,
  WorkDecision,
  AssignmentSource,
  AssignedWork,
  AssignWorkInput,
  CompleteWorkItemInput,
  ConnectionType,
  LinkRole,
  ControlLevel,
  CreationActor,
  EndReason,
  CreateClientPractitionerLinkInput,
  ClientTeamMember,
  InboxUrgency,
  InboxWorkItem,
  IntakeSummary,
  CaseEvent,
  BioHubSignal,
  PriorReview,
} from './types'

export { getPractitioner }               from './getPractitioner'
export { listAssignedWork }              from './listAssignedWork'
export { listAssignedCases }             from './listAssignedCases'
export { assignWork }                    from './assignWork'
export { assignCaseForReview }           from './assignCaseForReview'
export type { AssignCaseForReviewInput, AssignCaseForReviewResult } from './assignCaseForReview'
export { routeIntakeAssignment, isIntakeAssignmentEnabled } from './routeIntakeAssignment'
export type { RouteIntakeAssignmentResult } from './routeIntakeAssignment'
export { completeWorkItem }              from './completeWorkItem'
export { updatePractitionerStatus }      from './updatePractitionerStatus'
export { createClientPractitionerLink }  from './createClientPractitionerLink'
export { endClientPractitionerLink }     from './endClientPractitionerLink'
export { listClientLinksForPractitioner } from './listClientLinksForPractitioner'
export { getClientTeam }                 from './getClientTeam'
export { listWorkForInbox }              from './listWorkForInbox'
export { startWorkItem }                 from './startWorkItem'
export { getIntakeSummary }              from './getIntakeSummary'
export { getCaseEvents }                 from './getCaseEvents'
export { getBioHubSignals }              from './getBioHubSignals'
export { getPriorReviews }               from './getPriorReviews'

// ── Sprint 3 safety floor ─────────────────────────────────────────────────────
export { buildReviewPack, scrubIdentifiers, makePseudonym } from './reviewPack'
export type { ReviewPack } from './reviewPack'
export {
  PRACTITIONER_CATEGORIES, AGREEMENT_VERSION, AGREEMENT_TEXTS,
  isDraftSeedingAllowed, assertDraftSeedingAllowed, DRAFT_SEED_BLOCKED_MESSAGE,
  isPractitionerCategory, getCurrentAgreement, hasAcceptedCurrentAgreement,
  acceptCurrentAgreementViaRpc, isAgreementGateEnabled,
} from './agreements'
export type { PractitionerCategory, AgreementRow } from './agreements'
export {
  isReviewPacksEnabled, getReviewPackForCase, generateAndStoreReviewPack,
  assertSynopsisSharingPermitted,
  PACK_MODE_ACTIVE_STATUSES, isPackModeAccessibleStatus,
} from './reviewPackAccess'
export type { ReviewPackRow, GenerateReviewPackResult } from './reviewPackAccess'

// ── The Professional Intelligence Pack (14 December) ──────────────────────
// Deterministic, source-linked, de-identified. Assembled from the CANONICAL
// record rather than the legacy intake summary, and it names what the
// de-identification rule withheld instead of dropping it silently.
export {
  buildProfessionalPack, discloseValue, isClinicalRole,
  PACK_CONTRACT_VERSION, PROVENANCE_TIERS, DISCLOSURES, ABSENCE_REASONS,
  PROFESSIONAL_PACK_NOTE,
} from './professionalPack'
export type {
  ProfessionalPack, PackItem, PackSection, PackStaleness, PackAudience,
  AbsenceNote, ConflictNote, WithheldEntry, Provenance, Disclosure, AbsenceReason,
  PackAnswerInput, PackSafetyInput, PackCaseTakingInput, PackSignalInput,
  PackContributionInput, BuildProfessionalPackArgs,
} from './professionalPack'

export {
  generateProfessionalPack, assemblePackInputs, packScopeAvailable,
  AUDIENCE_SCOPES, GENERATE_PACK_NOTE,
} from './generateProfessionalPack'
export type {
  AudienceScope, GenerateResult, GenerateProfessionalPackResult, AssembledInputs,
} from './generateProfessionalPack'

// Retrieval with the outcome named — an empty record and a refusal are not
// the same thing and must not reach a practitioner looking alike.
export { fetchReviewPack, PACK_OUTCOMES, FETCH_PACK_NOTE } from './fetchPack'
export type { FetchPackResult, PackOutcome, PackRow } from './fetchPack'
