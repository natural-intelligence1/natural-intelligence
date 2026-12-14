// ─── packages/db/src/practitioners/professionalPack.ts ───────────────────────
// The Professional Intelligence Pack — minimum viable, deterministic, v1.
//
// WHAT THIS IS. Migration 0052 removed the practitioner's direct read of
// intake, BioHub and laboratory records, on the condition that a de-identified
// review pack replace it. 0051 built the table and the Sprint 3 builder
// (reviewPack.ts) built a de-identifier over the LEGACY intake summary shape.
// This module is the pack the brief of 14 December asks for: assembled from
// the CANONICAL record, carrying provenance, missing and conflicting
// information, temporal context and a source link for every item.
//
// WHAT IT IS NOT. It holds no clinical reasoning. It groups nothing, infers
// nothing and concludes nothing. Every item in it was either stated by the
// client, recorded by a practitioner, or is an explicit statement that
// something is absent. The Intelligence Engine of the strategic architecture
// sits ABOVE this, and is not built here.
//
// THE RULE THAT SHAPES IT. A de-identifier that drops information silently
// leaves a practitioner reading a pack that looks complete and is not. So
// every withholding is NAMED in the pack the practitioner receives: what was
// withheld, from where, and why. A practitioner who can see that the client's
// own account of their problem was withheld can ask for it. A practitioner who
// cannot see that, cannot. That difference is the whole point of the register.
//
// DE-IDENTIFICATION IS UNCHANGED. This module reuses reviewPack.ts's scrubbing
// and shape rules verbatim — it does not write a second, looser de-identifier.
// Where the approved rule withholds clinically necessary context, this module
// withholds it AND SAYS SO, rather than quietly widening the rule. Widening it
// is a reserved clinical decision (ledger D10b), not an engineering one.

import {
  scrubIdentifiers, toShortItems, toSafeToken, isShortDuration,
  makePseudonym, ITEM_WITHHELD,
} from './reviewPack'

export const PACK_CONTRACT_VERSION = 'professional-pack.v1'

// ─── Provenance ─────────────────────────────────────────────────────────────
// The brief: "Preserve the distinction between client-reported information,
// practitioner observations, verified facts and professional conclusions."
// These four are kept apart at the item level and never merged into one list.

export const PROVENANCE_TIERS = [
  'client_reported',
  'practitioner_observed',
  'practitioner_verified',
  'professional_conclusion',
] as const
export type Provenance = (typeof PROVENANCE_TIERS)[number]

/** Whether, and how, an item reached the practitioner. */
export const DISCLOSURES = ['released', 'normalised', 'withheld'] as const
export type Disclosure = (typeof DISCLOSURES)[number]

/** Why something is absent. Absence is never a negative clinical finding. */
export const ABSENCE_REASONS = [
  'not_asked',          // no question exists for it in this intake
  'asked_unanswered',   // the question was put and the client did not answer
  'not_yet_recorded',   // a practitioner has not recorded it yet
] as const
export type AbsenceReason = (typeof ABSENCE_REASONS)[number]

export interface PackItem {
  /** Source link. 'intake:timeline_trigger', 'case_taking:observation:2', … */
  sourceRef: string
  label: string
  provenance: Provenance
  disclosure: Disclosure
  /** Absent when disclosure is 'withheld'. */
  value?: unknown
  /** Present only when withheld — in words a practitioner can act on. */
  withheldReason?: string
  /** When the information is ABOUT, where the record says so. Never inferred. */
  at?: string | null
  /** When it was captured, which is not the same thing. */
  capturedAt?: string | null
}

export interface AbsenceNote {
  sourceRef: string
  label: string
  reason: AbsenceReason
  note: string
}

export interface ConflictNote {
  sourceRef: string
  label: string
  /** Both readings, newest first. Neither is resolved here. */
  readings: { value: unknown; at: string | null }[]
  note: string
}

export interface WithheldEntry {
  sourceRef: string
  label: string
  reason: string
}

