// ─── The practitioner case workspace header, from live records ───────────────
//
// Replaces the workspace shell's fixture with the real case. Two things had to
// be true for that to be safe, and neither was:
//
//   1. apps/care middleware proves the viewer is an ACTIVE PRACTITIONER. It
//      says nothing about whether they may see THIS case. On its own it would
//      let any active practitioner open any case id they could guess or were
//      sent.
//
//   2. client_cases has no practitioner SELECT policy at all — only
//      client_cases_member_select (auth.uid() = client_id) and the
//      service-role policy. A practitioner reading the case row with their own
//      JWT gets nothing, so the header cannot simply be queried as them.
//
// So the gate and the read are ONE function here, deliberately not two. The
// gate runs as the practitioner, in the database; only if it returns true does
// the service-role client read the row. Exporting a loader that could be
// called without the gate is exactly how a cross-case leak gets written later
// by someone with no reason to suspect one.
//
// THE GATE IS NOT REIMPLEMENTED. can_access_case_care_profile(case_id) already
// exists, is what case_events_practitioner_select enforces, and checks the
// whole authority chain as auth.uid():
//
//      active care link  →  active case team role  →  effective eligibility
//      →  practitioner access consent  →  a student has a real supervisor
//
// Rewriting any part of that in TypeScript would create a second answer to a
// question the database already answers, and the two would drift. A refusal
// here means the database refused.
//
// The practitioner sees the DETERMINISTIC PSEUDONYM, never the client's name —
// makePseudonym is the same function the review pack uses. Practitioner-facing
// case material is pseudonymous by default across NI and the workspace is not
// an exception to that.
//
// Nothing here derives a clinical fact, a stage or a readiness state. Where a
// value genuinely is not established the field is null and the page says so,
// because a plausible default on a clinical surface is worse than a blank.

import type { SupabaseClient } from '@supabase/supabase-js'
import { makePseudonym } from '../practitioners/reviewPack'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any>

/** Why the workspace was refused. The database decides; this only names it. */
export type CaseAccessRefusal =
  | 'no_session'       // no authenticated practitioner
  | 'refused_by_db'    // can_access_case_care_profile returned false
  | 'case_absent'      // gate passed but the row is gone (a race, not a guess)
  | 'gate_unavailable' // the RPC itself failed — treated as a refusal

export interface CaseWorkspaceHeader {
  caseId: string
  /** Deterministic pseudonymous reference, e.g. NI-4F7A2C. Never a name. */
  reference: string
  /** client_cases.status, verbatim. Not mapped to a friendlier word. */
  status: string
  /** When the case itself was opened. */
  openedAt: string
  /** The active Lead, or null when the case has no Lead assigned yet. */
  lead: { practitionerId: string; name: string | null; category: string | null } | null
  /** Active case-team members, Lead included. */
  teamSize: number
  /** Whether a completed Intake is linked to this case (0067's case_id). */
  intakeLinked: boolean
}

export type CaseWorkspaceResult =
  | { state: 'allowed'; header: CaseWorkspaceHeader }
  | { state: 'refused'; reason: CaseAccessRefusal }

/**
 * The single entry point for the practitioner case workspace.
 *
 * @param acting  the practitioner's own client. The gate runs here so that
 *                auth.uid() is theirs — passing a service-role client as
 *                `acting` would make the gate answer about nobody.
 * @param service service-role client, used ONLY after the gate passes, and
 *                only because client_cases has no practitioner read policy.
 */
