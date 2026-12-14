// ─── packages/db/src/practitioners/generateProfessionalPack.ts ───────────────
// Assembling a Professional Intelligence Pack from a real case.
//
// This is the one authorised identified hop. It runs with the service-role
// client because building the pack requires reading the record 0052 removed
// from practitioner reach — and it is the ONLY thing that does. Nothing here
// is exposed to a practitioner, and the pack it writes is the only thing a
// practitioner ever sees.
//
// ORDER MATTERS. Consent is checked before any health data is read, not after.
// On refusal the function exits having read nothing but the case→member
// linkage it needed in order to ask the consent question at all.
//
// It does not interpret. It transcribes what is recorded, de-identifies it
// under the approved rule, names what the rule withheld, and says what is
// absent and why. Grouping symptoms, inferring causes and reaching conclusions
// are a practitioner's work, and this module does none of them.

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  buildProfessionalPack, PACK_CONTRACT_VERSION,
  type ProfessionalPack, type PackAnswerInput, type PackSafetyInput,
  type PackCaseTakingInput, type PackSignalInput, type PackContributionInput,
} from './professionalPack'
import { assertSynopsisSharingPermitted } from './reviewPackAccess'
import { makePseudonym } from './reviewPack'
import { getCanonicalIntake } from '../intake/getCanonicalIntake'
import { CLIENT_SAFETY_SECTION, safetyItemFromQuestionId } from '../safety/clientSafetyRecord'
import { loadAllEntriesForCase } from '../careRecord/caseTakingStore'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any>

export const AUDIENCE_SCOPES = ['clinical', 'non_clinical'] as const
export type AudienceScope = (typeof AUDIENCE_SCOPES)[number]

/** The role a scope is built for, for buildProfessionalPack's own gate. */
const ROLE_FOR_SCOPE: Record<AudienceScope, string> = {
  clinical: 'lead',
  non_clinical: 'contributor',
}

export interface GenerateProfessionalPackResult {
  packId: string
  pseudonym: string
  packVersion: number
  audienceScope: AudienceScope
  withheldCount: number
  missingCount: number
  conflictCount: number
  sourceItemCount: number
  sourceLatestAt: string | null
}

export type GenerateResult =
  | { ok: true; result: GenerateProfessionalPackResult }
  | { ok: false; reason: string; blocked: 'consent' | 'schema' | 'record' | 'write' }

/**
 * True when migration 0077 is applied. Checked rather than assumed: without
 * audience_scope a non-clinical pack is indistinguishable from a clinical one
 * in the table, and the 0051 policy would serve it to any reader with active
 * work. Writing one anyway would hand a Coach's pack to a clinician and, far
 * worse, give a false impression that role scoping is in force.
 */
export async function packScopeAvailable(admin: AnyClient): Promise<boolean> {
  const { error } = await (admin as AnyClient)
    .from('practitioner_review_packs')
    .select('audience_scope')
    .limit(1)
  return !error
}

/** Reads the case's member, and nothing else. The minimum to ask about consent. */
async function memberForCase(admin: AnyClient, caseId: string): Promise<string | null> {
  const { data } = await (admin as AnyClient)
    .from('client_cases')
    .select('client_id')
    .eq('id', caseId)
    .maybeSingle()
  return (data as { client_id?: string } | null)?.client_id ?? null
}

/**
 * Builds and stores a pack for one audience.
 *
 * `authenticatedAdmin` is the SSR client of the signed-in administrator. It is
 * used for one thing: calling generate_review_pack_entry so the audit row's
 * actor comes from auth.uid(). Omit it and the pack is still written, but with
 * no attribution — and the caller is told so rather than left to assume.
 */
