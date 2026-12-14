// ─── packages/db/src/careRecord/caseTakingStore.ts ──────────────────────────
// WRITING CASE TAKING DOWN.
//
// Migration 0066 has been applied to Production since 7 November 2026 and
// nothing has ever written through it — persistence live and dormant. This is
// the module that uses it, so step 10 of the care spine ("preserve the
// resulting record") stops being a claim about a table that exists.
//
// ── WRITTEN AS THE PRACTITIONER, NOT AS THE SERVICE ROLE ────────────────────
//
// Every function here takes the AUTHENTICATED client. That is the whole design
// and not an implementation detail: 0066's policies are
//
//     read    can_access_case_care_profile(case_id)
//     write   can_access_case_care_profile(case_id) AND has_clinical_case_role(case_id)
//
// so a practitioner on the case team with a clinical role can write directly.
// Routing these writes through the service role would work, bypass both
// clauses, and leave `updated_by` as whatever the caller claimed — the false
// attribution the mission's §G forbids. There is no admin client in this file,
// and a test asserts it stays that way.
//
// ── IT DOES NOT SIGN, AND DOES NOT MENTION A SIGNATURE COLUMN ──────────────
//
// An earlier version of this module had a writeSignature(). It was intended to
// be called only after authoriseCaseTakingSignOff had decided, but nothing
// structurally required that, and caseTakingSignOffPath.structure.test.ts
// failed it on sight — correctly. The architect's rule is "there must be one
// canonical signing path, no bypass helper", and a helper that writes
// signed_off_at is a bypass helper however carefully its caller behaves.
//
// signOffCaseTakingSession() in cockpit/caseTakingSignOff.ts is that path, and
// a structural test proves the guard runs before its write in the same
// function. Signing stays there.
//
// So this module contains the signature columns NOWHERE — not in a write, not
// in a read, not in a filter. Where it needs to know whether a session is
// signed it asks `state`, which the schema guarantees is the same question:
//
//     case_taking_signoff_state
//       CHECK ((state = 'signed_off') = (signed_off_at IS NOT NULL))
//
// That is not a workaround. It means the blunt, deliberately uncleverable
// check in the structural guard — does this file mention signed_off_at at all
// — passes here on the facts, with no exemption claimed and nothing to trust.
//
// ── THE DATABASE OWNS THE CONCURRENCY, AND THAT IS DELIBERATE ───────────────
//
// Three unique indexes do work this module must not duplicate:
//
//   case_taking_one_open_version_idx   (case_id, consultation_seq)
//                                      WHERE signed_off_at IS NULL
//       Only one OPEN version of a consultation can exist. Two practitioners
//       starting the same consultation at once: one insert wins, the other
//       gets 23505. So startCaseTaking does not check-then-insert — that race
//       is exactly what WP3's A–H matrix was built to catch — it inserts and
//       reads the loser's refusal as "already open".
//
//   case_taking_one_current_answer_idx (session_id, question_id)
//                                      WHERE entry_kind IN ('answer','safety')
//       One current answer per question, so saving is an upsert, never an
//       insert that accumulates duplicates.
//
//   case_taking_version_idx            (case_id, consultation_seq, version)
//
// ── WHAT THE SCHEMA ALREADY REFUSES ─────────────────────────────────────────
//
// 0066's CHECK constraints encode clinical rules, and this module's job is to
// present them rather than re-litigate them:
//
//   · a 'safety' row REQUIRES asked_at. An unanswered rule therefore has no
//     row at all — which is why practitionerSafetyView derives the absent ones
//     instead of listing what it finds. The database cannot store "unanswered",
//     so silence must never be read from absence.
//   · an 'observation' has NO question_id; an 'answer' or 'safety' must have one.
//   · annex_rule_id is permitted only on a 'safety' row.
//   · signing requires override_active_at_signing, override_used_at_signing,
//     is_test_output and effective_role together — all four or none.
//   · an override used at signing FORCES is_test_output. A test signature can
//     never be laundered into a genuine one.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { CaseTakingState, CaseRole } from '../cockpit/caseTaking'
import type { V2Provenance } from '../intakeV2/provenance'
import type { SafetyAnswer, SafetyAnswerRecord } from '../safety/universalSafety'

/** Postgres unique-violation. The signal that someone else got there first. */
const UNIQUE_VIOLATION = '23505'

export const CONSULTATION_KINDS = ['initial', 'follow_up', 'review'] as const
export type ConsultationKind = (typeof CONSULTATION_KINDS)[number]

