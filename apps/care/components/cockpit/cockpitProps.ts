// ─── cockpitProps.ts ────────────────────────────────────────────────────────
// WHAT THE COCKPIT IS TOLD, AND BY WHOM.
//
// The Cockpit used to invent its own world: three fictional practitioners in
// a const, a fictional client line, and a client-side button to choose which
// of the three you were. That was honest while nothing persisted — the screen
// said so — and it is exactly what must not survive persistence.
//
// So the fiction moved out and became something a CALLER supplies. There are
// two callers and they are not alike:
//
//   /cases/[caseId]/intake      the operational workspace. A server component
//                               that gates, reads the real record, and passes
//                               `persistence`. It passes NO `preview`, so the
//                               role selector does not exist on that screen —
//                               not disabled, not hidden: absent.
//
//   /review/cockpit             the synthetic preview, which supplies
//                               `preview` and no `persistence`. Guarded by
//                               isDevOnlyEnvironment() AND its own flag, so
//                               it cannot render in Production even if the
//                               flag were set there by mistake.
//
// The type system carries the rule: `preview` is the only way to get a role
// selector, and a caller that passes `persistence` is passing real writes.

import type {
  CaseTakingActor, CaseRole, CaseTakingRecord, CaptureState,
} from '@natural-intelligence/db/cockpit'

/** One thing the practitioner changed, and whether it reached the database. */
export type SaveOutcome = { ok: true } | { ok: false; message: string }

/**
 * The real write surface — the server actions, already bound to a case.
 *
 * Deliberately NOT the store or a Supabase client. A client component holding
 * either would be a second write path with the browser deciding what goes in
 * it; these are server actions that re-derive the actor, re-run the authority
 * gate, and look the session up from the case.
 *
 * Note what is NOT here: no role, no actor, no session id. The Cockpit cannot
 * supply them because there is nowhere to put them.
 */
export interface CockpitPersistence {
  saveAnswer(questionId: string, value: unknown, sectionId?: string): Promise<SaveOutcome>
  saveObservation(text: string): Promise<SaveOutcome>
  saveSafetyAnswer(
    item: number, questionAsked: string, answer: 'YES' | 'NO' | 'NOT_SURE',
  ): Promise<SaveOutcome>
  /** Hand on or take up. 'signed_off' is not a destination here. */
  move(
    from: 'in_progress' | 'submitted_to_lead' | 'lead_review',
    to: 'submitted_to_lead' | 'lead_review' | 'ready_for_sign_off',
  ): Promise<SaveOutcome>
  /** Delegates to the one canonical signing path. Writes nothing itself. */
  sign(): Promise<SaveOutcome>
}

/** Who and what this consultation is about. All of it from the database. */
export interface CockpitSubject {
  caseId: string
  /**
   * The signed-in practitioner and the case role they ACTUALLY hold, read
   * from case_team_roles. Never chosen in the interface.
   */
  takingActor: CaseTakingActor
  /** Pseudonymous reference and age band. Never a name — see the workspace layout. */
  clientLine: string
  leadName: string | null
  workReference: string | null
}

/** What was already in the database when the page loaded. */
export interface CockpitInitialState {
  /** Null when no consultation is open; the Cockpit then offers to start one. */
  record: CaseTakingRecord | null
  capture: CaptureState
  /** Safety rules already asked, by Annex 1 item number. */
  safetyAsked: Record<number, 'YES' | 'NO' | 'NOT_SURE'>
  observations: Array<{ id: string; text: string; at: string }>
}

/**
 * THE SYNTHETIC PREVIEW. Development only.
 *
 * Its presence is what turns on the role selector, which is why the
 * operational page cannot have one: it passes no preview at all.
 */
export interface CockpitPreview {
  actors: Record<CaseRole, CaseTakingActor>
  clientLine: string
  leadName: string
  workReference: string
}

export interface ConsultationCockpitProps {
  subject: CockpitSubject
  initial: CockpitInitialState
  /** Null in the preview: there is nothing to write to, and it says so. */
  persistence: CockpitPersistence | null
  /** Omitted in the operational workspace. */
  preview?: CockpitPreview
}
