// ─── packages/db/src/cockpit/annex1Coverage.ts ──────────────────────────────
// CAN THE INTAKE ACTUALLY ASK THIS? — Annex 1 against the pilot's real scope.
//
// ── THE FINDING THIS FILE EXISTS TO MEASURE ─────────────────────────────────
//
// annex1Catalogue.ts established that 34 of the 37 approved red-flag rules
// carry wording and no link. The obvious reading is that somebody simply has
// not done the wiring yet. That reading is wrong, and the difference matters.
//
// The pilot has THREE sections — digestion, energy_metabolic, sleep. Annex 1
// is organised by NINE body systems. So for most rules there is no section to
// wire them TO. Not an unfinished mapping: no place in the intake where the
// question could be asked at all.
//
// 3 rules are wired. 10 fall inside the pilot's three sections and could be
// wired once their links are reviewed. 24 have no section in the intake.
//
// Among those 24 are rules whose notice must be shown AT THE POINT OF
// ANSWER — chest pain spreading to the arm or jaw, a fit, sudden loss of
// vision, back pain with new bladder or bowel difficulty, thoughts of ending
// one's life. An NI intake as currently scoped would never put a client in a
// position to answer them, because Resp, CV, Nervous, MSK, Repro, Skin and
// Immune have no section.
//
// That is a scope question, not an engineering one, and it belongs in front of
// the Founder before any client journey is called complete. It is measured
// here rather than asserted in a document so the number moves on its own when
// intake scope grows, and so a test fails if anyone reports it as better than
// it is.
//
// ── CLASSIFICATION: NEWLY PROPOSED, REQUIRES PRACTITIONER VALIDATION ────────
//
// Unlike annex1Catalogue.ts, the `proposedSections` column here is NOT
// validated content. Annex 1 names its own streams ("GIT: Diarrhoea",
// "Nervous: Headache") and those are reproduced verbatim in `annexStreams`.
// Mapping a stream onto a PILOT SECTION ID is NI's own translation — the same
// distinction annex1.ts already draws between `askedOnceIn` and
// `pilotSections`, which it calls "an explicit translation, not a synonym
// rule".
//
// So every proposal is written out per rule for a practitioner to read, rather
// than computed by a pattern at run time. The validation pack at
// docs/clinical/annex1-link-validation-pack.md is the reviewable form.
//
// Nothing here wires anything, changes any question's routing, or makes a rule
// reachable. Proposing a section is not the same as authoring the
// system-answer link reasoning, which stays per-rule clinical work.

import { PILOT_SECTION_IDS } from './pilot'
import { ANNEX_1_CATALOGUE, annexCatalogueItem, type Annex1Rule } from './annex1Catalogue'

/** Whether the intake could ask a rule at all, and if so whether it does. */
export type AnnexReach =
  /** Linked, with reviewed system-answer reasoning in annex1.ts. */
  | 'wired'
  /** Inside the pilot's sections; needs link review, not new scope. */
  | 'in_scope_not_wired'
  /** No section in the intake covers it. Needs scope, not wiring. */
  | 'no_section_in_intake'

export interface Annex1ReachRow {
  item: number
  /** Annex 1's own stream names, VERBATIM. Validated content. */
  annexStreams: string
  /** NI's proposed pilot sections. NEWLY PROPOSED — not validated. */
  proposedSections: readonly string[]
  reach: AnnexReach
}

