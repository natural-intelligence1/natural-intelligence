// ─── packages/db/src/cockpit/annex2Guidance.ts ──────────────────────────────
// ANNEX 2 — NI case-taking guidance, question by question.
//
//   NI Intake V4 — Clinical Validation Reply, 3 October 2026, Annex 2
//   Clinical validation: CLOSED — APPROVED WITH AMENDMENTS
//
// ── WHY THIS FILE EXISTS ────────────────────────────────────────────────────
//
// guidance.ts builds the practitioner's left pane and is good at it: it is
// structurally incapable of writing to the clinical record, it caps its own
// length, and it never says what an answer means. What it did not have was
// any approved CONTENT. It assembles its panel from digging edges and the
// call sheet, and holds no guidance text of its own — so "how to ask" had
// nothing authoritative to draw on.
//
// This is that content. 35 approved rows across 23 areas of the consultation,
// from pre-consultation through to the Plan.
//
// ── CLASSIFICATION: PREVIOUSLY CLINICALLY VALIDATED CONTENT ─────────────────
//
// Faithfully extracted, not authored here and not re-worded. The source is
// explicit that this is NI's own material: "Practitioner and intake guidance
// expressed as NI best practice ... No third-party form wording or structure
// is used." Extraction was a mechanical parse of the approved table, column by
// column.
//
// `incorporateAs` is the source's own column, and it is the useful one: it
// says where each piece of guidance LANDS — client intake, the practitioner
// Call Sheet, de-duplication, or the Synopsis. It is reproduced as a string
// rather than mapped onto an enum of NI surfaces, because several values name
// surfaces that do not exist yet and inventing the mapping would be exactly
// the kind of unvalidated assertion this work is meant to avoid.
//
// ── WHAT THIS FILE DOES NOT DO ──────────────────────────────────────────────
//
// It wires nothing. No panel reads it yet, no question is re-ordered by it,
// and no branching decision consults it. It is approved guidance made
// available to the code for the first time; connecting it to the Cockpit's
// panes is the next step and a reviewable one on its own.
//
// It asserts no clinical rule. Guidance is phrasing and coverage help. It does
// not say what an answer means, how likely anything is, or what to do — which
// is the same boundary guidance.ts already holds.

export const ANNEX_2_SOURCE = {
  document: 'NI Intake V4 — Clinical Validation Reply',
  date: '2026-10-03',
  annex: 'Annex 2',
  validationStatus: 'CLOSED — APPROVED WITH AMENDMENTS',
  classification: 'previously_clinically_validated',
  extraction: 'mechanical parse of the approved Annex 2 table; wording verbatim',
  /** Nothing consumes this yet, and the file says so rather than implying
   *  the guidance is already reaching a practitioner. */
  wiringStatus: 'available_not_yet_wired',
} as const

export interface Annex2Guidance {
  /** The area of the consultation, as Annex 2 names it. */
  area: string
  /** The question or field the guidance is about. */
  field: string
  /** The approved guidance, verbatim. */
  guidance: string
  /** Where it lands in NI, in the source's own words. */
  incorporateAs: string
}

