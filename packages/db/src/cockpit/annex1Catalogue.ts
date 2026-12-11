// ─── packages/db/src/cockpit/annex1Catalogue.ts ─────────────────────────────
// ANNEX 1 IN FULL — all 37 approved red-flag rules.
//
//   NI Intake V4 — Clinical Validation Reply, 3 October 2026, Annex 1
//   Clinical validation: CLOSED — APPROVED WITH AMENDMENTS
//
// ── WHY THIS FILE EXISTS ────────────────────────────────────────────────────
//
// annex1.ts has carried this note since the pilot:
//
//     37 approved NI-authored red-flag rules; three supplied for this pilot.
//
// Three. Rules 7, 9 and 26. The other THIRTY-FOUR approved rules — chest pain
// spreading to the arm, sudden breathlessness, blue lips, airway swelling,
// thunderclap headache, meningitis signs, suicidal thoughts, bleeding after
// the menopause — existed only in a document on a shared drive. Not in the
// code, not in a test, not reachable by any surface.
//
// safetyLinks.ts says the right thing about this: "losing a safety signal is
// worse than carrying an unlabelled one". The signals were not being carried
// at all, because nothing had ever read them in.
//
// ── CLASSIFICATION: PREVIOUSLY CLINICALLY VALIDATED CONTENT ─────────────────
//
// Every field below is FAITHFULLY EXTRACTED from the approved Annex 1 table.
// Nothing here is a newly proposed mapping, an inferred threshold or a
// re-worded question. The source states plainly: "Client wording is approved
// as written." It is reproduced as written.
//
// The extraction was mechanical — the document's own table parsed column by
// column, not retyped — and then CHECKED against the three rules that were
// already in annex1.ts by hand. Rule 7's client question matches that
// independently-entered copy character for character, and the notice timing of
// all three agrees. A test in annex1Catalogue.test.ts holds that agreement so
// the two cannot drift.
//
// ── WHAT THIS FILE DOES NOT DO ──────────────────────────────────────────────
//
// It does not replace ANNEX_1_PILOT_RULES. Those three rules carry authored
// system-answer link reasoning — which existing multi-select may satisfy a
// fact, which may only establish relevance, and why absence can never satisfy
// a NO — and that reasoning was clinically reviewed per rule. It is not
// derivable from the catalogue and is not regenerated here.
//
// So: this is the complete WORDING authority. annex1.ts remains the authority
// on how a rule links to the existing intake. The 34 rules without link
// reasoning are present and quotable but NOT yet wired to any question, and
// linkStatus says so for every rule rather than leaving it to be assumed.
//
// It also asserts no clinical inference. A rule says what enters human review.
// It does not diagnose, rank or score, and a YES means a named human looks —
// never that NI has concluded anything.

/** Provenance for the whole catalogue. One source, stated once. */
export const ANNEX_1_CATALOGUE_SOURCE = {
  document: 'NI Intake V4 — Clinical Validation Reply',
  date: '2026-10-03',
  annex: 'Annex 1',
  validationStatus: 'CLOSED — APPROVED WITH AMENDMENTS',
  approvedRuleCount: 37,
  /** How this content got here, so nobody has to guess later. */
  extraction: 'mechanical parse of the approved Annex 1 table; wording verbatim',
  classification: 'previously_clinically_validated',
  /** The rules that additionally carry reviewed system-answer link reasoning
   *  in annex1.ts. Every other rule is wording-only for now. */
  rulesWithAuthoredLinks: [7, 9, 26],
} as const

/** When the fixed CV06 notice is shown (CV07). NOW = at the point of answer,
 *  for acute presentations; END = at the end of the intake. */
export type AnnexNoticeWhen = 'NOW' | 'END'

/** Whether a rule is wired to the intake, or only carries approved wording.
 *  Explicit, because "present in the catalogue" and "actually asked" are
 *  different things and a safety surface must not conflate them. */
export type AnnexLinkStatus = 'authored_links' | 'wording_only_not_yet_wired'

export interface Annex1Rule {
  /** Annex 1's own item number, 1–37. The stable clinical identifier. */
  item: number
  bodySystem: string
  /** The red flag in NI's wording. */
  redFlag: string
  /** The answer that enters named human review. Verbatim; NOT parsed into a
   *  machine-evaluable predicate, because several are clinical judgements
   *  ("Yes (sudden)", "Unintentional + >= 5% or noticeable") and turning those
   *  into code would be inventing a threshold the validation did not approve. */
  entersReviewWhen: string
  /** The approved client-facing question, as written. */
  clientQuestion: string
  /** The DQ rows where the same question appears — the ask-once linkage. */
  askedOnceIn: string
  noticeWhen: AnnexNoticeWhen
  /** The CV06 notice variant letter where the source names one. */
  noticeVariant: string | null
}