export interface PackSection {
  id: string
  title: string
  items: PackItem[]
  /** Said out loud when a section has nothing in it, and why. */
  emptyState: string | null
}

export interface PackStaleness {
  generatedAt: string
  /** Newest source timestamp the generator saw. */
  latestSourceAt: string | null
  /** How many source items went into it, for a cheap drift check. */
  sourceItemCount: number
}

export interface PackAudience {
  role: string
  clinical: boolean
  note: string
}

export interface ProfessionalPack {
  contract: typeof PACK_CONTRACT_VERSION
  pseudonym: string
  audience: PackAudience
  sections: PackSection[]
  /** Information that is absent, and why it is absent. */
  missing: AbsenceNote[]
  /** Two readings of the same thing. Reported, never resolved. */
  conflicts: ConflictNote[]
  /** Everything removed by de-identification, named. Never silent. */
  withheld: WithheldEntry[]
  staleness: PackStaleness
  note: string
}

// ─── Inputs ─────────────────────────────────────────────────────────────────
// Structural shapes, so the builder stays pure and testable without a database.

export interface PackAnswerInput {
  questionId: string
  label: string
  sectionId: string
  value: unknown
  answeredAt: string | null
  superseded?: { value: unknown; answeredAt: string | null }[]
}

export interface PackSafetyInput {
  item: number
  /** YES | NO | NOT_SURE | UNANSWERED */
  answer: string
  questionAsked: string
  answeredAt: string | null
}

export interface PackCaseTakingInput {
  kind: 'answer' | 'observation' | 'safety'
  /** questionId for an answer, a short heading for an observation. */
  ref: string
  label: string
  value: unknown
  recordedAt: string | null
  /** True once a practitioner has confirmed a client-reported fact. */
  verified?: boolean
}

export interface PackSignalInput {
  /** 'biohub:ferritin', 'lab:2026-03-11:vitamin_d', … */
  sourceRef: string
  label: string
  value: unknown
  at: string | null
}

export interface PackContributionInput {
  sourceRef: string
  label: string
  /** A practitioner's own conclusion, already written by a human. */
  value: unknown
  recordedAt: string | null
}

export interface BuildProfessionalPackArgs {
  caseId: string
  /** lead | care_team | student | contributor */
  audienceRole: string
  answers: readonly PackAnswerInput[]
  safety: readonly PackSafetyInput[]
  caseTaking: readonly PackCaseTakingInput[]
  signals: readonly PackSignalInput[]
  contributions: readonly PackContributionInput[]
  /** Questions the intake registry holds but this client was never asked. */
  notAsked?: readonly { questionId: string; label: string }[]
  generatedAt: string
}

// ─── Disclosure ─────────────────────────────────────────────────────────────

/** Clinical roles. 'contributor' is the non-clinical Coach (migration 0072). */
const CLINICAL_ROLES = ['lead', 'care_team', 'student'] as const

export function isClinicalRole(role: string): boolean {
  return (CLINICAL_ROLES as readonly string[]).includes(role)
}

/**
 * Applies the APPROVED de-identification rule to one value and reports what it
 * did. Numbers and booleans pass as themselves. Lists become short structured
 * items. Strings become a short token, or a short duration where they are one.
 * Prose that survives neither is withheld — and the caller names it.
 *
 * This is reviewPack.ts's rule, not a second one. The difference is only that
 * the outcome is reported rather than dropped.
 */
