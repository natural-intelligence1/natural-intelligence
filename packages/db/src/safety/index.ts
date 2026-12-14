// ─── packages/db/src/safety/index.ts ────────────────────────────────────────
// The Universal Clinical Safety Layer.
//
// Clinical safety that does not depend on which body system a client picked.
// Approved rule content and notice wording; NI's own placement, marked as
// such. See universalSafety.ts for what it closes and what is not yet wired.

export * from './notices'
export * from './universalSafety'

export * from './annex1Status'
export * from './clientSafetyRecord'