export const ANNEX_1_CATALOGUE: readonly Annex1Rule[] = [
  {
    item: 1,
    bodySystem: 'Heart & breathing',
    redFlag: 'Chest pain or pressure spreading to the arm, jaw or neck',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have you had chest pain or tightness that spreads into your arm, jaw or neck?',
    askedOnceIn: 'CV: Chest pain',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 2,
    bodySystem: 'Heart & breathing',
    redFlag: 'Sudden shortness of breath',
    entersReviewWhen: 'Yes (sudden)',
    clientQuestion: 'Have you suddenly become short of breath?',
    askedOnceIn: 'Resp: Asthma; SOB · CV: SOB · GIT: Food reactions · Immune: Allergies',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 3,
    bodySystem: 'Heart & breathing',
    redFlag: 'Blue or grey lips',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have your lips turned blue or grey?',
    askedOnceIn: 'Resp: Asthma; SOB · CV: SOB',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 4,
    bodySystem: 'Heart & breathing',
    redFlag: 'Swelling of the face, lips, tongue or throat',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have you had sudden swelling of your face, lips, tongue or throat?',
    askedOnceIn: 'GIT: Food reactions · Immune: Allergies; Urticaria; Lymphatic',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 5,
    bodySystem: 'Heart & breathing',
    redFlag: 'Coughing up blood',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have you coughed up blood?',
    askedOnceIn: 'Resp: Mucus/sputum; Persistent cough',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 6,
    bodySystem: 'Heart & breathing',
    redFlag: 'Cough lasting more than 3 weeks',
    entersReviewWhen: 'Yes + > 3 weeks',
    clientQuestion: 'Have you had a cough for more than 3 weeks?',
    askedOnceIn: 'Resp: Persistent cough; Bronchitis',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 7,
    bodySystem: 'Digestion',
    redFlag: 'Any rectal bleeding (adult)',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have you noticed blood in or on your stools, or when you wipe?',
    askedOnceIn: 'GIT: Diarrhoea; Mucus/blood; Frequency/stool',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 8,
    bodySystem: 'Digestion',
    redFlag: 'Change in bowel habit for 3 weeks or more, especially with bleeding',
    entersReviewWhen: 'Change ≥ 3 weeks (review); with bleeding = combined flag',
    clientQuestion: 'Have your bowel habits changed for 3 weeks or more?',
    askedOnceIn: 'GIT: Frequency/stool; Mucus/blood',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 9,
    bodySystem: 'Digestion',
    redFlag: 'Black, tarry stools; vomiting blood or coffee-ground material',
    entersReviewWhen: 'Yes to either',
    clientQuestion: 'Have your stools been black and sticky like tar, or have you vomited blood or something like coffee grounds?',
    askedOnceIn: 'GIT: Diarrhoea; Nausea/vomiting; Mucus/blood',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 10,
    bodySystem: 'Digestion',
    redFlag: 'Yellowing of the skin or whites of the eyes',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have you noticed yellowing of your skin or the whites of your eyes?',
    askedOnceIn: '(new — add to GIT)',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 11,
    bodySystem: 'Digestion',
    redFlag: 'Sudden, severe abdominal pain with no clear cause',
    entersReviewWhen: 'Yes (severe = ≥ 7/10)',
    clientQuestion: 'Have you had sudden, severe stomach pain with no clear reason?',
    askedOnceIn: 'GIT: Abdominal pain',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 12,
    bodySystem: 'Digestion',
    redFlag: 'Difficulty or pain swallowing',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Do food or drink get stuck, or does it hurt to swallow?',
    askedOnceIn: 'GIT: Reflux · Endocrine: Goitre',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 13,
    bodySystem: 'Head & nerves',
    redFlag: 'Temple or eye pain with scalp tenderness, age 50+',
    entersReviewWhen: 'Yes + age ≥ 50',
    clientQuestion: 'Do you have pain in your temple or around your eye, with the scalp tender to touch?',
    askedOnceIn: 'Nervous: Eye/temple pain; Visual disturbance',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 14,
    bodySystem: 'Head & nerves',
    redFlag: 'Sudden, explosive headache — the worst ever',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have you had a sudden, explosive headache, worse than any before?',
    askedOnceIn: 'Nervous: Headache',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 15,
    bodySystem: 'Head & nerves',
    redFlag: 'Headache with fever and stiff neck, ± a rash that doesn’t fade',
    entersReviewWhen: 'Headache + fever + stiff neck (rash optional)',
    clientQuestion: 'Along with a headache, have you had a fever and a stiff neck, or a rash that doesn’t fade when pressed?',
    askedOnceIn: 'Nervous: Headache',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 16,
    bodySystem: 'Head & nerves',
    redFlag: 'Headaches getting worse, worst on waking or on movement / straining; or with pupil or vision change, or vomiting without nausea',
    entersReviewWhen: 'Any part',
    clientQuestion: 'Are your headaches getting worse, worst when you wake, or worse when you move or strain? Have you had double or narrowed vision, one pupil bigger than the other, or vomiting without feeling sick?',
    askedOnceIn: 'Nervous: Headache; Visual disturbance',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 17,
    bodySystem: 'Head & nerves',
    redFlag: 'Sudden loss of vision',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have you suddenly lost some or all of your sight?',
    askedOnceIn: 'Nervous: Visual disturbance',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 18,
    bodySystem: 'Head & nerves',
    redFlag: 'Blackout / loss of consciousness',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have you blacked out or lost consciousness?',
    askedOnceIn: 'Nervous: Fainting; Fits · CV: Fainting',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 19,
    bodySystem: 'Head & nerves',
    redFlag: 'Fit or seizure',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have you had a fit or seizure?',
    askedOnceIn: 'Nervous: Fits',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 20,
    bodySystem: 'Head & nerves',
    redFlag: 'Sudden weakness or loss of control in a limb or one side',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have you suddenly lost strength or control in an arm, leg or one side of your body?',
    askedOnceIn: 'Nervous: Weakness',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 21,
    bodySystem: 'Muscles & bones',
    redFlag: 'Calf pain with tenderness, swelling and warmth',
    entersReviewWhen: 'All present',
    clientQuestion: 'Do you have pain in one calf, with the area tender, swollen and warm?',
    askedOnceIn: 'CV: Oedema / calf symptoms',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 22,
    bodySystem: 'Muscles & bones',
    redFlag: 'Back pain with new bladder/bowel difficulty, numbness around the bottom, or symptoms in both legs',
    entersReviewWhen: 'Back pain + any one',
    clientQuestion: 'Do you have back pain with new trouble passing urine or opening your bowels, numbness around your bottom, or pain, numbness or weakness in both legs?',
    askedOnceIn: 'MSK: Back / neck pain',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 23,
    bodySystem: 'Muscles & bones',
    redFlag: 'Severe, constant bone pain or pain that wakes you at night',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Do you have bone pain that doesn’t ease with rest, or that wakes you at night?',
    askedOnceIn: 'MSK: Bone pain',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 24,
    bodySystem: 'Urinary & metabolic',
    redFlag: 'Blood in the urine',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have you noticed any blood in your urine?',
    askedOnceIn: 'Urinary: Haematuria',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 25,
    bodySystem: 'Urinary & metabolic',
    redFlag: 'Passing much more urine plus much more thirst',
    entersReviewWhen: 'Both present',
    clientQuestion: 'Are you passing urine much more often than usual? / Are you much more thirsty than usual?',
    askedOnceIn: 'Endocrine: Frequent urination; Thirst; Fatigue · Urinary: Frequency',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 26,
    bodySystem: 'Urinary & metabolic',
    redFlag: 'Unexplained weight loss (≥ 5% over 6–12 months)',
    entersReviewWhen: 'Unintentional + ≥ 5% or noticeable',
    clientQuestion: 'Have you lost weight without trying? How much, and over how long?',
    askedOnceIn: 'Endocrine: Weight; Fatigue; Frequent urination',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 27,
    bodySystem: 'Women’s health',
    redFlag: 'Bleeding in pregnancy, or after a missed period, with pain',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Are you pregnant, or have you missed a period, and had bleeding from the vagina with pain?',
    askedOnceIn: 'Repro: Pregnancy history',
    noticeWhen: 'NOW',
    noticeVariant: null,
  },
  {
    item: 28,
    bodySystem: 'Women’s health',
    redFlag: 'Bleeding between periods, after sex, or much heavier than usual',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have you had bleeding between periods or after sex, or periods much heavier than your usual?',
    askedOnceIn: 'Repro: Female cycle / menses',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 29,
    bodySystem: 'Women’s health',
    redFlag: 'Any bleeding after the menopause',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have you had any bleeding from the vagina since your periods stopped?',
    askedOnceIn: 'Repro: Menopause',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 30,
    bodySystem: 'Skin & general',
    redFlag: 'A mole or skin patch changing size, shape or colour, or bleeding, itching or painful',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Do you have a mole or patch of skin that is changing, or that bleeds, itches or hurts?',
    askedOnceIn: 'Skin: Changing lesion',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 31,
    bodySystem: 'Skin & general',
    redFlag: 'New, unexplained lump or swelling',
    entersReviewWhen: 'Yes',
    clientQuestion: 'Have you found any new lump or swelling with no clear reason?',
    askedOnceIn: 'Immune: Lymphatic congestion',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 32,
    bodySystem: 'Skin & general',
    redFlag: 'Unexplained fever lasting > 5 days or recurring; drenching night sweats',
    entersReviewWhen: 'Either',
    clientQuestion: 'Have you had a fever with no clear cause for more than 5 days, or that keeps coming back? Do you sweat enough at night to change your nightclothes or bedding?',
    askedOnceIn: 'Immune: Frequent infections · Sleep',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 33,
    bodySystem: 'Mental health',
    redFlag: 'Thoughts of self-harm',
    entersReviewWhen: 'Yes / Not sure',
    clientQuestion: 'Have you had thoughts of harming yourself?',
    askedOnceIn: 'Nervous: Mood / emotions; Depression',
    noticeWhen: 'NOW',
    noticeVariant: 'b',
  },
  {
    item: 34,
    bodySystem: 'Mental health',
    redFlag: 'Thoughts of ending one’s life',
    entersReviewWhen: 'Yes / Not sure',
    clientQuestion: 'Have you had thoughts of ending your life?',
    askedOnceIn: 'Nervous: Mood / emotions; Depression',
    noticeWhen: 'NOW',
    noticeVariant: 'b',
  },
  {
    item: 35,
    bodySystem: 'Mental health',
    redFlag: 'Hearing or seeing things others don’t',
    entersReviewWhen: 'Yes / Not sure',
    clientQuestion: 'Have you been hearing or seeing things that other people don’t?',
    askedOnceIn: 'Nervous: Mood / emotions',
    noticeWhen: 'NOW',
    noticeVariant: 'b',
  },
  {
    item: 36,
    bodySystem: 'Digestion',
    redFlag: 'Persistent diarrhoea (> 7 days) or vomiting (> 2 days)',
    entersReviewWhen: 'Yes + duration',
    clientQuestion: 'Have you had diarrhoea for more than a week, or vomiting for more than 2 days?',
    askedOnceIn: 'GIT: Diarrhoea; Nausea/vomiting',
    noticeWhen: 'END',
    noticeVariant: null,
  },
  {
    item: 37,
    bodySystem: 'Eating',
    redFlag: 'Eating screener: SCOFF ≥ 2, or “I’d rather discuss”',
    entersReviewWhen: 'As stated',
    clientQuestion: '(SCOFF block — CV11)',
    askedOnceIn: 'Food chapter',
    noticeWhen: 'END',
    noticeVariant: 'c',
  },
] as const