export function discloseValue(value: unknown): { disclosure: Disclosure; value?: unknown; reason?: string } {
  if (value === null || value === undefined || value === '') {
    return { disclosure: 'withheld', reason: 'No value recorded.' }
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { disclosure: 'released', value }
  }
  if (typeof value === 'boolean') {
    return { disclosure: 'released', value }
  }
  if (Array.isArray(value)) {
    const items = toShortItems(value.map((v) => String(v)))
    const kept = items.filter((i) => i !== ITEM_WITHHELD)
    if (kept.length === 0) {
      return {
        disclosure: 'withheld',
        reason: `All ${items.length} item(s) were longer than the de-identification rule allows, or carried an identifier.`,
      }
    }
    const dropped = items.length - kept.length
    return {
      disclosure: 'normalised',
      value: items,
      reason: dropped > 0 ? `${dropped} of ${items.length} item(s) withheld item-by-item.` : undefined,
    }
  }
  const text = String(value).trim()
  if (isShortDuration(text)) {
    return { disclosure: 'normalised', value: text }
  }
  const token = toSafeToken(text)
  if (token !== ITEM_WITHHELD) {
    return { disclosure: 'normalised', value: token }
  }
  const scrubbed = scrubIdentifiers(text)
  const words = scrubbed.split(/\s+/).filter(Boolean).length
  return {
    disclosure: 'withheld',
    reason: scrubbed !== text
      ? 'Carried a direct identifier (email, number, link or handle).'
      : `Free text, ${words} words — longer than the approved rule releases. The client's own account is held back by the de-identification rule, not absent from the record.`,
  }
}

// ─── The builder ────────────────────────────────────────────────────────────

const SECTION_TITLES: Record<string, string> = {
  presenting: 'What the client reports',
  history: 'History and timeline',
  medicines: 'Medicines and supplements',
  goals: 'What the client wants',
  safety: 'Safety findings',
  observations: 'Practitioner observations',
  verified: 'Facts a practitioner has verified',
  signals: 'BioHub and laboratory signals',
  contributions: 'Professional contributions',
}

/** The intake sections whose answers are the client's own account. */
function sectionFor(questionId: string, sectionId: string): string {
  if (/medic|supplement|treatment/i.test(questionId)) return 'medicines'
  if (/timeline|history|onset|trigger|last_well/i.test(questionId)) return 'history'
  if (/goal|best_self|want/i.test(questionId)) return 'goals'
  if (sectionId === '99') return 'safety'
  return 'presenting'
}

