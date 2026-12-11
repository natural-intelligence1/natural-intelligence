# Annex 1 — practitioner validation pack

**Eleven decisions. All of them are about NI's own placement, none about
clinical wording.** Annex 1's clinical validation closed on 3 October 2026 and
nothing here reopens it.

Generated from the code, so this document cannot drift from what is built.

---

## What changed since the last pack

The previous pack asked you to decide what to do about 24 approved red-flag
rules that the intake could not ask at all, 16 of them needing a notice at the
point of answer. **That is built.** The Universal Clinical Safety Layer asks
them independently of which body system the client picked, with the approved
wording and the approved CV06 notices.

So those 24 are no longer a decision. They are reachable, and 16 of them are
the immediate-notice rules that were the sharpest risk.

## Where the 37 approved rules stand

| Status | Rules |
|---|---|
| Asked today, tests covering the path | **27** |
| Awaiting one of your decisions below | **10** |
| Approved wording with nothing asking it | **0** |

Deliberately not expressed as a single coverage figure: "the wording is in the
repository" and "a client is asked and you see the answer" are different claims.

Three of the six capture surfaces are wired. The other three —
conversational discovery, client observation, longitudinal discovery — are not,
and report themselves as unintegrated rather than appearing covered.

---

## Decision A — three mappings where NI's reading is doubtful

**Start here.** A "no" is the expected answer on all three. They are NOT adopted
today; each rule is reachable through the universal safety block instead, which
is the safer of the two options until you settle it.

### Item 2 — Sudden shortness of breath

> Have you suddenly become short of breath?

- Annex 1 streams: `Resp: Asthma; SOB · CV: SOB · GIT: Food reactions · Immune: Allergies`
- NI proposes: `digestion`
- **Why that is doubtful:** reaches only a client who reports food reactions; breathlessness from any other cause would never be asked. Respiratory and Cardiovascular are absent.

☐ Put it in `digestion`  ☐ Leave it in the universal safety block
☐ Other: ____________________

### Item 4 — Swelling of the face, lips, tongue or throat

> Have you had sudden swelling of your face, lips, tongue or throat?

- Annex 1 streams: `GIT: Food reactions · Immune: Allergies; Urticaria; Lymphatic`
- NI proposes: `digestion`
- **Why that is doubtful:** same as item 2 — airway swelling is not a digestive question.

☐ Put it in `digestion`  ☐ Leave it in the universal safety block
☐ Other: ____________________

### Item 32 — Unexplained fever lasting > 5 days or recurring; drenching night sweats

> Have you had a fever with no clear cause for more than 5 days, or that keeps coming back? Do you sweat enough at night to change your nightclothes or bedding?

- Annex 1 streams: `Immune: Frequent infections · Sleep`
- NI proposes: `sleep`
- **Why that is doubtful:** night sweats sit plausibly in sleep; an unexplained persistent fever does not. Its primary Annex stream is Immune.

☐ Put it in `sleep`  ☐ Leave it in the universal safety block
☐ Other: ____________________

---

## Decision B — seven ordinary section mappings

These sit squarely inside a section the intake already has. Confirming one adds
the question to that body-system stream; none is a safety gap today.

| # | Approved client question | Annex 1 streams | NI proposes | Correct? |
|---|---|---|---|---|
| 8 | Have your bowel habits changed for 3 weeks or more? | GIT: Frequency/stool; Mucus/blood | `digestion` | ☐ yes ☐ no |
| 11 | Have you had sudden, severe stomach pain with no clear reason? | GIT: Abdominal pain | `digestion` | ☐ yes ☐ no |
| 12 | Do food or drink get stuck, or does it hurt to swallow? | GIT: Reflux · Endocrine: Goitre | `digestion` | ☐ yes ☐ no |
| 24 | Have you noticed any blood in your urine? | Urinary: Haematuria | `energy_metabolic` | ☐ yes ☐ no |
| 25 | Are you passing urine much more often than usual? / Are you much more thirsty than usual? | Endocrine: Frequent urination; Thirst; Fatigue · Urinary: Frequency | `energy_metabolic` | ☐ yes ☐ no |
| 36 | Have you had diarrhoea for more than a week, or vomiting for more than 2 days? | GIT: Diarrhoea; Nausea/vomiting | `digestion` | ☐ yes ☐ no |
| 37 | (SCOFF block — CV11) | Food chapter | `digestion` | ☐ yes ☐ no |

Confirming a section does not wire the rule. The system-answer link reasoning —
which existing answer may satisfy the fact, which may only establish relevance,
and why not selecting a chip can never answer NO — is authored per rule
afterwards, the way items 7, 9 and 26 already are.

---

## Decision C — one conditional routing proposal

### Item 13 — Temple or eye pain with scalp tenderness, age 50+

> Do you have pain in your temple or around your eye, with the scalp tender to touch?

- NI proposes: **gate on age 50 or over** — currently **not applied**
- Reasoning: The approved red flag reads "Temple or eye pain with scalp tenderness, age 50+". The age sits inside the question rather than in a routing rule, so NI either asks everyone or invents a gate. Asking everyone is the honest default until validated.

Asked of everyone today, which over-asks but never under-asks.

☐ Apply the age gate  ☐ Keep asking everyone  ☐ Other: ____________

---

## One thing to be aware of, not a decision

Items 27, 28 and 29 (pregnancy and gynaecological bleeding) are gated by an
approved condition: *"only when the client has said she has periods, is or may
be pregnant, or is post-menopausal."* That condition is applied as written.

Until it is established either way, those three are neither asked nor ruled out,
and the safety block reports itself **incomplete** rather than complete. Not
knowing whether someone has periods is not the same as knowing they do not.

## What this pack does not ask

- Not to re-approve any wording. Validation closed 3 October 2026.
- Not to decide about the 24 universal rules. They are asked today.
- Not to adopt the three weak mappings to improve a count. A test asserts they
  are not counted as implemented.