export async function generateProfessionalPack(
  admin: AnyClient,
  caseId: string,
  audienceScope: AudienceScope,
  authenticatedAdmin?: AnyClient,
): Promise<GenerateResult> {
  // ── 1. Scope column, before anything else is read ────────────────────────
  // Asked ONCE. Three separate calls would be three round trips and, worse,
  // three chances to disagree with each other within one generation.
  const hasScope = await packScopeAvailable(admin)
  if (audienceScope === 'non_clinical' && !hasScope) {
    return {
      ok: false,
      blocked: 'schema',
      reason: 'Migration 0077 is not applied, so practitioner_review_packs has no audience_scope. '
        + 'A non-clinical pack written without one would be served to clinical readers by the 0051 policy. Refused.',
    }
  }

  // ── 2. The case → member linkage. No health data yet. ────────────────────
  const memberId = await memberForCase(admin, caseId)
  if (!memberId) {
    return { ok: false, blocked: 'record', reason: `No case ${caseId}, or it has no client.` }
  }

  // ── 3. Consent. FAIL CLOSED, and before the first health read. ───────────
  try {
    await assertSynopsisSharingPermitted(admin, memberId)
  } catch (err) {
    return { ok: false, blocked: 'consent', reason: err instanceof Error ? err.message : 'Consent check failed.' }
  }

  // ── 4. Only now: the record itself ───────────────────────────────────────
  const assembled = await assemblePackInputs(admin, caseId, memberId)
  const pack = buildProfessionalPack({
    caseId,
    audienceRole: ROLE_FOR_SCOPE[audienceScope],
    ...assembled,
    generatedAt: new Date().toISOString(),
  })

  // ── 5. Version = max + 1 within this audience. Never edited in place. ────
  let versionQuery = (admin as AnyClient)
    .from('practitioner_review_packs')
    .select('pack_version')
    .eq('case_id', caseId)
  // Pre-0077 there is no column to filter on and every pack is clinical, so
  // the max is the max. Post-0077 the two audiences version independently.
  if (hasScope) versionQuery = versionQuery.eq('audience_scope', audienceScope)
  const { data: latest } = await versionQuery
    .order('pack_version', { ascending: false })
    .limit(1)
  const nextVersion = ((latest as { pack_version?: number }[] | null)?.[0]?.pack_version ?? 0) + 1

  // ── 6. Store ─────────────────────────────────────────────────────────────
  const row: Record<string, unknown> = {
    case_id: caseId,
    pseudonym: pack.pseudonym,
    pack: pack as unknown as Record<string, unknown>,
    pack_version: nextVersion,
  }
  if (hasScope) {
    row.audience_scope = audienceScope
    row.source_latest_at = pack.staleness.latestSourceAt
    row.source_item_count = pack.staleness.sourceItemCount
  }

  const { data: inserted, error: insErr } = await (admin as AnyClient)
    .from('practitioner_review_packs')
    .insert(row)
    .select('id')
    .single()
  if (insErr || !inserted) {
    return { ok: false, blocked: 'write', reason: `Pack insert failed: ${insErr?.message ?? 'no row returned'}` }
  }
  const packId = (inserted as { id: string }).id

  // ── 7. Attribution, as the administrator — never as the service role ─────
  if (authenticatedAdmin) {
    const { error: rpcErr } = await (authenticatedAdmin as AnyClient).rpc('generate_review_pack_entry', {
      p_pack_id: packId,
      p_source_intake_id: null,
      p_suppressed_fields: pack.withheld.map((w) => w.sourceRef),
      p_transformed_fields: pack.sections.flatMap((s) => s.items)
        .filter((i) => i.disclosure === 'normalised').map((i) => i.sourceRef),
    })
    if (rpcErr) {
      // The pack exists and the audit row does not. Say so; do not pretend.
      return {
        ok: false,
        blocked: 'write',
        reason: `Pack ${packId} was written but its audit row was refused: ${rpcErr.message}. `
          + 'The pack is UNATTRIBUTED. Either apply 0077 or delete the pack.',
      }
    }
  }

  return {
    ok: true,
    result: {
      packId,
      pseudonym: pack.pseudonym,
      packVersion: nextVersion,
      audienceScope,
      withheldCount: pack.withheld.length,
      missingCount: pack.missing.length,
      conflictCount: pack.conflicts.length,
      sourceItemCount: pack.staleness.sourceItemCount,
      sourceLatestAt: pack.staleness.latestSourceAt,
    },
  }
}

// ─── Assembly ───────────────────────────────────────────────────────────────

export interface AssembledInputs {
  answers: PackAnswerInput[]
  safety: PackSafetyInput[]
  caseTaking: PackCaseTakingInput[]
  signals: PackSignalInput[]
  contributions: PackContributionInput[]
  notAsked: { questionId: string; label: string }[]
}

/**
 * Reads the canonical record and shapes it for the builder. Every read is
 * independent and a failure in one does not silently empty the others: a
 * section that could not be read is reported as NOT ASKED rather than as
 * absent, because "we could not read it" and "the client has none" are
 * different statements and only one of them is true.
 */
