// ─── packages/db/src/safety/annex1Status.ts ─────────────────────────────────
// WHAT IS ACTUALLY TRUE ABOUT EACH OF THE 37 APPROVED RULES.
//
// ── WHY ONE COVERAGE NUMBER IS A LIE ────────────────────────────────────────
//
// All 37 approved rules are in this repository. It would be easy — and wrong —
// to call that 37/37 coverage. "The wording exists in a file" and "a client is
// asked, and a practitioner sees the answer" are different claims, and the gap
// between them is where a safety rule goes quietly missing.
//
// Five statuses are tracked separately, because a rule can be approved but
// unreachable, reachable but only through NI's own unvalidated placement, or
// mapped in draft and waiting on a practitioner:
//
//   APPROVED SOURCE CONTENT     the wording is validated and present
//   IMPLEMENTED AND VERIFIED    a client can be asked; tests prove it
//   DRAFT MAPPING               NI has proposed where it belongs
//   AWAITING VALIDATION         that proposal needs a practitioner
//   NOT REACHABLE IN WORKFLOW   per workflow, not globally
//
// The last one is per WORKFLOW on purpose. A rule reachable in the initial
// health form may be unreachable in conversational discovery, and a single
// global number would hide that. reachabilityIn() takes a surface.
//
// ── THE COUNT MUST NOT DRIVE THE DECISIONS ──────────────────────────────────
//
// Three of the ten proposed section mappings are weak: items 2 and 4 land in
// digestion only because their Annex streams mention "GIT: Food reactions",
// and item 32 pairs an unexplained persistent fever with sleep. Adopting them
// would move three rules from "awaiting validation" to "implemented" and
// improve the number while making the intake worse — a client breathless for
// any reason other than food would never be asked.
//
// So they stay in AWAITING VALIDATION, `weakMapping: true`, and a test asserts
// they are not counted as implemented. The number follows the clinical
// decision; it does not lead it.
//
// ── WHAT THIS DOES NOT ASK A PRACTITIONER TO DO ─────────────────────────────
//
// Nothing here reopens approved wording. Annex 1's clinical validation closed
// on 3 October 2026 and the wording is reproduced as written. The only open
// questions are NI's own placement decisions.

import { ANNEX_1_CATALOGUE, annexCatalogueItem } from '../cockpit/annex1Catalogue'
import { ANNEX_1_REACH, reachOf } from '../cockpit/annex1Coverage'
import {
  UNIVERSAL_SAFETY_ITEMS, SAFETY_SURFACES, isSurfaceIntegrated,
  conditionStateFor, PROPOSED_ROUTING, type SafetySurface,
} from './universalSafety'

/** The five statuses, tracked separately rather than collapsed into one. */
export type Annex1Status =
  /** Validated wording present; nothing asks it anywhere. */
  | 'approved_source_only'
  /** A client can be asked and a practitioner sees it. Tests prove it. */
  | 'implemented_and_verified'
  /** NI has proposed a placement; no practitioner has confirmed it. */
  | 'awaiting_validation'

/** Whether a rule can be reached on a given surface, and why not when it cannot. */
export type Reachability =
  | 'reachable'
  /** The surface itself is not wired yet. */
  | 'surface_not_integrated'
  /** No question on this surface could ever ask it. */
  | 'no_route_on_this_surface'
  /** An approved condition has not been established, so it is not asked yet. */
  | 'condition_not_established'

/**
 * Mappings NI has drafted and a practitioner has not confirmed.
 *
 * `weakMapping` marks the ones where NI's own reading is doubtful and a "no"
 * is the expected answer. They are listed so a validator's time goes to the
 * three that matter rather than being spread over ten.
 */
export const DRAFT_MAPPINGS = [
  { item: 2,  proposedSection: 'digestion',        weakMapping: true,
    concern: 'reaches only a client who reports food reactions; breathlessness from any ' +
             'other cause would never be asked. Respiratory and Cardiovascular are absent.' },
  { item: 4,  proposedSection: 'digestion',        weakMapping: true,
    concern: 'same as item 2 — airway swelling is not a digestive question.' },
  { item: 32, proposedSection: 'sleep',            weakMapping: true,
    concern: 'night sweats sit plausibly in sleep; an unexplained persistent fever does ' +
             'not. Its primary Annex stream is Immune.' },
  { item: 8,  proposedSection: 'digestion',        weakMapping: false, concern: null },
  { item: 11, proposedSection: 'digestion',        weakMapping: false, concern: null },
  { item: 12, proposedSection: 'digestion',        weakMapping: false, concern: null },
  { item: 24, proposedSection: 'energy_metabolic', weakMapping: false, concern: null },
  { item: 25, proposedSection: 'energy_metabolic', weakMapping: false, concern: null },
  { item: 36, proposedSection: 'digestion',        weakMapping: false, concern: null },
  { item: 37, proposedSection: 'digestion',        weakMapping: false, concern: null },
] as const

export function draftMappingFor(item: number) {
  return DRAFT_MAPPINGS.find((m) => m.item === item)
}

/** The three rules wired with reviewed system-answer link reasoning. */
export const WIRED_WITH_REVIEWED_LINKS: readonly number[] = [7, 9, 26]

/**
 * A rule's status.
 *
 * The universal safety layer is what moves the 24 previously unreachable rules
 * to implemented: they are now asked independently of body system, with
 * approved wording and approved notices, and 40 tests cover that path. Their
 * PLACEMENT is NI's proposal — recorded in UNIVERSAL_SAFETY_SOURCE as such —
 * but the rule is genuinely reachable, which it was not before.
 */
