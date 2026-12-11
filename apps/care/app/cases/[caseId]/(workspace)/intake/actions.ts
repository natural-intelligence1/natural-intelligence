'use server'
// ─── Case-taking server actions — the bridge 0066 never had ─────────────────
//
// Migration 0066 has been applied to Production since 7 November. Until today
// no application code wrote through it: persistence was live and dormant. The
// store module (packages/db/src/careRecord/caseTakingStore.ts) is proven
// against real PostgreSQL; this file is the only thing that calls it from a
// screen, so it is where a mistake would become a security hole rather than a
// failing test.
//
// ── THREE THINGS THIS FILE REFUSES TO ACCEPT FROM THE CLIENT ───────────────
//
// 1. WHO IS WRITING. Never a parameter. Taken from getUser(), which validates
//    against the Supabase Auth server rather than decoding a JWT locally, so a
//    revoked session is caught here and not merely an expired one.
//
// 2. WHAT ROLE THEY HOLD. Not a parameter either — and deliberately not
//    derived here, because nothing in this file needs to know. The database
//    decides: 0072 rewrote the 0066 policies so every write requires
//    has_clinical_case_role(case_id), and 0066's own trigger requires the
//    active Lead to start a consultation. Passing a role would create a value
//    worth forging; not having one means there is nothing to forge.
//
//    This matters more than it looks. ConsultationCockpit.tsx holds a
//    client-side `setCaseRole` — a pilot affordance, harmless while nothing
//    persisted, and the exact thing that must never reach a write path. It
//    cannot: there is no parameter for it to arrive through.
//
// 3. WHICH SESSION. The caller names a CASE; the open session is looked up
//    from it. A sessionId parameter would let a practitioner authorised on
//    case A write into a session belonging to case B, and the row-level
//    policies on case_taking_answers are scoped by session_id — so the lookup
//    is what keeps the authority decision and the write about the same case.
//
// ── THE GATE RUNS HERE TOO, NOT ONLY IN THE LAYOUT ─────────────────────────
//
// (workspace)/layout.tsx runs can_access_case_care_profile before any case
// content renders. That protects the PAGE. A server action is a separate
// entry point: it is reachable by anyone who can POST to the route, whether
// or not they ever loaded the page, so inheriting the layout's decision would
// inherit nothing at all. Every action below re-runs the gate first.
//
// It is run as the practitioner, never with the admin client.

import {
  createServerSupabaseClient, createAdminClient,
} from '@natural-intelligence/db'
import {
  loadCaseWorkspaceHeader,
  openSessionForCase, startCaseTaking, loadEntries,
  saveAnswer, saveObservation, saveSafetyAnswer, applyTransition,
  type CaseTakingSessionRow, type CaseTakingEntryRow,
  type ConsultationKind, type StoreRefusalCode,
} from '@natural-intelligence/db/careRecord'
import { signOffCaseTakingSession } from '@natural-intelligence/db/cockpit'

export type ActionRefusal =
  | 'auth'            // no valid session
  | 'not_on_case'     // the gate refused
  | 'no_open_session' // nothing to write into
  | StoreRefusalCode

export type ActionResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: ActionRefusal; message: string }

const REFUSAL_TEXT: Record<ActionRefusal, string> = {
  auth: 'Your session has expired. Please sign in again.',
  // Deliberately the same shape of answer the layout gives: a practitioner who
  // is not on the team learns nothing about whether the case exists.
  not_on_case: 'This case is not available to you.',
  no_open_session: 'No consultation is open on this case. Start one first.',
  refused_by_db: 'The database refused this write. You may not hold a clinical '
    + 'role on this case, or the consultation may no longer be open.',
  already_open: 'A consultation is already open on this case. Resume it rather '
    + 'than starting a second.',
  already_signed: 'This consultation has been signed and cannot be changed. '
    + 'Create an amendment version instead.',
  not_found: 'That consultation record could not be found.',
  invalid_entry_shape: 'That entry is incomplete and was not saved.',
}

const refuse = <T,>(code: ActionRefusal): ActionResult<T> =>
  ({ ok: false, code, message: REFUSAL_TEXT[code] })

/**
 * Establishes WHO is writing and WHETHER they may touch this case, in that
 * order, before any caller gets to do anything.
 *
 * Returns the practitioner's own id. Nothing else is needed: the role is the
 * database's business, and this function deliberately does not look it up.
 */
async function gate(caseId: string): Promise<
  | { ok: true; practitionerId: string }
  | { ok: false; code: 'auth' | 'not_on_case' }