export const ANNEX_2_GUIDANCE: readonly Annex2Guidance[] = [
  {
    area: 'Pre-consultation',
    field: 'Whole intake',
    guidance: 'Send before the consultation; client completes it in their own time; save and return',
    incorporateAs: 'Client intake with progress saving',
  },
  {
    area: 'Medicines',
    field: 'Name / dose / frequency',
    guidance: 'Full product name and strength; set frequency options (daily, weekly, several times a day, as needed)',
    incorporateAs: 'Structured fields',
  },
  {
    area: 'Medicines',
    field: 'Side effects',
    guidance: 'Ask about side effects the client has noticed',
    incorporateAs: 'Optional free text',
  },
  {
    area: 'Medicines',
    field: 'Hormones in any form',
    guidance: 'Include contraception and HRT given as patches, gels, implants, coils or injections, which clients often don’t count as medication',
    incorporateAs: 'Explicit prompt list',
  },
  {
    area: 'Supplements',
    field: 'Type / strength / source',
    guidance: 'Capsules, powders, tinctures, teas, drops, sprays, topicals; strength; who recommended it (self / another practitioner / GP)',
    incorporateAs: 'Picklists',
  },
  {
    area: 'Family history',
    field: 'All',
    guidance: 'Encourage the client to ask relatives; take time over it at home',
    incorporateAs: 'Helper text',
  },
  {
    area: 'Tests',
    field: 'Recent results',
    guidance: 'Last 6 months, with date and result; related diagnoses',
    incorporateAs: 'Structured entry + upload',
  },
  {
    area: 'Consultation',
    field: 'Opening',
    guidance: 'Start with an open question about what the client wants help with, then ask whether there is anything else',
    incorporateAs: 'Call Sheet opening',
  },
  {
    area: 'Consultation',
    field: 'Each concern',
    guidance: 'Onset and context, duration, perceived causes, location, character, previous diagnosis/treatment, what makes it better or worse, progression, associated symptoms. Use as a checklist; keep the conversation natural',
    incorporateAs: 'Generic L3 set + Call Sheet',
  },
  {
    area: 'Consultation',
    field: 'Location',
    guidance: 'Ask the client to show where',
    incorporateAs: 'Practitioner prompt',
  },
  {
    area: 'History',
    field: 'Early life',
    guidance: 'Birth and delivery; early feeding; infections and antibiotics; vaccinations and any reactions; childhood illnesses, diagnoses and medicines',
    incorporateAs: 'Client history block with “not sure”',
  },
  {
    area: 'History',
    field: 'Age 50+',
    guidance: 'Hospital admissions, operations, major diagnoses, long-term medicines and their effects, recent vaccine reactions',
    incorporateAs: 'Age-conditional block',
  },
  {
    area: 'Systems review',
    field: 'All',
    guidance: 'Screen every system, not only the one linked to the main concern',
    incorporateAs: 'L1 screen for all clients',
  },
  {
    area: 'Systems review',
    field: 'All',
    guidance: 'Never ask the same question twice across systems',
    incorporateAs: 'De-duplication',
  },
  {
    area: 'Digestion',
    field: 'Intro',
    guidance: 'Explain briefly why digestion questions matter, to put the client at ease',
    incorporateAs: 'Stream intro copy',
  },
  {
    area: 'Digestion',
    field: 'Breath / wind / bloating',
    guidance: 'When it happens and the food link',
    incorporateAs: 'Timing + food fields',
  },
  {
    area: 'Digestion',
    field: 'Stool',
    guidance: 'Picture-based stool-form scale',
    incorporateAs: 'Image in question',
  },
  {
    area: 'Digestion',
    field: 'Blood / mucus',
    guidance: 'Treat as a red flag: frequency, first noticed, GP seen, tests, pain',
    incorporateAs: 'Red-flag follow-up fields (CV02)',
  },
  {
    area: 'Nervous',
    field: 'Memory / concentration',
    guidance: 'Change over the last 3 months or since onset',
    incorporateAs: 'Time window',
  },
  {
    area: 'Sleep',
    field: 'All',
    guidance: 'Bed and wake times, regularity, night waking (when and why), how rested on waking, daytime sleepiness, snoring',
    incorporateAs: 'Client fields; time-of-day interpretation is practitioner-only',
  },
  {
    area: 'Stress',
    field: 'All',
    guidance: 'Sources, 0–10 load, physical effects, coping and unwinding, support',
    incorporateAs: 'Client + practitioner',
  },
  {
    area: 'Endocrine',
    field: 'Energy',
    guidance: 'Energy on waking and dips through the day',
    incorporateAs: 'Time-of-day picker',
  },
  {
    area: 'Endocrine',
    field: 'Neck swelling',
    guidance: 'Ask only when thyroid-type symptoms are present; explain the term',
    incorporateAs: 'Conditional',
  },
  {
    area: 'Reproductive',
    field: 'Cycle',
    guidance: 'The client’s usual pattern, flow and products on the heaviest days, clots, changes',
    incorporateAs: 'Client L3 (CV12)',
  },
  {
    area: 'Reproductive',
    field: 'STIs',
    guidance: 'Practitioner asks sensitively and neutrally',
    incorporateAs: 'Practitioner-only',
  },
  {
    area: 'Immune',
    field: 'All',
    guidance: 'Ask what happens, rather than asking about labels',
    incorporateAs: 'Describe-what-happens wording',
  },
  {
    area: 'Urinary / CV',
    field: 'All',
    guidance: 'Plain wording about change from usual; swelling = fluid retention',
    incorporateAs: 'Plain wording',
  },
  {
    area: 'Skin',
    field: 'Products',
    guidance: 'Skincare / cosmetic products used',
    incorporateAs: 'Free text',
  },
  {
    area: 'Diet',
    field: 'Diary + habits',
    guidance: 'A short diary is a snapshot; also ask about usual patterns, food groups, fluids, eating speed, eating on the go or when stressed',
    incorporateAs: 'Client habitual questions + Call Sheet',
  },
  {
    area: 'Diet',
    field: 'Food environment',
    guidance: 'Cooking confidence, time, budget, shopping, freezer space, kitchen equipment, practical limits',
    incorporateAs: 'Client questions',
  },
  {
    area: 'Lifestyle',
    field: 'Dental',
    guidance: 'Dental fillings (including amalgam)',
    incorporateAs: 'Client question',
  },
  {
    area: 'Observation',
    field: 'Where appropriate',
    guidance: 'Body-shape distribution, nails, skin, tongue',
    incorporateAs: 'Practitioner-only',
  },
  {
    area: 'Synopsis',
    field: 'All',
    guidance: 'Facts only, no interpretation (Section D order)',
    incorporateAs: 'Synopsis V2',
  },
  {
    area: 'Analysis',
    field: 'Red flags / interactions',
    guidance: 'Confirm red-flag review outcome and any GP letter; check medicine–nutrient–herb interactions',
    incorporateAs: 'Practitioner action fields',
  },
  {
    area: 'Plan',
    field: 'All',
    guidance: 'SMART recommendations with frequency and duration; client ID and date on every plan; review interval',
    incorporateAs: 'Plan template (CV16)',
  },
] as const

/** The areas Annex 2 covers, in source order — pre-consultation to Plan. */
export const ANNEX_2_AREAS: readonly string[] =
  [...new Set(ANNEX_2_GUIDANCE.map((g) => g.area))]

export function guidanceForArea(area: string): Annex2Guidance[] {
  return ANNEX_2_GUIDANCE.filter((g) => g.area === area)
}

/** Guidance whose destination mentions a given surface, matched on the
 *  source's own wording. A substring match on purpose: the column is prose,
 *  and pretending otherwise would mean inventing a taxonomy for it. */
export function guidanceLandingIn(surface: string): Annex2Guidance[] {
  const needle = surface.toLowerCase()
  return ANNEX_2_GUIDANCE.filter((g) => g.incorporateAs.toLowerCase().includes(needle))
}

export interface Annex2Summary {
  rows: number
  areas: number
  /** True while no NI surface reads this content. */
  unwired: boolean
}

export function summariseAnnex2(): Annex2Summary {
  return {
    rows: ANNEX_2_GUIDANCE.length,
    areas: ANNEX_2_AREAS.length,
    unwired: ANNEX_2_SOURCE.wiringStatus === 'available_not_yet_wired',
  }
}