export const ANNEX_1_REACH: readonly Annex1ReachRow[] = [
  {
    item: 1,
    annexStreams: 'CV: Chest pain',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 2,
    annexStreams: 'Resp: Asthma; SOB · CV: SOB · GIT: Food reactions · Immune: Allergies',
    proposedSections: ['digestion'],
    reach: 'in_scope_not_wired',
  },
  {
    item: 3,
    annexStreams: 'Resp: Asthma; SOB · CV: SOB',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 4,
    annexStreams: 'GIT: Food reactions · Immune: Allergies; Urticaria; Lymphatic',
    proposedSections: ['digestion'],
    reach: 'in_scope_not_wired',
  },
  {
    item: 5,
    annexStreams: 'Resp: Mucus/sputum; Persistent cough',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 6,
    annexStreams: 'Resp: Persistent cough; Bronchitis',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 7,
    annexStreams: 'GIT: Diarrhoea; Mucus/blood; Frequency/stool',
    proposedSections: ['digestion'],
    reach: 'wired',
  },
  {
    item: 8,
    annexStreams: 'GIT: Frequency/stool; Mucus/blood',
    proposedSections: ['digestion'],
    reach: 'in_scope_not_wired',
  },
  {
    item: 9,
    annexStreams: 'GIT: Diarrhoea; Nausea/vomiting; Mucus/blood',
    proposedSections: ['digestion'],
    reach: 'wired',
  },
  {
    item: 10,
    annexStreams: '(new — add to GIT)',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 11,
    annexStreams: 'GIT: Abdominal pain',
    proposedSections: ['digestion'],
    reach: 'in_scope_not_wired',
  },
  {
    item: 12,
    annexStreams: 'GIT: Reflux · Endocrine: Goitre',
    proposedSections: ['digestion', 'energy_metabolic'],
    reach: 'in_scope_not_wired',
  },
  {
    item: 13,
    annexStreams: 'Nervous: Eye/temple pain; Visual disturbance',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 14,
    annexStreams: 'Nervous: Headache',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 15,
    annexStreams: 'Nervous: Headache',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 16,
    annexStreams: 'Nervous: Headache; Visual disturbance',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 17,
    annexStreams: 'Nervous: Visual disturbance',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 18,
    annexStreams: 'Nervous: Fainting; Fits · CV: Fainting',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 19,
    annexStreams: 'Nervous: Fits',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 20,
    annexStreams: 'Nervous: Weakness',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 21,
    annexStreams: 'CV: Oedema / calf symptoms',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 22,
    annexStreams: 'MSK: Back / neck pain',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 23,
    annexStreams: 'MSK: Bone pain',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 24,
    annexStreams: 'Urinary: Haematuria',
    proposedSections: ['energy_metabolic'],
    reach: 'in_scope_not_wired',
  },
  {
    item: 25,
    annexStreams: 'Endocrine: Frequent urination; Thirst; Fatigue · Urinary: Frequency',
    proposedSections: ['energy_metabolic'],
    reach: 'in_scope_not_wired',
  },
  {
    item: 26,
    annexStreams: 'Endocrine: Weight; Fatigue; Frequent urination',
    proposedSections: ['energy_metabolic'],
    reach: 'wired',
  },
  {
    item: 27,
    annexStreams: 'Repro: Pregnancy history',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 28,
    annexStreams: 'Repro: Female cycle / menses',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 29,
    annexStreams: 'Repro: Menopause',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 30,
    annexStreams: 'Skin: Changing lesion',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 31,
    annexStreams: 'Immune: Lymphatic congestion',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 32,
    annexStreams: 'Immune: Frequent infections · Sleep',
    proposedSections: ['sleep'],
    reach: 'in_scope_not_wired',
  },
  {
    item: 33,
    annexStreams: 'Nervous: Mood / emotions; Depression',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 34,
    annexStreams: 'Nervous: Mood / emotions; Depression',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 35,
    annexStreams: 'Nervous: Mood / emotions',
    proposedSections: [],
    reach: 'no_section_in_intake',
  },
  {
    item: 36,
    annexStreams: 'GIT: Diarrhoea; Nausea/vomiting',
    proposedSections: ['digestion'],
    reach: 'in_scope_not_wired',
  },
  {
    item: 37,
    annexStreams: 'Food chapter',
    proposedSections: ['digestion'],
    reach: 'in_scope_not_wired',
  },
] as const

export const ANNEX_1_REACH_CLASSIFICATION = {
  streams: 'previously_clinically_validated',
  proposedSections: 'newly_proposed_requires_validation',
  validationPack: 'docs/clinical/annex1-link-validation-pack.md',
} as const

export function reachOf(item: number): AnnexReach | undefined {
  return ANNEX_1_REACH.find((r) => r.item === item)?.reach
}

export function rulesByReach(reach: AnnexReach): Annex1Rule[] {
  return ANNEX_1_REACH
    .filter((r) => r.reach === reach)
    .map((r) => annexCatalogueItem(r.item))
    .filter((r): r is Annex1Rule => r !== undefined)
}

/** Rules the intake cannot ask AND whose notice is due at the point of answer.
 *  The sharpest form of the gap: these are the acute presentations. */
export function unreachableImmediateNoticeRules(): Annex1Rule[] {
  return rulesByReach('no_section_in_intake').filter((r) => r.noticeWhen === 'NOW')
}

export interface Annex1ReachSummary {
  total: number
  wired: number
  inScopeNotWired: number
  noSectionInIntake: number
  /** Of the unreachable, how many are acute. */
  unreachableImmediateNotice: number
  /** Pilot sections that exist, against Annex 1's body systems. */
  pilotSections: number
  annexBodySystems: number
}

export function summariseAnnex1Reach(): Annex1ReachSummary {
  return {
    total: ANNEX_1_REACH.length,
    wired: rulesByReach('wired').length,
    inScopeNotWired: rulesByReach('in_scope_not_wired').length,
    noSectionInIntake: rulesByReach('no_section_in_intake').length,
    unreachableImmediateNotice: unreachableImmediateNoticeRules().length,
    pilotSections: PILOT_SECTION_IDS.length,
    annexBodySystems: new Set(ANNEX_1_CATALOGUE.map((r) => r.bodySystem)).size,
  }
}
