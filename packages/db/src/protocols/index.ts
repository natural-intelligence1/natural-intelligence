// Barrel export for the Protocol version/signing helpers.

export {
  DRAFTING_SOURCES, ITEM_TYPES, ITEM_VALIDATION_MESSAGES,
  validateItemInput, isEditable, isDailyPathEligible, selectDailyPathSource,
  assertUsableAsClientProtocol, assertEditable, copyItemsForward,
  seedDraftFromTemplate, updateDraftItem, reviseProtocol, getSignedProtocolItems,
  ProtocolNotSignedError, ProtocolSignedError,
} from './versionItems'

export type {
  DraftingSource, ProtocolItemType,
  ProtocolVersionItemInput, ProtocolVersionItem, ProtocolVersionRef,
} from './versionItems'

// The rules the practitioner workspace renders.
export {
  SIGNING_CONFIRMATION, DRAFT_BANNER, SIGN_BLOCKED_MESSAGES,
  deriveWorkspace,
  reorderItems, applyItemEdit, removeItem, restoreItem, addItem, beginRevision,
} from './workspace'

export type {
  WorkspacePhase, WorkspaceView, SignBlockedReason, Viewer, ProvenanceSummary,
} from './workspace'

// The database side for a practitioner-led case. Separate from versionItems
// because that module is pure rules plus template seeding, and this one is
// the part that knows about member_protocols rows on a case.
export {
  loadCaseProtocols, draftCaseProtocol, signCaseProtocol,
  loadPractitionerClasses, toSigningMemberships, selectOpeningVersion,
  addCaseProtocolItem, updateCaseProtocolItem,
} from './caseProtocols'

export type {
  CaseProtocolsView, DraftCaseProtocolInput, SignCaseProtocolInput, TeamRowForSigning,
} from './caseProtocols'