export function statusOf(item: number): Annex1Status {
  if (WIRED_WITH_REVIEWED_LINKS.includes(item)) return 'implemented_and_verified'
  if (UNIVERSAL_SAFETY_ITEMS.includes(item)) return 'implemented_and_verified'
  if (draftMappingFor(item)) return 'awaiting_validation'
  return 'approved_source_only'
}

export function reachabilityIn(item: number, surface: SafetySurface): Reachability {
  if (!isSurfaceIntegrated(surface)) return 'surface_not_integrated'
  if (UNIVERSAL_SAFETY_ITEMS.includes(item)) {
    const condition = conditionStateFor(item, { surface })
    return condition === 'applies' ? 'reachable' : 'condition_not_established'
  }
  // The three wired rules live in the pilot's own sections, which the initial
  // health form and case taking both present.
  if (WIRED_WITH_REVIEWED_LINKS.includes(item)) return 'reachable'
  // A draft mapping is not a route until it is confirmed.
  return 'no_route_on_this_surface'
}

export interface Annex1OperationalStatus {
  approvedRules: number
  /** Deliberately NOT a single coverage figure. */
  byStatus: Record<Annex1Status, number[]>
  /** Reachable in the initial health form, the surface that matters now. */
  reachableInHealthForm: number[]
  notReachableInHealthForm: number[]
  draftMappingsAwaitingValidation: number[]
  weakMappingsNotAdopted: number[]
  proposedRoutingNotApplied: number[]
  /** Surfaces with no integration yet, so nothing is reachable on them. */
  surfacesNotIntegrated: SafetySurface[]
}

/**
 * The honest operational position.
 *
 * There is no `coverage: '37/37'` field and there is not meant to be. A caller
 * that wants a headline must choose which claim it is making.
 */
export function summariseAnnex1Operational(): Annex1OperationalStatus {
  const byStatus: Record<Annex1Status, number[]> = {
    approved_source_only: [],
    implemented_and_verified: [],
    awaiting_validation: [],
  }
  for (const r of ANNEX_1_CATALOGUE) byStatus[statusOf(r.item)].push(r.item)

  const items = ANNEX_1_CATALOGUE.map((r) => r.item)
  const reachable = items.filter(
    (i) => reachabilityIn(i, 'initial_health_form') === 'reachable')

  return {
    approvedRules: ANNEX_1_CATALOGUE.length,
    byStatus,
    reachableInHealthForm: reachable,
    notReachableInHealthForm: items.filter((i) => !reachable.includes(i)),
    draftMappingsAwaitingValidation: DRAFT_MAPPINGS.map((m) => m.item),
    weakMappingsNotAdopted: DRAFT_MAPPINGS.filter((m) => m.weakMapping).map((m) => m.item),
    proposedRoutingNotApplied: PROPOSED_ROUTING.filter((r) => !r.applied).map((r) => r.item),
    surfacesNotIntegrated: SAFETY_SURFACES.filter((s) => !isSurfaceIntegrated(s)),
  }
}

/** Only the decisions a practitioner genuinely has to make. */
export interface UnresolvedClinicalDecision {
  kind: 'section_mapping' | 'conditional_routing'
  item: number
  question: string
  niProposal: string
  niConfidence: 'low' | 'ordinary'
  /** What happens if it is simply left as it is. */
  consequenceOfDeferral: string
}

/**
 * The validation pack's content, as data.
 *
 * Deliberately short. It does NOT include the 24 rules the universal layer now
 * reaches, because they are reachable and nothing is blocked on a decision;
 * and it does NOT ask anybody to re-approve wording that closed on
 * 3 October 2026.
 */
export function unresolvedClinicalDecisions(): UnresolvedClinicalDecision[] {
  const out: UnresolvedClinicalDecision[] = []
  for (const m of DRAFT_MAPPINGS) {
    out.push({
      kind: 'section_mapping',
      item: m.item,
      question: `Does Annex 1 item ${m.item} belong in the ${m.proposedSection} section?`,
      niProposal: m.proposedSection,
      niConfidence: m.weakMapping ? 'low' : 'ordinary',
      consequenceOfDeferral: m.weakMapping
        ? 'The rule stays reachable only through the universal safety block, which is ' +
          'the safer of the two until this is settled.'
        : 'The rule stays unasked in its own body-system section. No safety gap, because ' +
          'it is not one of the unreachable rules.',
    })
  }
  for (const r of PROPOSED_ROUTING) {
    out.push({
      kind: 'conditional_routing',
      item: r.item,
      question: `Should Annex 1 item ${r.item} be ${r.proposal}?`,
      niProposal: r.proposal,
      niConfidence: 'low',
      consequenceOfDeferral:
        'The question is asked of everyone, which over-asks but never under-asks.',
    })
  }
  return out
}

export const ANNEX_1_STATUS_NOTE = {
  /** Why there is no single coverage number here. */
  noSingleCoverageFigure:
    'all 37 rules exist in the repository; that is not the same as a client being asked ' +
    'and a practitioner seeing the answer, so the statuses are reported separately',
  weakMappingsDeliberatelyNotAdopted: true,
  approvedWordingNotReopened: true,
  validationPack: 'docs/clinical/annex1-link-validation-pack.md',
} as const