export const CASE_TAKING_ENTRY_KINDS = ['answer', 'observation', 'safety'] as const
export type CaseTakingEntryKind = (typeof CASE_TAKING_ENTRY_KINDS)[number]

export interface CaseTakingSessionRow {
  id: string
  caseId: string
  consultationSeq: number
  consultationKind: ConsultationKind
  startedBy: string
  state: CaseTakingState
  currentPosition: string | null
  submittedBy: string | null
  submittedAt: string | null
  reviewStartedBy: string | null
  reviewStartedAt: string | null
  readyAt: string | null
  // No signedOffBy / signedOffAt. See the header: this module does not read
  // the signature columns either, so it cannot be the file that writes one.
  // `state === 'signed_off'` answers the same question, guaranteed by the
  // schema's own CHECK.
  version: number
  supersedes: string | null
  revision: number
  effectiveRole: CaseRole | null
  isTestOutput: boolean | null
}

export interface CaseTakingEntryRow {
  id: string
  sessionId: string
  entryKind: CaseTakingEntryKind
  entryId: string
  questionId: string | null
  sectionId: string | null
  annexRuleId: string | null
  value: unknown
  provenance: V2Provenance | null
  askedAt: string | null
  updatedBy: string
  /** When this entry last changed. The projection orders a replay by it. */
  updatedAt: string | null
  revision: number
}

export type StoreResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: StoreRefusalCode; message: string; cause?: string }

export const STORE_REFUSALS = [
  /** The database refused the write. Almost always RLS: not on the team, no
   *  clinical role, consent withdrawn, or eligibility lapsed. */
  'refused_by_db',
  /** An open version of this consultation already exists. Resume it. */
  'already_open',
  /** The session is signed; a signed version is immutable. */
  'already_signed',
  'not_found',
  /** Our own shape rules, caught before the round trip. */
  'invalid_entry_shape',
] as const
export type StoreRefusalCode = (typeof STORE_REFUSALS)[number]

const STORE_REFUSAL_MESSAGES: Record<StoreRefusalCode, string> = {
  refused_by_db:
    'the database refused this write — the practitioner may not be on the case '
    + 'team with a clinical role, or consent or eligibility may have been withdrawn',
  already_open:
    'an open version of this consultation already exists; resume it rather than '
    + 'starting a second',
  already_signed: 'this version is signed, and a signed version is immutable',
  not_found: 'no such case-taking session is readable by this practitioner',
  invalid_entry_shape:
    'an observation carries no question id, and an answer or safety entry must '
    + 'carry one',
}

const refuse = <T>(code: StoreRefusalCode, cause?: string): StoreResult<T> =>
  ({ ok: false, code, message: STORE_REFUSAL_MESSAGES[code], ...(cause ? { cause } : {}) })

const SESSION_COLUMNS =
  'id, case_id, consultation_seq, consultation_kind, started_by, state, '
  + 'current_position, submitted_by, submitted_at, review_started_by, '
  + 'review_started_at, ready_at, version, '
  + 'supersedes, revision, effective_role, is_test_output'

/* eslint-disable @typescript-eslint/no-explicit-any */
function toSession(r: any): CaseTakingSessionRow {
  return {
    id: r.id,
    caseId: r.case_id,
    consultationSeq: r.consultation_seq,
    consultationKind: r.consultation_kind,
    startedBy: r.started_by,
    state: r.state,
    currentPosition: r.current_position ?? null,
    submittedBy: r.submitted_by ?? null,
    submittedAt: r.submitted_at ?? null,
    reviewStartedBy: r.review_started_by ?? null,
    reviewStartedAt: r.review_started_at ?? null,
    readyAt: r.ready_at ?? null,
    version: r.version,
    supersedes: r.supersedes ?? null,
    revision: r.revision,
    effectiveRole: r.effective_role ?? null,
    isTestOutput: r.is_test_output ?? null,
  }
}