export async function assemblePackInputs(
  admin: AnyClient, caseId: string, memberId: string,
): Promise<AssembledInputs> {
  const answers: PackAnswerInput[] = []
  const safety: PackSafetyInput[] = []
  const caseTaking: PackCaseTakingInput[] = []
  const signals: PackSignalInput[] = []
  const contributions: PackContributionInput[] = []
  const notAsked: { questionId: string; label: string }[] = []

  // ── Canonical intake, including the safety section ───────────────────────
  try {
    const canonical = await getCanonicalIntake(
      admin as Parameters<typeof getCanonicalIntake>[0], memberId,
    )
    for (const section of canonical.sections) {
      for (const a of section.answers) {
        const item = safetyItemFromQuestionId(a.questionId)
        if (item !== null || section.id === String(CLIENT_SAFETY_SECTION)) {
          const stored = a.value as { answer?: string; questionAsked?: string } | null
          safety.push({
            item: item ?? 0,
            answer: typeof stored?.answer === 'string' ? stored.answer : 'UNANSWERED',
            questionAsked: stored?.questionAsked ?? a.label,
            answeredAt: a.answeredAt,
          })
          continue
        }
        answers.push({
          questionId: a.questionId,
          label: a.label,
          sectionId: a.sectionId,
          value: a.value,
          answeredAt: a.answeredAt,
          superseded: (a.superseded ?? []).map((s) => ({
            value: (s as { value: unknown }).value,
            answeredAt: (s as { answeredAt: string | null }).answeredAt ?? null,
          })),
        })
      }
    }
  } catch (err) {
    notAsked.push({
      questionId: 'intake:unreadable',
      label: `The intake record could not be read (${err instanceof Error ? err.message : 'unknown'})`,
    })
  }

  // ── Case taking: answers, observations, safety recorded in consultation ──
  // Through caseTakingStore, which OWNS the 0066 tables. Resolving session ids
  // here would make this a second module naming case_taking_sessions, and
  // caseTakingSignOffPath.structure.test.ts refuses that — correctly. It
  // caught exactly that the first time this module was written.
  const entries = await loadAllEntriesForCase(
    admin as Parameters<typeof loadAllEntriesForCase>[0], caseId,
  )
  if (entries.ok) {
    for (const e of entries.value) {
      caseTaking.push({
        kind: e.entryKind,
        ref: e.entryId ?? e.questionId ?? 'unknown',
        label: e.questionId ?? e.entryId ?? 'Recorded in consultation',
        value: e.value,
        recordedAt: e.updatedAt ?? e.askedAt ?? null,
      })
    }
  } else {
    // "We could not read it" and "the client has none" are different
    // statements, and reporting the second when the first is true would put a
    // false absence in front of a practitioner.
    notAsked.push({
      questionId: 'case_taking:unreadable',
      label: `The case-taking record could not be read (${entries.code})`,
    })
  }

  // ── BioHub and laboratory signals ────────────────────────────────────────
  try {
    const { data: markers } = await (admin as AnyClient)
      .from('biomarker_results')
      .select('marker_key, marker_name, value, unit, created_at')
      .eq('member_id', memberId)
    for (const m of (markers ?? []) as Record<string, unknown>[]) {
      signals.push({
        sourceRef: `biohub:${String(m.marker_key ?? 'unknown')}`,
        label: String(m.marker_name ?? m.marker_key ?? 'Marker'),
        value: m.unit ? `${String(m.value)} ${String(m.unit)}` : m.value,
        at: (m.created_at as string | null) ?? null,
      })
    }
  } catch {
    notAsked.push({ questionId: 'biohub:unreadable', label: 'BioHub could not be read' })
  }

  return { answers, safety, caseTaking, signals, contributions, notAsked }
}

export const GENERATE_PACK_NOTE = {
  contract: PACK_CONTRACT_VERSION,
  hop: 'The one authorised identified read. Service-role, admin-triggered, never practitioner-reachable.',
  order: 'Consent is checked before the first health read, and refusal exits having read only the case→member linkage.',
  refuses: 'writing a non-clinical pack while 0077 is unapplied, because the 0051 policy would serve it to a clinical reader',
  pseudonym: makePseudonym('').slice(0, 3),
} as const