export async function loadCaseWorkspaceHeader(
  acting: AnyClient,
  service: AnyClient,
  caseId: string,
): Promise<CaseWorkspaceResult> {
  // 1. Is there anyone to check? can_access_case_care_profile returns false
  //    for a null auth.uid(), so this is belt and braces — but it separates
  //    "not signed in" from "signed in and refused", which the page wording
  //    needs to get right.
  const { data: who } = await acting.auth.getUser()
  if (!who?.user) return { state: 'refused', reason: 'no_session' }

  // 2. THE GATE. As the practitioner, in the database.
  const { data: permitted, error: gateError } = await acting
    .rpc('can_access_case_care_profile', { p_case_id: caseId })

  // A failed gate read is a refusal, never an allow. The same lesson as the
  // testing-mode banner: an unreadable authority state is not an absent one.
  if (gateError) return { state: 'refused', reason: 'gate_unavailable' }
  if (permitted !== true) return { state: 'refused', reason: 'refused_by_db' }

  // 3. Only now, and only because of the missing read policy.
  const { data: row, error: caseError } = await service
    .from('client_cases')
    .select('id, status, created_at')
    .eq('id', caseId)
    .maybeSingle()

  if (caseError || !row) return { state: 'refused', reason: 'case_absent' }

  // 4. The team. Read as the service role for the same reason: a practitioner
  //    may read only their OWN case_team_roles rows
  //    (practitioner_id = auth.uid() OR supervisor_id = auth.uid()), so as
  //    them the team would always look like a team of one.
  const { data: team } = await service
    .from('case_team_roles')
    .select('practitioner_id, team_role, ended_at')
    .eq('case_id', caseId)
    .is('ended_at', null)

  const active = team ?? []
  const leadRow = active.find((r: { team_role: string }) => r.team_role === 'lead') ?? null

  let lead: CaseWorkspaceHeader['lead'] = null
  if (leadRow) {
    const { data: who2 } = await service
      .from('profiles')
      .select('full_name')
      .eq('id', leadRow.practitioner_id)
      .maybeSingle()
    const { data: prac } = await service
      .from('practitioners')
      .select('category')
      .eq('id', leadRow.practitioner_id)
      .maybeSingle()
    lead = {
      practitionerId: leadRow.practitioner_id,
      name: who2?.full_name ?? null,
      category: prac?.category ?? null,
    }
  }

  // 5. Is a completed Intake actually linked to this case? 0067 made this
  //    answerable by RECORD rather than by person; an unlinked case is a real
  //    state the page must be able to show.
  const { count } = await service
    .from('intake_responses')
    .select('id', { count: 'exact', head: true })
    .eq('case_id', caseId)

  return {
    state: 'allowed',
    header: {
      caseId: row.id,
      reference: makePseudonym(row.id),
      status: row.status,
      openedAt: row.created_at,
      lead,
      teamSize: active.length,
      intakeLinked: (count ?? 0) > 0,
    },
  }
}

/** What the practitioner is told. Deliberately the same sentence for every
 *  refusal that is not a missing session: which clause of the authority chain
 *  failed is not the viewer's business, and spelling it out would turn the
 *  workspace into an oracle for other people's care relationships. */
export function refusalMessage(reason: CaseAccessRefusal): string {
  if (reason === 'no_session') return 'Please sign in to open this case.'
  return 'This case is not available to you.'
}

// ─── The Overview's facts, from live records ─────────────────────────────────
//
// The workspace Overview previously rendered invented concerns, an invented
// synopsis state, an invented safety count and an invented signed plan. On a
// clinical surface those are not placeholders: a practitioner reading
// "v2 signed · Amara Okafor · 18 Sep 2026" has been told something false
// about a case they are responsible for.
//
// Everything below comes from a table that exists. Where a capability does not
// exist at all — there is no synopsis table in this schema — that is reported
// as unavailable rather than rendered as an empty or draft state, because
// "no synopsis yet" and "NI cannot hold a synopsis" are different facts and
// only one of them is true.
//
// NOTHING HERE RANKS, SCORES OR INTERPRETS. Concerns are reproduced in the
// client's own words under the registry's own labels, grouped only by the
// registry's approved `concerns` domain. No mapping from an answer to a
// clinical meaning is applied, because none has been authored — see
// intakeV2/questionGraph/bridge.ts, which asserts no mapping on purpose.

import { getCanonicalIntake } from '../intake/getCanonicalIntake'

export interface OutstandingWorkItem {
  id: string
  /** The stored work_type, humanised. Not mapped to a clinical meaning. */
  label: string
  status: string
  dueAt: string | null
  /** True only when due_at is genuinely in the past. Never inferred. */
  overdue: boolean
}

export interface CaseConcern {
  /** The registry's own label for the question. */
  label: string
  /** The client's own words, verbatim. */
  inOwnWords: string
  answeredAt: string | null
}

export interface CaseOverviewFacts {
  outstandingWork: OutstandingWorkItem[]
  concerns: CaseConcern[]
  /** null when no completed Intake is linked to this case at all. */
  intake: { answeredCount: number; questionCount: number; completedAt: string | null } | null
  safety: { items: number; unacknowledged: number }
  plan: { version: number | null; state: 'none' | 'draft' | 'signed'; signedAt: string | null }
  /** False while no synopsis table exists. A stated absence, not an empty one. */
  synopsisSupported: boolean
}