function toEntry(r: any): CaseTakingEntryRow {
  return {
    id: r.id,
    sessionId: r.session_id,
    entryKind: r.entry_kind,
    entryId: r.entry_id,
    questionId: r.question_id ?? null,
    sectionId: r.section_id ?? null,
    annexRuleId: r.annex_rule_id ?? null,
    value: r.value,
    provenance: r.provenance ?? null,
    askedAt: r.asked_at ?? null,
    updatedBy: r.updated_by,
    updatedAt: r.updated_at ?? null,
    revision: r.revision,
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Start a case-taking session, or report that one is already open.
 *
 * Inserts WITHOUT checking first. A check-then-insert would read "no open
 * session", let a second practitioner read the same, and have both insert —
 * the shape of WP3 scenario S1. The unique index decides, and the loser is
 * told to resume rather than being handed an error it cannot interpret.
 */
export async function startCaseTaking(
  supabase: SupabaseClient,
  input: {
    caseId: string
    consultationSeq: number
    consultationKind: ConsultationKind
    startedBy: string
    currentPosition?: string | null
  },
): Promise<StoreResult<CaseTakingSessionRow>> {
  const { data, error } = await supabase
    .from('case_taking_sessions')
    .insert({
      case_id: input.caseId,
      consultation_seq: input.consultationSeq,
      consultation_kind: input.consultationKind,
      started_by: input.startedBy,
      state: 'in_progress',
      current_position: input.currentPosition ?? null,
    })
    .select(SESSION_COLUMNS)
    .single()

  if (error) {
    if (error.code === UNIQUE_VIOLATION) return refuse('already_open', error.message)
    return refuse('refused_by_db', error.message)
  }
  return { ok: true, value: toSession(data) }
}

/** The open version of a consultation, if this practitioner may read it. */
export async function openSessionForCase(
  supabase: SupabaseClient, caseId: string,
): Promise<StoreResult<CaseTakingSessionRow | null>> {
  const { data, error } = await supabase
    .from('case_taking_sessions')
    .select(SESSION_COLUMNS)
    .eq('case_id', caseId)
    .neq('state', 'signed_off')
    .order('consultation_seq', { ascending: false })
    .limit(1)

  if (error) return refuse('refused_by_db', error.message)
  return { ok: true, value: data?.length ? toSession(data[0]) : null }
}

export async function loadSession(
  supabase: SupabaseClient, sessionId: string,
): Promise<StoreResult<CaseTakingSessionRow>> {
  const { data, error } = await supabase
    .from('case_taking_sessions').select(SESSION_COLUMNS).eq('id', sessionId).limit(1)
  if (error) return refuse('refused_by_db', error.message)
  if (!data?.length) return refuse('not_found')
  return { ok: true, value: toSession(data[0]) }
}

/** Every entry of a session, in the order it was first recorded. */
export async function loadEntries(
  supabase: SupabaseClient, sessionId: string,
): Promise<StoreResult<CaseTakingEntryRow[]>> {
  const { data, error } = await supabase
    .from('case_taking_answers')
    .select('*')
    .eq('session_id', sessionId)
    .order('created_at', { ascending: true })
  if (error) return refuse('refused_by_db', error.message)
  return { ok: true, value: (data ?? []).map(toEntry) }
}

/**
 * Record or correct an answer to an approved question.
 *
 * Upsert on (session_id, question_id), because the unique index permits one
 * current answer per question. A correction replaces the value and bumps the
 * revision; it does not append a second row that a later reader would have to
 * disambiguate.
 */
export async function saveAnswer(
  supabase: SupabaseClient,
  input: {
    sessionId: string
    questionId: string
    sectionId?: string | null
    value: unknown
    provenance: V2Provenance
    updatedBy: string
    askedAt?: string | null
  },
): Promise<StoreResult<CaseTakingEntryRow>> {
  return upsertEntry(supabase, {
    sessionId: input.sessionId,
    entryKind: 'answer',
    questionId: input.questionId,
    sectionId: input.sectionId ?? null,
    annexRuleId: null,
    value: input.value,
    provenance: input.provenance,
    askedAt: input.askedAt ?? null,
    updatedBy: input.updatedBy,
  })
}

/**
 * Record a practitioner observation.
 *
 * No question id, by constraint: an observation answers no question that was
 * put, which is what distinguishes it from a reported fact. Observations
 * accumulate — several in one consultation are normal — so this inserts and
 * does not upsert.
 */
export async function saveObservation(
  supabase: SupabaseClient,
  input: {
    sessionId: string
    sectionId?: string | null
    value: unknown
    updatedBy: string
    askedAt?: string | null
  },
): Promise<StoreResult<CaseTakingEntryRow>> {
  const { data, error } = await supabase
    .from('case_taking_answers')
    .insert({
      session_id: input.sessionId,
      entry_kind: 'observation',
      question_id: null,
      section_id: input.sectionId ?? null,
      annex_rule_id: null,
      value: input.value as never,
      // 'observed' is practitioner provenance: only a clinician in the room
      // can record one, so it is not a caller's choice.
      provenance: 'observed',
      asked_at: input.askedAt ?? null,
      updated_by: input.updatedBy,
    })
    .select('*')
    .single()

  if (error) return refuse('refused_by_db', error.message)
  return { ok: true, value: toEntry(data) }
}

/**
 * Record an answer to an approved Annex 1 red-flag rule.
 *
 * `asked_at` is required by constraint and required here: a safety row without
 * it would be a finding with no moment attached. UNANSWERED is deliberately
 * NOT storable — there is no row for a question nobody put, and the absence
 * must be derived by practitionerSafetyView rather than inferred as a No.
 */
export async function saveSafetyAnswer(
  supabase: SupabaseClient,
  input: {
    sessionId: string
    item: number
    questionAsked: string
    answer: Exclude<SafetyAnswer, 'UNANSWERED'>
    askedAt: string
    updatedBy: string
    sectionId?: string | null
  },
): Promise<StoreResult<CaseTakingEntryRow>> {
  return upsertEntry(supabase, {
    sessionId: input.sessionId,
    entryKind: 'safety',
    // The rule's own identity is the question id, so one rule holds one
    // current answer under case_taking_one_current_answer_idx.
    questionId: `safety.universal.annex1.item${input.item}`,
    sectionId: input.sectionId ?? null,
    annexRuleId: String(input.item),
    value: { answer: input.answer, questionAsked: input.questionAsked },
    provenance: 'client_reported',
    askedAt: input.askedAt,
    updatedBy: input.updatedBy,
  })
}

async function upsertEntry(
  supabase: SupabaseClient,
  e: {
    sessionId: string
    entryKind: CaseTakingEntryKind
    questionId: string | null
    sectionId: string | null
    annexRuleId: string | null
    value: unknown
    provenance: V2Provenance | null
    askedAt: string | null
    updatedBy: string
  },
): Promise<StoreResult<CaseTakingEntryRow>> {
  // Caught here rather than by the constraint, so the caller gets a sentence
  // about shape instead of a Postgres message about a check name.
  const needsQuestion = e.entryKind === 'answer' || e.entryKind === 'safety'
  if (needsQuestion !== Boolean(e.questionId)) return refuse('invalid_entry_shape')
  if (e.entryKind === 'safety' && !e.askedAt) return refuse('invalid_entry_shape')
  if (e.annexRuleId && e.entryKind !== 'safety') return refuse('invalid_entry_shape')

  const existing = await supabase
    .from('case_taking_answers')
    .select('id, revision')
    .eq('session_id', e.sessionId)
    .eq('question_id', e.questionId as string)
    .in('entry_kind', ['answer', 'safety'])
    .limit(1)

  if (existing.error) return refuse('refused_by_db', existing.error.message)

  const row = {
    session_id: e.sessionId,
    entry_kind: e.entryKind,
    question_id: e.questionId,
    section_id: e.sectionId,
    annex_rule_id: e.annexRuleId,
    value: e.value as never,
    provenance: e.provenance,
    asked_at: e.askedAt,
    updated_by: e.updatedBy,
  }

  if (existing.data?.length) {
    const prior = existing.data[0] as { id: string; revision: number }
    const { data, error } = await supabase
      .from('case_taking_answers')
      .update({ ...row, revision: prior.revision + 1, updated_at: new Date().toISOString() })
      .eq('id', prior.id)
      .select('*')
      .single()
    if (error) return refuse('refused_by_db', error.message)
    return { ok: true, value: toEntry(data) }
  }

  const { data, error } = await supabase
    .from('case_taking_answers').insert(row).select('*').single()
  if (error) {
    // Lost an upsert race: someone recorded the same question between the read
    // and the insert. Their row is current; report it rather than overwrite.
    if (error.code === UNIQUE_VIOLATION) return refuse('already_open', error.message)
    return refuse('refused_by_db', error.message)
  }
  return { ok: true, value: toEntry(data) }
}

/**
 * Move the session to a new state.
 *
 * The DECISION is not made here. Callers run the domain state machine
 * (submitToLead, beginLeadReview, markReadyForSignOff) and bring its result;
 * this writes the outcome and the timestamps that go with it. Two
 * implementations of the same transition rules is how they come to disagree.
 *
 * The update is conditional on the state the decision was made against, so a
 * transition computed against a stale read does not land.
 */
export async function applyTransition(
  supabase: SupabaseClient,
  input: {
    sessionId: string
    from: CaseTakingState
    to: Exclude<CaseTakingState, 'signed_off'>
    actorId: string
    at: string
  },
): Promise<StoreResult<CaseTakingSessionRow>> {
  const patch: Record<string, unknown> = { state: input.to, updated_at: input.at }
  if (input.to === 'submitted_to_lead') {
    patch.submitted_by = input.actorId
    patch.submitted_at = input.at
  } else if (input.to === 'lead_review') {
    patch.review_started_by = input.actorId
    patch.review_started_at = input.at
  } else if (input.to === 'ready_for_sign_off') {
    patch.ready_at = input.at
  }

  const { data, error } = await supabase
    .from('case_taking_sessions')
    .update(patch)
    .eq('id', input.sessionId)
    .eq('state', input.from)       // the conditional write
    .neq('state', 'signed_off')
    .select(SESSION_COLUMNS)

  if (error) return refuse('refused_by_db', error.message)
  if (!data?.length) {
    // Either signed between the decision and the write, or no longer in the
    // state the decision assumed. Both mean: read again and decide again.
    const current = await loadSession(supabase, input.sessionId)
    if (current.ok && current.value.state === 'signed_off') return refuse('already_signed')
    return refuse('not_found')
  }
  return { ok: true, value: toSession(data[0]) }
}

/** The stored safety entries, in the shape the safety layer reads. */
export function toSafetyAnswerRecords(
  entries: readonly CaseTakingEntryRow[],
): SafetyAnswerRecord[] {
  const out: SafetyAnswerRecord[] = []
  for (const e of entries) {
    if (e.entryKind !== 'safety' || !e.annexRuleId || !e.askedAt) continue
    const v = (e.value ?? {}) as { answer?: string; questionAsked?: string }
    if (!v.answer) continue
    out.push({
      item: Number(e.annexRuleId),
      answer: v.answer as SafetyAnswer,
      answeredAt: e.askedAt,
      surface: 'case_taking',
      questionAsked: v.questionAsked ?? '',
      reportedBy: e.updatedBy,
    })
  }
  return out
}

export const CASE_TAKING_STORE_NOTE = {
  migration: '0066',
  /** Applied to Production 2026-11-07; this module is what finally uses it. */
  appliedSince: '2026-11-07',
  writesAsAuthenticatedPractitioner: true,
  usesServiceRole: false,
  /** Signing is not here. One canonical path, and this is not it. */
  signs: false,
  canonicalSigningPath: 'packages/db/src/cockpit/caseTakingSignOff.ts',
  /** Asked of `state`, never of the signature columns. */
  signedCheckedVia: 'state',
  /** The decisions stay in the domain modules. */
  reDecidesNothing: true,
  concurrencyOwnedBy: [
    'case_taking_one_open_version_idx',
    'case_taking_one_current_answer_idx',
    'case_taking_version_idx',
  ] as const,
} as const

/**
 * Every case-taking entry for a case, across every session including
 * signed-off ones.
 *
 * WHY IT LIVES HERE. The Professional Intelligence Pack needs the whole
 * consultation history, and openSessionForCase deliberately excludes
 * signed_off sessions because it answers a different question ("which session
 * is open?"). A pack generator that resolved session ids itself would be a
 * second module naming case_taking_sessions, which
 * caseTakingSignOffPath.structure.test.ts refuses — and it is right to: this
 * module is the one place that owns the 0066 tables, and the guard found the
 * duplicate the moment it appeared.
 *
 * READ ONLY. No mutation verb, no signature column.
 */
export async function loadAllEntriesForCase(
  supabase: SupabaseClient, caseId: string,
): Promise<StoreResult<CaseTakingEntryRow[]>> {
  const sessions = await supabase
    .from('case_taking_sessions')
    .select('id')
    .eq('case_id', caseId)
  if (sessions.error) return refuse('refused_by_db', sessions.error.message)

  const ids = ((sessions.data ?? []) as { id: string }[]).map((s) => s.id)
  if (ids.length === 0) return { ok: true, value: [] }

  const { data, error } = await supabase
    .from('case_taking_answers')
    .select('*')
    .in('session_id', ids)
    .order('created_at', { ascending: true })
  if (error) return refuse('refused_by_db', error.message)
  return { ok: true, value: (data ?? []).map(toEntry) }
}