> {
  const supabase = createServerSupabaseClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return { ok: false, code: 'auth' }

  // can_access_case_care_profile: care link, team role, effective eligibility,
  // consent, and a student's supervisor. Run as the practitioner.
  const seen = await loadCaseWorkspaceHeader(
    supabase, createAdminClient(), caseId,
  )
  if (seen.state === 'refused') return { ok: false, code: 'not_on_case' }

  return { ok: true, practitionerId: user.id }
}

/** The open consultation on this case, plus everything recorded in it. */
export async function readConsultation(caseId: string): Promise<ActionResult<{
  session: CaseTakingSessionRow | null
  entries: CaseTakingEntryRow[]
}>> {
  const who = await gate(caseId)
  if (!who.ok) return refuse(who.code)

  const supabase = createServerSupabaseClient()
  const open = await openSessionForCase(supabase, caseId)
  if (!open.ok) return refuse(open.code)
  if (!open.value) return { ok: true, value: { session: null, entries: [] } }

  const entries = await loadEntries(supabase, open.value.id)
  if (!entries.ok) return refuse(entries.code)
  return { ok: true, value: { session: open.value, entries: entries.value } }
}

export async function startConsultation(
  caseId: string, kind: ConsultationKind, consultationSeq: number,
): Promise<ActionResult<CaseTakingSessionRow>> {
  const who = await gate(caseId)
  if (!who.ok) return refuse(who.code)

  // No check-then-insert. Reading "none open" and then inserting lets two
  // practitioners both read none and both insert; the unique index decides,
  // and already_open is how that refusal reads.
  const started = await startCaseTaking(createServerSupabaseClient(), {
    caseId, consultationSeq, consultationKind: kind,
    startedBy: who.practitionerId,   // from getUser(), not from the caller
  })
  return started.ok
    ? { ok: true, value: started.value }
    : refuse(started.code)
}

/** Resolves the case's open session, so no caller ever names one. */
async function intoOpenSession(caseId: string): Promise<
  | { ok: true; sessionId: string; practitionerId: string }
  | { ok: false; code: ActionRefusal }
> {
  const who = await gate(caseId)
  if (!who.ok) return { ok: false, code: who.code }

  const open = await openSessionForCase(createServerSupabaseClient(), caseId)
  if (!open.ok) return { ok: false, code: open.code }
  if (!open.value) return { ok: false, code: 'no_open_session' }
  return { ok: true, sessionId: open.value.id, practitionerId: who.practitionerId }
}

export async function recordAnswer(
  caseId: string, questionId: string, value: unknown, sectionId?: string,
): Promise<ActionResult<CaseTakingEntryRow>> {
  const at = await intoOpenSession(caseId)
  if (!at.ok) return refuse(at.code)

  const saved = await saveAnswer(createServerSupabaseClient(), {
    sessionId: at.sessionId, questionId, value, sectionId,
    // What the client said, attributed to the client, by a practitioner who is
    // recording it. The distinction the mission requires between reported and
    // observed information lives in this column.
    provenance: 'client_reported',
    updatedBy: at.practitionerId,
  })
  return saved.ok ? { ok: true, value: saved.value } : refuse(saved.code)
}

export async function recordObservation(
  caseId: string, text: string,
): Promise<ActionResult<CaseTakingEntryRow>> {
  const at = await intoOpenSession(caseId)
  if (!at.ok) return refuse(at.code)

  const saved = await saveObservation(createServerSupabaseClient(), {
    sessionId: at.sessionId, value: text, updatedBy: at.practitionerId,
  })
  return saved.ok ? { ok: true, value: saved.value } : refuse(saved.code)
}

export async function recordSafetyAnswer(
  caseId: string, item: number, questionAsked: string,
  answer: 'YES' | 'NO' | 'NOT_SURE',
): Promise<ActionResult<CaseTakingEntryRow>> {
  const at = await intoOpenSession(caseId)
  if (!at.ok) return refuse(at.code)

  const saved = await saveSafetyAnswer(createServerSupabaseClient(), {
    sessionId: at.sessionId, item, questionAsked, answer,
    // The moment the question was PUT, which the schema requires and which is
    // what makes an absent row mean "not asked" rather than "nothing found".
    askedAt: new Date().toISOString(),
    updatedBy: at.practitionerId,
  })
  return saved.ok ? { ok: true, value: saved.value } : refuse(saved.code)
}