export function buildProfessionalPack(args: BuildProfessionalPackArgs): ProfessionalPack {
  const clinical = isClinicalRole(args.audienceRole)
  const withheld: WithheldEntry[] = []
  const missing: AbsenceNote[] = []
  const conflicts: ConflictNote[] = []
  const bySection = new Map<string, PackItem[]>()
  const timestamps: string[] = []

  const push = (sectionId: string, item: PackItem) => {
    const list = bySection.get(sectionId) ?? []
    list.push(item)
    bySection.set(sectionId, list)
  }

  const record = (item: PackItem, reason?: string) => {
    if (item.disclosure === 'withheld') {
      withheld.push({ sourceRef: item.sourceRef, label: item.label, reason: reason ?? item.withheldReason ?? 'Withheld.' })
    }
  }

  // ── A non-clinical audience receives no clinical content at all ───────────
  // The Coach's pack is not a thinner clinical pack; it is a different pack.
  // It says so, so that an empty clinical section is never mistaken for a
  // client with nothing wrong.
  const audience: PackAudience = clinical
    ? {
        role: args.audienceRole,
        clinical: true,
        note: 'Clinical role. This pack carries the de-identified clinical record for this case.',
      }
    : {
        role: args.audienceRole,
        clinical: false,
        note: 'Non-clinical role (Coach). This pack deliberately carries NO clinical content. '
          + 'Nothing here is a statement that the clinical record is empty — it is not shown to this role.',
      }

  // ── 1. The client's own account, from the canonical intake ───────────────
  if (clinical) {
    for (const a of args.answers) {
      const sectionId = sectionFor(a.questionId, a.sectionId)
      const sourceRef = `intake:${a.questionId}`
      if (a.answeredAt) timestamps.push(a.answeredAt)

      if (a.value === null || a.value === undefined || a.value === '' ||
          (Array.isArray(a.value) && a.value.length === 0)) {
        missing.push({
          sourceRef,
          label: a.label,
          reason: 'asked_unanswered',
          note: 'The question was put to the client and they did not answer it. This is not a negative finding.',
        })
        continue
      }

      const d = discloseValue(a.value)
      const item: PackItem = {
        sourceRef,
        label: a.label,
        provenance: 'client_reported',
        disclosure: d.disclosure,
        ...(d.value !== undefined ? { value: d.value } : {}),
        ...(d.reason ? { withheldReason: d.reason } : {}),
        at: null,                 // intake records WHEN ANSWERED, not when the thing happened
        capturedAt: a.answeredAt,
      }
      if (d.disclosure !== 'withheld') push(sectionId, item)
      record(item, d.reason)

      // Superseded readings that differ are a conflict, reported not resolved.
      for (const prev of a.superseded ?? []) {
        if (JSON.stringify(prev.value) !== JSON.stringify(a.value)) {
          conflicts.push({
            sourceRef,
            label: a.label,
            readings: [
              { value: discloseValue(a.value).value ?? ITEM_WITHHELD, at: a.answeredAt },
              { value: discloseValue(prev.value).value ?? ITEM_WITHHELD, at: prev.answeredAt },
            ],
            note: 'The client gave two different answers to this question at different times. '
              + 'Both are kept. Which is current is a clinical judgement, not a data one.',
          })
        }
      }
    }

    for (const q of args.notAsked ?? []) {
      missing.push({
        sourceRef: `intake:${q.questionId}`,
        label: q.label,
        reason: 'not_asked',
        note: 'This intake never put the question. Its absence says nothing about the client.',
      })
    }
  }

  // ── 2. Recorded safety findings ──────────────────────────────────────────
  // CV03: UNANSWERED is not an answer, and NOT_SURE is not a No. A safety item
  // nobody answered is reported as unassessed, in the missing register — never
  // as an absence of the finding.
  if (clinical) {
    for (const s of args.safety) {
      const sourceRef = `safety:item_${s.item}`
      if (s.answeredAt) timestamps.push(s.answeredAt)
      const answer = s.answer.toUpperCase()
      if (answer === 'UNANSWERED') {
        missing.push({
          sourceRef,
          label: s.questionAsked,
          reason: 'asked_unanswered',
          note: 'Safety item not answered. This is an incomplete safety assessment, NOT a negative finding.',
        })
        continue
      }
      if (answer === 'NO') continue   // a clean negative needs no pack entry
      push('safety', {
        sourceRef,
        label: s.questionAsked,
        provenance: 'client_reported',
        disclosure: 'released',
        value: answer,              // YES or NOT_SURE — a fixed option, nothing to scrub
        at: null,
        capturedAt: s.answeredAt,
      })
    }
  }

  // ── 3. Case taking: answers, observations, verified facts ────────────────
  for (const e of args.caseTaking) {
    if (!clinical && e.kind !== 'observation') continue
    if (e.recordedAt) timestamps.push(e.recordedAt)
    const sourceRef = `case_taking:${e.kind}:${e.ref}`
    const d = discloseValue(e.value)
    const provenance: Provenance = e.verified
      ? 'practitioner_verified'
      : e.kind === 'observation' ? 'practitioner_observed' : 'client_reported'
    const item: PackItem = {
      sourceRef,
      label: e.label,
      provenance,
      disclosure: d.disclosure,
      ...(d.value !== undefined ? { value: d.value } : {}),
      ...(d.reason ? { withheldReason: d.reason } : {}),
      at: null,
      capturedAt: e.recordedAt,
    }
    const target = e.verified ? 'verified' : e.kind === 'observation' ? 'observations' : 'presenting'
    if (d.disclosure !== 'withheld') push(target, item)
    record(item, d.reason)
  }

  // ── 4. BioHub and laboratory signals ─────────────────────────────────────
  if (clinical) {
    for (const s of args.signals) {
      if (s.at) timestamps.push(s.at)
      const d = discloseValue(s.value)
      const item: PackItem = {
        sourceRef: s.sourceRef,
        label: s.label,
        provenance: 'client_reported',
        disclosure: d.disclosure,
        ...(d.value !== undefined ? { value: d.value } : {}),
        ...(d.reason ? { withheldReason: d.reason } : {}),
        at: s.at,                  // a measurement DOES have a date of its own
        capturedAt: s.at,
      }
      if (d.disclosure !== 'withheld') push('signals', item)
      record(item, d.reason)
    }
  }

  // ── 5. Existing professional contributions ───────────────────────────────
  if (clinical) {
    for (const c of args.contributions) {
      if (c.recordedAt) timestamps.push(c.recordedAt)
      const d = discloseValue(c.value)
      const item: PackItem = {
        sourceRef: c.sourceRef,
        label: c.label,
        provenance: 'professional_conclusion',
        disclosure: d.disclosure,
        ...(d.value !== undefined ? { value: d.value } : {}),
        ...(d.reason ? { withheldReason: d.reason } : {}),
        at: null,
        capturedAt: c.recordedAt,
      }
      if (d.disclosure !== 'withheld') push('contributions', item)
      record(item, d.reason)
    }
  }

  // ── 6. Assemble, with an explicit empty state for every empty section ────
  const sections: PackSection[] = Object.keys(SECTION_TITLES).map((id) => {
    const items = bySection.get(id) ?? []
    return {
      id,
      title: SECTION_TITLES[id],
      items,
      emptyState: items.length > 0 ? null : emptyStateFor(id, clinical, withheld),
    }
  })

  const latestSourceAt = timestamps.length > 0
    ? timestamps.slice().sort().reverse()[0]
    : null

  return {
    contract: PACK_CONTRACT_VERSION,
    pseudonym: makePseudonym(args.caseId),
    audience,
    sections,
    missing,
    conflicts,
    withheld,
    staleness: {
      generatedAt: args.generatedAt,
      latestSourceAt,
      sourceItemCount: args.answers.length + args.safety.length + args.caseTaking.length
        + args.signals.length + args.contributions.length,
    },
    note: 'Deterministic, source-linked, de-identified. Nothing here is interpreted, grouped or concluded. '
      + 'Items withheld by the de-identification rule are listed in `withheld` — they are held back, not absent. '
      + 'Items in `missing` are absent from the record, and absence is never a negative clinical finding.',
  }
}