/** The body systems Annex 1 organises the catalogue by, in source order. */
export const ANNEX_1_BODY_SYSTEMS: readonly string[] =
  [...new Set(ANNEX_1_CATALOGUE.map((r) => r.bodySystem))]

export function annexCatalogueItem(item: number): Annex1Rule | undefined {
  return ANNEX_1_CATALOGUE.find((r) => r.item === item)
}

export function annexCatalogueForSystem(bodySystem: string): Annex1Rule[] {
  return ANNEX_1_CATALOGUE.filter((r) => r.bodySystem === bodySystem)
}

/** Rules whose notice must be shown at the point of answer. These are the
 *  acute presentations; the list is the source's, not a judgement made here. */
export function immediateNoticeRules(): Annex1Rule[] {
  return ANNEX_1_CATALOGUE.filter((r) => r.noticeWhen === 'NOW')
}

/** Whether a rule carries reviewed link reasoning, or wording only.
 *  Derived from the source record, so adding links means updating one list. */
export function annexLinkStatus(item: number): AnnexLinkStatus {
  return (ANNEX_1_CATALOGUE_SOURCE.rulesWithAuthoredLinks as readonly number[]).includes(item)
    ? 'authored_links'
    : 'wording_only_not_yet_wired'
}

export interface Annex1CoverageSummary {
  approved: number
  present: number
  withAuthoredLinks: number
  wordingOnly: number
  missingItems: number[]
  immediateNotice: number
}

/** The honest coverage position, for the Cockpit and for governance.
 *  Reports the gap rather than hiding it — the same stance governance.ts takes
 *  about the registry's missing lawful basis. */
export function summariseAnnex1Coverage(): Annex1CoverageSummary {
  const present = ANNEX_1_CATALOGUE.map((r) => r.item)
  const missing = Array.from(
    { length: ANNEX_1_CATALOGUE_SOURCE.approvedRuleCount },
    (_, i) => i + 1,
  ).filter((n) => !present.includes(n))
  const linked = ANNEX_1_CATALOGUE.filter((r) => annexLinkStatus(r.item) === 'authored_links')
  return {
    approved: ANNEX_1_CATALOGUE_SOURCE.approvedRuleCount,
    present: present.length,
    withAuthoredLinks: linked.length,
    wordingOnly: present.length - linked.length,
    missingItems: missing,
    immediateNotice: immediateNoticeRules().length,
  }
}