/**
 * Hand the record on, or take it up for review.
 *
 * 'signed_off' is absent from the parameter type, so signing cannot be
 * requested here at all. That is not a convenience: signing belongs to
 * signOffCaseTakingSession() with its authority guard, one canonical path, and
 * caseTakingSignOffPath.structure.test.ts enforces it across the repository.
 */
export async function moveConsultation(
  caseId: string,
  from: 'in_progress' | 'submitted_to_lead' | 'lead_review',
  to: 'submitted_to_lead' | 'lead_review' | 'ready_for_sign_off',
): Promise<ActionResult<CaseTakingSessionRow>> {
  const at = await intoOpenSession(caseId)
  if (!at.ok) return refuse(at.code)

  const moved = await applyTransition(createServerSupabaseClient(), {
    sessionId: at.sessionId, from, to,
    actorId: at.practitionerId, at: new Date().toISOString(),
  })
  return moved.ok ? { ok: true, value: moved.value } : refuse(moved.code)
}

/**
 * Sign the consultation — by DELEGATING to the one canonical path.
 *
 * This action writes nothing. `signOffCaseTakingSession()` owns the write,
 * runs `authoriseCaseTakingSignOff` before it in the same function, resolves
 * the actor's case role and the Lead's eligibility from the DATABASE rather
 * than from anything passed in here, and performs the update conditionally on
 * `signed_off_at IS NULL` and on the revision the decision was made against.
 *
 * So there are still two gates and one writer: this file establishes who is
 * asking and that they may open the case at all, and the canonical path
 * decides whether that person may sign THIS record and then does it.
 *
 * `signedOffAt: null` is not an assumption. openSessionForCase filters on
 * `state <> 'signed_off'`, and `case_taking_signoff_state` makes that
 * equivalent to `signed_off_at IS NULL`. The canonical write re-checks it
 * anyway, so a wrong value here would be refused rather than believed.
 */
export async function signOffConsultation(caseId: string): Promise<
  ActionResult<{ sessionId: string; at: string }>
> {
  const who = await gate(caseId)
  if (!who.ok) return refuse(who.code)

  const supabase = createServerSupabaseClient()
  const open = await openSessionForCase(supabase, caseId)
  if (!open.ok) return refuse(open.code)
  if (!open.value) return refuse('no_open_session')

  // THE CAST, AND WHY IT IS SOUND RATHER THAN CONVENIENT.
  //
  // SignOffClient is deliberately narrow — the canonical module says so: it
  // takes the smallest surface it needs instead of SupabaseClient<Database>,
  // so its own tests can stub it. It models the chain as ONE self-returning
  // type carrying update, select, eq, is, limit and then.
  //
  // The real client is not structurally assignable to that, because .from()
  // returns a builder that does not yet have .eq() — those appear only after
  // .update() or .select(). The USAGE is nonetheless exactly what supabase-js
  // supports: the canonical path calls
  //   .from(t).update({...}).eq(...).is(...).select(...)
  // and the role resolver calls .from(t).select(...).eq(...).is(...).limit(),
  // both valid. So the mismatch is in the type being flatter than the real
  // chain, not in the calls being wrong.
  //
  // Widening SignOffClient to match would be the better fix and it belongs in
  // the canonical signing module with its own verification, not in a call
  // site reaching for it. Recorded in the ledger rather than left silent.
  const outcome = await signOffCaseTakingSession(supabase as unknown as Parameters<typeof signOffCaseTakingSession>[0], {
    actor: { practitionerId: who.practitionerId, role: 'practitioner' },
    // Equal to the actor by construction. The guard refuses them differing,
    // so this cannot be used to sign in someone else's name.
    signedOffBy: who.practitionerId,
    session: {
      id: open.value.id,
      caseId: open.value.caseId,
      state: open.value.state,
      signedOffAt: null,
      revision: open.value.revision,
    },
    at: new Date().toISOString(),
  })

  if (!outcome.signed) {
    // The guard's own words reach the practitioner. A refusal that said
    // "something went wrong" would hide which authority was missing.
    return {
      ok: false,
      code: outcome.refusal.code === 'already_signed' ? 'already_signed' : 'refused_by_db',
      message: outcome.refusal.blockers?.length
        ? `${outcome.refusal.message} (${outcome.refusal.blockers.join(', ')})`
        : outcome.refusal.message,
    }
  }

  return {
    ok: true,
    value: { sessionId: outcome.attribution.sessionId, at: outcome.attribution.at },
  }
}