function emptyStateFor(id: string, clinical: boolean, withheld: WithheldEntry[]): string {
  if (!clinical && id !== 'observations') {
    return 'Not shown to a non-clinical role. This is not a statement that the record is empty.'
  }
  const heldHere = withheld.filter((w) => w.sourceRef.includes(id)).length
  if (heldHere > 0) {
    return `Nothing released in this section. ${heldHere} item(s) were withheld by the de-identification rule — see the withheld register.`
  }
  switch (id) {
    case 'safety':
      return 'No safety finding recorded. If the safety questions were not put, that appears in the missing register, not here.'
    case 'observations':
      return 'No practitioner observation recorded yet.'
    case 'verified':
      return 'No client-reported fact has been verified by a practitioner yet.'
    case 'signals':
      return 'No BioHub or laboratory signal on file.'
    case 'contributions':
      return 'No professional contribution recorded yet.'
    default:
      return 'Nothing recorded in this section.'
  }
}

export const PROFESSIONAL_PACK_NOTE = {
  what: 'The minimum viable Professional Intelligence Pack: deterministic, source-linked, de-identified.',
  preserves: 'client_reported / practitioner_observed / practitioner_verified / professional_conclusion, kept apart',
  reports: 'missing information, conflicting readings, temporal context, and EVERY withholding',
  refuses: 'interpretation, grouping, conclusions, and silent omission',
  deIdentification: 'reviewPack.ts rules verbatim — this module does not widen them',
} as const