/**
 * The Overview's facts for a case whose access has ALREADY been verified.
 *
 * `verified` is the header returned by loadCaseWorkspaceHeader, and it is a
 * required parameter rather than a caseId string on purpose: the only way to
 * obtain one is to have passed the database's gate. A loader that took a bare
 * id would be callable from anywhere, which is how the gate gets skipped.
 */
export async function loadCaseOverviewFacts(
  service: AnyClient,
  verified: CaseWorkspaceHeader,
): Promise<CaseOverviewFacts> {
  const caseId = verified.caseId

  // ── Outstanding work. Live rows only: cancelled, declined and completed
  //    work is history and must not read as something still owed.
  const { data: work } = await service
    .from('case_practitioner_work')
    .select('id, work_type, status, due_at, completed_at, cancelled_at, declined_at')
    .eq('case_id', caseId)
    .is('completed_at', null)
    .is('cancelled_at', null)
    .is('declined_at', null)

  const now = Date.now()
  const outstandingWork: OutstandingWorkItem[] = (work ?? []).map((w: {
    id: string; work_type: string; status: string; due_at: string | null
  }) => ({
    id: w.id,
    label: String(w.work_type ?? '').replace(/_/g, ' ').trim() || 'Work item',
    status: w.status,
    dueAt: w.due_at,
    overdue: w.due_at ? new Date(w.due_at).getTime() < now : false,
  }))

  // ── Who the client is. Needed to reach their Intake and their flags, and
  //    deliberately not returned: the practitioner surface stays pseudonymous.
  const { data: caseRow } = await service
    .from('client_cases')
    .select('client_id')
    .eq('id', caseId)
    .maybeSingle()
  const clientId: string | null = caseRow?.client_id ?? null

  let concerns: CaseConcern[] = []
  let intake: CaseOverviewFacts['intake'] = null
  let safety = { items: 0, unacknowledged: 0 }

  if (clientId) {
    // ── The Intake, through the canonical projection. NOT re-read from
    //    intake_answers here: getCanonicalIntake already decides which
    //    sitting owns an answer, and a second reader would drift from it.
    const canonical = await getCanonicalIntake(service, clientId).catch(() => null)

    if (canonical) {
      // Only count this Intake as the case's when 0067's link says so. A
      // completed Intake belonging to the same person but a DIFFERENT case
      // must not be shown as this case's discovery.
      const linkedHere = canonical.completion?.linkedCaseId === caseId
      if (linkedHere) {
        intake = {
          answeredCount: canonical.answeredCount,
          questionCount: canonical.questionCount,
          completedAt: canonical.completion?.updatedAt ?? canonical.completion?.createdAt ?? null,
        }

        // Grouped ONLY by the registry's approved `concerns` domain, and only
        // where the client actually wrote prose. A number or an enum is not
        // "their own words" and is left for the Intake section to show.
        concerns = canonical.sections
          .flatMap((s) => s.answers)
          .filter((a) => a.questionId.startsWith('intake.concerns.'))
          .filter((a) => typeof a.value === 'string' && a.value.trim().length > 0)
          .map((a) => ({
            label: a.label,
            inOwnWords: String(a.value).trim(),
            answeredAt: a.answeredAt,
          }))
      }
    }

    // ── Safety. intake_flags IS the red-flag catalogue's output; this counts
    //    it and never re-evaluates a rule or decides a severity.
    const { data: flags } = await service
      .from('intake_flags')
      .select('id, acknowledged')
      .eq('member_id', clientId)
    safety = {
      items: (flags ?? []).length,
      unacknowledged: (flags ?? []).filter((f: { acknowledged: boolean | null }) => !f.acknowledged).length,
    }
  }

  // ── The plan. Highest version wins, and "signed" is signed_at being set —
  //    never a status string that happens to read like it.
  const { data: protocols } = await service
    .from('member_protocols')
    .select('version, status, signed_at')
    .eq('case_id', caseId)
    .order('version', { ascending: false })
    .limit(1)

  const top = (protocols ?? [])[0] as
    | { version: number | null; status: string | null; signed_at: string | null }
    | undefined

  const plan: CaseOverviewFacts['plan'] = top
    ? {
        version: top.version ?? null,
        state: top.signed_at ? 'signed' : 'draft',
        signedAt: top.signed_at ?? null,
      }
    : { version: null, state: 'none', signedAt: null }

  return {
    outstandingWork,
    concerns,
    intake,
    safety,
    plan,
    // Stated, not guessed: this schema has no synopsis table. When one is
    // added this becomes a real read instead of a constant.
    synopsisSupported: false,
  }
}
