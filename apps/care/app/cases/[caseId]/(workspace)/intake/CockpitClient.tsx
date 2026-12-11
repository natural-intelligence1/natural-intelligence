'use client'
// ─── The only place the server actions become the Cockpit's write surface ──
//
// A client component cannot be handed a Supabase client or the store — either
// would be a second write path with the browser deciding what goes into it.
// It is handed SERVER ACTIONS, which re-derive the actor from the session,
// re-run the authority gate, and look the session up from the case.
//
// This file does one thing: bind the caseId and adapt the actions' result
// shape to the SaveOutcome the Cockpit understands. It makes no decision, and
// there is nowhere in it to put a role.

import { ConsultationCockpit } from '@/components/cockpit/ConsultationCockpit'
import type {
  CockpitPersistence, CockpitSubject, CockpitInitialState, SaveOutcome,
} from '@/components/cockpit/cockpitProps'
import {
  recordAnswer, recordObservation, recordSafetyAnswer,
  moveConsultation, signOffConsultation,
} from './actions'

export function CockpitClient({
  subject, initial,
}: {
  subject: CockpitSubject
  initial: CockpitInitialState
}) {
  const { caseId } = subject

  // Every refusal reaches the practitioner in the words the database or the
  // action used. A generic "something went wrong" would hide which authority
  // was missing, which is the one thing they need in order to act.
  const asOutcome = (r: { ok: true } | { ok: false; message: string }): SaveOutcome =>
    r.ok ? { ok: true } : { ok: false, message: r.message }

  const persistence: CockpitPersistence = {
    saveAnswer: (questionId, value, sectionId) =>
      recordAnswer(caseId, questionId, value, sectionId).then(asOutcome),
    saveObservation: (text) =>
      recordObservation(caseId, text).then(asOutcome),
    saveSafetyAnswer: (item, questionAsked, answer) =>
      recordSafetyAnswer(caseId, item, questionAsked, answer).then(asOutcome),
    move: (from, to) =>
      moveConsultation(caseId, from, to).then(asOutcome),
    sign: () =>
      signOffConsultation(caseId).then(asOutcome),
  }

  // No `preview`. That is what makes the role selector absent here rather
  // than hidden: there is no prop passed that could create it.
  return (
    <ConsultationCockpit
      subject={subject}
      initial={initial}
      persistence={persistence}
    />
  )
}
