// ─── projectCockpitState.ts ─────────────────────────────────────────────────
// FROM STORED ROWS BACK TO WHAT THE PRACTITIONER WAS LOOKING AT.
//
// The Cockpit used to start empty every time. Now the page re-reads the open
// consultation before rendering, and this turns those rows back into the
// domain state the interface runs on — which is what makes a refresh, a sign
// out, or a new session on another machine resume rather than restart.
//
// ── IT REPLAYS THROUGH THE DOMAIN, IT DOES NOT REBUILD BY HAND ─────────────
//
// Each stored answer goes back through recordAnswer(), the same function the
// live interface calls. Hand-constructing CapturedAnswer objects here would
// be a second implementation of the capture rules, free to drift from the
// first — and the drift would show up as a resumed consultation that behaves
// differently from the one that was left.
//
// ── THE SILENT DROP THIS HAD TO CATCH ──────────────────────────────────────
//
// recordAnswer() returns the state UNCHANGED when it does not recognise the
// question id (`if (!q) return state`). That is right for the live path —
// nothing should invent a question — but on a replay it means a stored answer
// for a question outside the current pilot registry would vanish, and the
// practitioner would be shown a consultation with fewer answers in it than
// the database holds, with nothing saying so.
//
// Three streams are approved today and the registry will grow and change. So
// the projection COUNTS what it could not place and returns it, and the page
// states it. An answer NI cannot currently display is still an answer a
// client gave, and a screen that quietly omits it is lying by subtraction.

import {
  newCaptureState, recordAnswer, pilotQuestionById,
  newCaseTakingRecord,
  type CaptureState, type CaptureActor, type CaseTakingRecord,
  type CaseTakingState, type AnnexAnswer,
} from '../cockpit'
import type { V2Provenance } from '../intakeV2'
import type { CaseTakingSessionRow, CaseTakingEntryRow } from './caseTakingStore'

export interface CockpitProjection {
  /** Null when no consultation is open: the Cockpit then offers to start one. */
  record: CaseTakingRecord | null
  capture: CaptureState
  /** Safety rules already put, by Annex 1 item number. */
  safetyAsked: Record<number, AnnexAnswer>
  observations: Array<{ id: string; text: string; at: string }>
  /**
   * Stored answers this build cannot display, because their question id is
   * not in the current pilot registry. NOT an error and NOT hidden — see the
   * header. The page says so, and they remain in the database untouched.
   */
  unplaceableAnswers: Array<{ questionId: string; at: string }>
}

/** An empty projection, for a case with no open consultation. */
export const emptyProjection = (caseId: string): CockpitProjection => ({
  record: null,
  capture: newCaptureState(caseId),
  safetyAsked: {},
  observations: [],
  unplaceableAnswers: [],
})

export function projectCockpitState(input: {
  caseId: string
  session: CaseTakingSessionRow | null
  entries: readonly CaseTakingEntryRow[]
  /**
   * Whose name the replayed answers carry. The ENTRY's own updated_by is the
   * truth about who recorded each one; this is the viewer, used only where
   * the domain requires an actor to rebuild its structure.
   */
  actor: CaptureActor
}): CockpitProjection {
  const { caseId, session, entries, actor } = input
  if (!session) return emptyProjection(caseId)

  let capture = newCaptureState(caseId)
  const safetyAsked: Record<number, AnnexAnswer> = {}
  const observations: Array<{ id: string; text: string; at: string }> = []
  const unplaceableAnswers: Array<{ questionId: string; at: string }> = []

  // Oldest first, so an answer that was corrected ends on its latest value
  // and the history reads in the order it happened.
  const ordered = [...entries].sort((a, b) =>
    (a.updatedAt ?? '').localeCompare(b.updatedAt ?? ''))

  for (const e of ordered) {
    if (e.entryKind === 'observation') {
      observations.push({
        id: e.id,
        text: typeof e.value === 'string' ? e.value : JSON.stringify(e.value),
        at: e.updatedAt ?? '',
      })
      continue
    }

    if (e.entryKind === 'safety') {
      const item = Number(e.annexRuleId)
      const v = e.value as { answer?: string } | string | null
      const answer = typeof v === 'object' && v !== null ? v.answer : v
      if (Number.isFinite(item) && (answer === 'YES' || answer === 'NO' || answer === 'NOT_SURE')) {
        safetyAsked[item] = answer
      }
      continue
    }

    // An answer. Placeable only if this build knows the question.
    if (!e.questionId || !pilotQuestionById(e.questionId)) {
      if (e.questionId) {
        unplaceableAnswers.push({ questionId: e.questionId, at: e.updatedAt ?? '' })
      }
      continue
    }

    capture = recordAnswer(capture, {
      questionId: e.questionId,
      value: e.value,
      provenance: (e.provenance ?? 'client_reported') as V2Provenance,
      at: e.updatedAt ?? '',
      // The person who actually recorded it, not the person looking at it.
      actor: e.updatedBy
        ? { ...actor, id: e.updatedBy }
        : actor,
    })
  }

  return {
    record: {
      ...newCaseTakingRecord(caseId),
      state: (session.state ?? 'in_progress') as CaseTakingState,
      revision: session.revision ?? 1,
      submittedBy: session.submittedBy ?? null,
      submittedAt: session.submittedAt ?? null,
      // No signedOffBy / signedOffAt. An OPEN session has neither by
      // definition — openSessionForCase excludes signed ones — and this
      // module does not read the signature columns, for the same reason
      // caseTakingStore.ts does not.
      signedOffBy: null,
      signedOffAt: null,
    },
    capture,
    safetyAsked,
    observations,
    unplaceableAnswers,
  }
}

export const PROJECTION_NOTE = {
  replaysThroughDomain: true,
  rebuildsByHand: false,
  reportsUnplaceableAnswers: true,
  readsSignatureColumns: false,
} as const
