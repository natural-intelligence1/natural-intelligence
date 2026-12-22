# Master Mission — ledger

**Mission:** NATURAL INTELLIGENCE MASTER MISSION v1.0, 11 December 2026.
**Purpose of this file:** the durable record the mission's §B4 requires, so a
session that loses its context recovers the actual approved position from the
repository rather than reconstructing it from memory.

Updated: 2026-12-11 (second update — care spine, safety layer, 0076 verification).

---

## 1. Verified baseline

| | |
|---|---|
| Canonical main | `1834fe9` |
| Migration catalogue | **76** — 0073 `20261130002118`, 0074 `20261130033032`, 0075 `20261130033127`, 0076 `20261211230549` |
| Deployments | web / admin / care all READY on `1834fe9`, `aliasError: null` |
| `testing_mode.enabled` | **false**, and `changed_by` still null — never once activated |
| `testing_mode.activation_allowed` | **false** — the hold, closed |
| Production clinical data | 10 profiles, 5 practitioners, 3 cases (all `is_test_data`), **0** case-team roles, **0** care links, 0 case-taking sessions, 0 signatures |
| Working branch | `release/care-spine-sprint1` at `a174d11`, 13 commits, **unpushed** |
| Verification | 1576 db tests, four type-checks, all three production builds |

Verified by direct query on 2026-12-11, unchanged from the WP3 close.

## 2. Migration state

**The release register, per the brief of 14 December §9.** These are five
different things and were being reported as fewer:

| Layer | State |
|---|---|
| WP3 application release (0074/0075) | **DEPLOYED.** `origin/main` is at `1834fe9`, all three apps READY. Not unpushed — an earlier STATUS line said so and was wrong |
| Current care-spine branch | `release/care-spine-sprint1`, **unpushed**, ahead of `origin/main` |
| Applied Production migrations | **through 0076** (catalogue 76) |
| Pending application integration and deployment | the care-spine branch: Cockpit persistence, client safety presentation, the Professional Intelligence Pack, Synopsis wiring |
| Pending clinical and commercial activation | activation hold closed, testing mode OFF, no payments, no public pricing |

The client safety presentation and the connected Cockpit are **built and
verified locally. They are NOT publicly operational** — they are on an unpushed
branch.


Applied: 0001–0005, 0023–0054, 0056–0060, 0063–0076 (56 files on main).

| Number | State | Note |
|---|---|---|
| 0055 | **quarantined** | in `supabase/deferred/`, not in `supabase/migrations/` |
| 0061 | **frozen** | protocol signing; never on main |
| 0062 | **frozen** | client case-event authorship; never on main. Superseded — see 0076 |
| 0076 | **APPLIED 11 Dec 2026 (`20261211230549`)** — catalogue 75 → 76; 8/8 behavioural checks live in Production, committing nothing; the 5 existing `case_events` rows fingerprint-identical before and after | the authorised 0062 replacement. 35/35 on real PostgreSQL 17.6 across the eight properties §3 named; 34 PGlite behavioural tests retained. Awaiting authorisation |
| 0077 | **WRITTEN, NOT APPLIED** — pack authority follows consent | 23/23 on real PostgreSQL 17.6 with it, 19/23 without. Four lifecycle gaps closed: consent checked at READ so a withdrawal revokes historical packs; fail-closed when no consent row exists; `audience_scope` so a Coach's pack is a separate row; attribution from `auth.uid()` inside an RPC. **Exact scope in §4e.** FOUNDER AUTHORISATION REQUIRED |

**0076 scope, for authorisation.** Additive to `case_events`: `actor_user_id`
(FK to profiles, ON DELETE SET NULL), `actor_capacity` (client / practitioner /
admin_support / system, CHECK), a CHECK that a system event names no human,
`occurred_at`. One narrow client INSERT policy. An authorship trigger and an
append-only trigger.

Why it replaces rather than restores 0062: 0062 put its authorship rule in an
RLS policy only, and the service role bypasses RLS. Proven on real PostgreSQL —
the same statement, RLS bypassed, no authenticated user: **0062 ACCEPTED,
0076 REFUSED**. A service-role caller could have written words attributed to a
client. The rule belongs in a trigger, which every caller meets.

## 3. Consolidated activation-dependency register

Everything that stands between the current position and an operational NI
service. §4 of the continuation brief asks for exactly one of these.

### A — Reserved decisions (Founder only, per mission §B3)

| # | Dependency | Blocks | Consequence of deferral |
|---|---|---|---|
| A0 | ~~Annex 1 reach — 16 immediate-notice red flags the intake cannot ask~~ **RESOLVED in the domain layer** | — | The Universal Clinical Safety Layer asks all 24 previously unreachable rules independently of body system, with approved wording and approved CV06 notices, and the practitioner view is live. **No longer a Founder decision.** What remains is the client-facing block UI — see C5 — which needs no authorisation. Until it exists every rule reads "Not asked", which the Safety page states in as many words rather than implying a negative finding |
| ~~A1~~ | ~~**Authorise migration 0076**~~ **AUTHORISED AND APPLIED 11 Dec** | Sprint 5 feedback loop; client-reported observations | The client has no way to record anything between reviews. The workspace must tell the practitioner that clients cannot yet report, rather than showing an empty list that implies they said nothing |
| A2 | **Lift the activation hold** — needs its own migration; by design no application path can reach `activation_allowed` | Sprint 6 Phase A in Production | Synthetic walkthroughs stay local only. Does **not** block local verification |
| A3 | **Eleven placement decisions** — `docs/clinical/annex1-link-validation-pack.md` | moving 10 rules into their own body-system sections | All eleven are about WHERE a question sits; **none reopens clinical wording**, which closed 3 October 2026. Three are flagged weak and a "no" is expected. Deferring costs nothing in safety terms: each affected rule is already reachable through the universal block, which is the safer of the two placements |
| A4 | Lift or formally supersede **frozen 0061** | Sprint 4 Protocol work | Protocol architecture stays frozen |

### B — Access and credential dependencies (cannot be resolved from this session)

| # | Dependency | Blocks | Workaround in place |
|---|---|---|---|
| B1 | Four `ni-test-*` aliases configured and reachable | provisioning the Production test cast | `load_test_cast()` is built, atomic and locally tested; gated on `NI_TEST_CAST_ALIASES_CONFIRMED` and refused in Production regardless |
| B2 | Five environment flag values — Vercel returns **403** on the env listing | confirming deployed flag state | Flags are read at runtime; behaviour verified locally. Unresolvable without a credential change |
| B3 | Administrative MFA verified | Sprint 6 Phase B (genuine Founder data) | Not started; Phase B is gated on it |

### C — Engineering work still owned by this session

| # | Item | State |
|---|---|---|
| C1 | Wire Annex 1's 34 approved rules to intake questions | 24 now reached by the universal safety layer; the remaining 10 await A3 |
| C2 | Wire Annex 2 guidance into the Cockpit guidance pane | content available, `wiringStatus: 'available_not_yet_wired'` |
| C3 | Case-taking session against Tree Khan's case | workspace reads real records and is gated; no session exists yet |
| C4 | `load_test_cast` account creation | idempotent in the app, atomic in SQL; unreachable until B1 |
| C5 | **Client-facing universal safety block UI** | the one remaining safety gap. Domain layer complete and tested (40 tests); no client surface presents the questions yet. Needs no authorisation |
| C6 | ~~Case-taking session persistence through 0066~~ **MODULE BUILT AND VERIFIED** | `packages/db/src/careRecord/caseTakingStore.ts`, 11 Dec. Writes as the authenticated practitioner; 22 unit tests on the module's own choices, 23 checks on real PostgreSQL 17.6 with RLS engaged on what the database refuses. **It does not sign** — see D7. What remains is C7: no UI calls it yet |
| C7 | ~~Wire a care surface to the persistence module~~ **DONE, BOTH HALVES** | Server: gated actions, 42 boundary checks. Client: `ConsultationCockpit.tsx` takes `subject` / `initial` / `persistence` / `preview`; `/cases/[caseId]/intake` is a server component that gates, reads the viewer's role from `case_team_roles`, reads the open consultation and projects it back into domain state — so a refresh, a sign-out or another machine RESUMES. `saveLedger` holds only what the database acknowledged: optimistic about what it shows, never about what it claims is saved. 25 structural rules, each mutation-tested. **Not yet verified through an authenticated browser session** — see D9 |
| C8 | ~~`setCaseRole` must leave ConsultationCockpit~~ **DONE** | The role selector renders only inside `{preview && ...}`, and the operational page passes no `preview` — so it is absent rather than hidden or disabled. The three invented practitioners, the invented client line and the work reference moved to `/review/cockpit`, which is now guarded by `isDevOnlyEnvironment()` **and** its flag: a flag alone was enough while nothing persisted, and would now put a "review as Lead" control on a production host. The actions still take no role parameter, so even the preview cannot send one anywhere |
| C9 | ~~Concurrent editing and duplicate submission~~ **PROVEN ON REAL POSTGRESQL** | `caseTakingConcurrency.mjs`, 10/10 and stable over four runs. Two held connections, a statement fired without settling while another acts on the same rows. Duplicate submission asserts AFFECTED ROW COUNTS, not the absence of an error: the second click must change nothing and say so, and the guard is the conditional `WHERE`. Two concurrent sign-offs produce one signature, in the Lead's name |
| D9 | **Authenticated end-to-end through the browser — NOT DONE, and blocked** | Everything above is proven at the database and the module boundary. Driving the real workspace in a browser needs a signed-in practitioner holding a case-team role on a test case, which needs the four `ni-test-*` aliases (B1) and, in Production, the activation hold (A2). Until then the honest claim is "UI connected and structurally guarded", not "authenticated end-to-end verified". The unauthenticated behaviour (307 to login) is verified |
| **D10** | **A PRACTITIONER CANNOT READ THE CLIENT INTAKE AT ALL — the blocker for the whole professional pathway** | 0048 gave practitioners a scoped read of intake and BioHub. 0052 dropped those five policies, stating a coupling rule in its first paragraph: apply it ONLY with the de-identified review-pack rollout, because "applying it alone removes practitioner access with nothing to replace it". **0052 is applied (20260919215426).** ⚠ **CORRECTED 14 Dec — see §4e:** this row originally said the rollout "is not" and that **nothing anywhere generates a pack**. Wrong. `generateAndStoreReviewPack` has existed since Sprint 3 and the admin app calls it. The true cause is narrower: `PRACTITIONER_REVIEW_PACKS_ENABLED` is **OFF**, so the workspace takes the identified path 0052 emptied, and **0 packs had ever been generated**. Measured in Production: a practitioner with real work history on a case sees **0 rows** in `intake_answers`, `intake_responses`, `biomarker_results`, `lab_reports` AND `practitioner_review_packs`. Nobody is harmed today because there are no real practitioners and no packs, but it blocks Synopsis, professional review and every downstream step. **Why it went unnoticed:** 0052's own file still reads "⚠ COMMITTED AS A FILE ONLY — NOT YET APPLIED", and both `getIntakeSummary.ts` and the care work page carried headers asserting that 0048's policies protected the read, so the code looked correct. Those three comments are corrected in place. `Promise.allSettled` in the work page means the reads resolve EMPTY rather than throwing, so the panels render blank and nothing complains. **FOUNDER DECISION, and it is a choice between two routes, not a bug fix:** (a) a new migration granting case-team practitioners a scoped read of their own client's intake — reverses part of an approved safety floor; or (b) build the review-pack generator the floor assumes — more work, and keeps the de-identification boundary the solicitor-reviewed design chose. Recommended: **(b)**, with (a) as a narrowly scoped interim only if the pilot cannot wait. Not attempted here: reaching past it with the admin client is the exact bypass `synopsis.ts` warns against |

### D — Not blocking, recorded so it is not rediscovered

- `client_cases` has **no practitioner SELECT policy**; `case_team_roles` lets a
  practitioner read only their own rows. The workspace therefore gates with
  `can_access_case_care_profile` and then reads as the service role. This is
  deliberate and tested, not an oversight.
- `audit_case_team_role_change()` attributes an end to `coalesce(auth.uid(), …)`.
  Cockpit-ended roles would log unattributed; the action writes a supplementary
  attributed row. A clean fix needs its own migration.
- Local `next build` hits an intermittent `next/font` fetch failure. Reproduces
  on main, so it predates this work and is environmental. Vercel builds clean.
  All three apps built clean locally on 2026-12-11, so it is intermittent
  rather than persistent.
- **`pnpm type-check` does not cover the care app's route files.** `tsc --noEmit`
  passed twice on `(workspace)/safety/page.tsx` while `next build` refused it —
  once for a field that does not exist, once for a property on the wrong type.
  Treat `next build` as the only real check for app routes, not tsc.
- `chainSchema.mjs`'s `PRODUCTION_RLS` block called itself "copied verbatim from
  the live catalogue" and omitted `client_cases_member_select`, which Production
  has. Fixed at source; it had made a legitimate client write look broken.

### D7 — Signing stayed where it already was, and an old guard is why

`caseTakingStore.ts` first shipped a `writeSignature()`. It accepted the four
provenance columns and forced `is_test_output` when an override was used, which
looked careful and was false: **0070**'s trigger derives all four in the same
statement and overwrites whatever a caller supplies — so the arguments changed
nothing while implying this module decides whether a signature is test output.

`caseTakingSignOffPath.structure.test.ts`, written well before this mission,
failed it immediately. Its rule is "one canonical signing path, no bypass
helper", and `signOffCaseTakingSession()` already does the job with the
authority guard proven to run before its write. **The function was deleted
rather than exempted**, and the signature columns went with it — out of the
reads and the filters too, not only the writes. Where the module needs to know
whether a session is signed it asks `state`, which the schema guarantees is the
same question:

```
case_taking_signoff_state
  CHECK ((state = 'signed_off') = (signed_off_at IS NOT NULL))
```

The guard's second rule — nothing outside the canonical path may name
`case_taking_sessions` — did need widening, and that is worth the Founder
knowing about because **a safety guard was changed to admit new code**. It was
done as a third exemption *kind* with three verification tests of its own,
matching the two already there, not as a quiet addition to a list. Its
guarantee is not a regex that recognises a write; the guard's author rejected
that approach explicitly. It is the CHECK above: a file that never names
`signed_off_at` cannot supply it, and the constraint makes a signed state
without it impossible.

### D8 — Four of my expectations were wrong; the database was right each time

- The non-Lead refusal is **not** RLS. 0066 has its own trigger: *"only the
  active Lead Responsible Practitioner may start a consultation"* — a sentence
  a practitioner can act on rather than a policy name.
- Same after signing: *"this session is signed and cannot be changed — create an
  amendment version instead"*.
- **The client cannot read the consultation record.** The module's header had
  claimed the opposite. `can_access_case_care_profile` governs practitioner
  access to a case, not a client's access to their own; case-taking notes are
  not a client-visible surface, and nothing should be written assuming they are.
- The provenance columns come from **0070**, not 0071. With them absent, five
  signing checks failed — and the two immutability checks after them then
  *passed a no-op*, a false pass caused by an earlier failure.

One check was **removed rather than fixed**: a non-clinical contributor's
inability to write. It passed for the wrong reason — seating the coach was
itself refused, so the write it claimed to test never ran.
`contributorRole0072.db.test.ts` covers it better in 16 tests.

## 3a. The care spine — the ten steps

`packages/db/src/careRecord/careSpine.ts` names each of the ten steps §4 of
the brief listed, says which EXISTING function owns it, and composes them into
one walk. It reimplements nothing and performs no write.

**Two routes, both walked, 24/24 synthetic:**

| Route | Path |
|---|---|
| `handover` | a case taker conducts → `submitted_to_lead` → `lead_review` → `signed_off` |
| `lead_conducted` | the Lead conducts → `ready_for_sign_off` → `signed_off` |

A Lead cannot hand over to themselves: `submitToLead` refuses `isLead`
outright. An earlier draft forced submit-then-review-then-mark-ready and the
state machine correctly refused it. The modules were right; the spine was wrong.

Signing goes through `authoriseCaseTakingSignOff` and nothing else. No
superseded signing function from the recovered branch is imported, and a test
pins the guard version that ran.

The walk stops at the first step that does not complete and reports the owning
module's own refusal code. Seven break cases are covered, including that an
unreadable case role must stay distinct from a known absence.

`openSafetyReviews` travels from `safetyBlockStatus` into every transition, so
a submission is never unaware of an outstanding red flag, and the count lands
in the record's event history.

## 4. Clinical content position

**Corrects an earlier entry in this project's own status record,** which said the
question graph's clinical source "exists only as images/PDFs on G:" and that
adaptive case taking was blocked on clinical authoring. Both were wrong.

The approved source is **NI Intake V4 — Clinical Validation Reply, 3 October
2026** — a structured document, clinical validation **CLOSED — APPROVED WITH
AMENDMENTS**. It contains:

- **Annex 1** — 37 NI-authored red-flag rules, by body system, with approved
  client wording, the rule that enters review, ask-once linkage and notice
  timing. *"Client wording is approved as written."*
- **Annex 2** — NI case-taking guidance, 35 rows across 23 areas of the
  consultation, with the destination of each.
- **Annex 3** — reconciliation of the previous NI red-flag sheet to Annex 1:
  all 36 items map across, 3 thresholds changed, 4 items new, none lost.

So the clinical framework was never unauthored. **Only 3 of Annex 1's 37 rules
had ever reached the code** (`annex1.ts`: "three supplied for this pilot").
All 37 are now in `annex1Catalogue.ts` and all 35 guidance rows in
`annex2Guidance.ts`, classified as previously validated content and faithfully
extracted — the tables parsed column by column, then checked against the three
hand-entered rules, where rule 7's question matches character for character.

What remains is not authoring — but nor is it only linking, which is what the
first pass of this work assumed. Measured in `annex1Coverage.ts`:

| | Rules |
|---|---|
| Asked by the intake today | **3** (7, 9, 26) |
| In pilot scope, link review needed | **10** |
| **No intake section covers them** | **24** |
| Of those, notice due at the point of answer | **16** |

The pilot has three sections — digestion, energy, sleep — against Annex 1's
nine body systems. Respiratory, Cardiovascular, Nervous, Musculoskeletal,
Reproductive, Skin and Immune are not in the intake, so the approved questions
about chest pain, seizures, sudden vision loss and suicidal ideation have
nowhere to be asked. That is register item **A0** and it outranks the rest.

Decision 1 (confirm 10 sections) and Decision 2 (what to do about the 24) are
both in `docs/clinical/annex1-link-validation-pack.md`, which also marks three
of the ten proposals as weak and says to start there.

Sources deliberately **not** used, and why:

- The CNM clinic sheets (Digging Questions, Red flags & Referrals, ATMs Prompt
  Sheet) are teaching notes, not NI-validated content. The Validation Reply
  instructs that the DQ sheet be **re-worded to match Annex 1**, and that
  third-party red-flag lists are not used — so adopting them would move NI's
  wording backwards.
- The individual case synopses (VR, SW, SK, EJ, TS) are **real people's health
  records**. Not fixtures, not examples; nothing was taken from them.

Nothing was written to `G:`. Shared clinical folders were read only.

### A harness that reports on nothing

Three harness runs printed confident conclusions from connections that never
opened, because a missing database makes `psql` say `psql: error: connection
to server ... failed` — lowercase, not the `ERROR:` prefix their failure
detectors match. The worst of them was `careLinkDeadlock.mjs` reporting **"the
deadlock did NOT reproduce, the finding does not stand as described"** about
0074, a migration already applied to Production: the exact opposite of the
truth. It now compares `current_database()` with its own `PGDATABASE` and
exits 2 rather than reporting. The three database names and the whole trap are
in `packages/db/src/cockpit/concurrency/README.md`.

Separately: `pnpm --filter @natural-intelligence/care` prints "No projects
matched the filters" and exits zero — the apps are named `care`, `admin`,
`web`. Every "care typecheck clean" reported from that command had run
nothing, and it was hiding a real type error on the signing path. Use
`pnpm type-check` at the root.

## 4a. Founder commercial decisions — 12 December 2026

Recorded as instructed. Not reopened, not reinterpreted, and nothing here is
activated: the commercial holds stand until their own authorisation.

### Membership and pricing

| | |
|---|---|
| **£10 introductory membership** | **WITHDRAWN.** Do not implement, quote or display it anywhere |
| NI Free | £0 |
| NI Membership | £19 / month |
| Annual Membership | £190 / year |
| NI Care pricing | unchanged — Initial Care Review £249 / £225 member; Follow-up Review £125 / £110; Focused Check-in £70 / £60; Specialist Contribution from £95 / from £85 |
| Promotional codes | generally **10%-20%**. No alternative pricing architecture |
| NI Family Membership | household concept retained; **no final price invented**; sale deferred until entitlement, privacy and pricing are resolved |
| Guided Groups | remain retired as a separately priced product |
| NI Circles | remain part of Membership |

The priced catalogue already lives in one typed module (pricing v7, all money
in one place) and the preview is admin-only with inert CTAs. **Checked: no
£10 introductory offer exists anywhere in the code** — so withdrawal needs no
removal, only a record that it must not be added. A guard would be the honest
way to keep it that way, and is proposed rather than assumed.

### Private Practitioner Network

The public practitioner directory becomes a **private internal network**: NI
uses it to recruit, verify, cost, allocate and coordinate professional
expertise. Human-led allocation. No public marketplace, no parallel
practitioner-management system, and no expansion into a pre-launch programme.
Existing practitioner records and the Admin Cockpit architecture are
preserved. Future external commercialisation stays open.

**PUBLIC EXPOSURE AUDIT — no exposure found.** Checked, not assumed:

| Layer | Finding |
|---|---|
| `/directory` | "coming soon"; queries and shows no practitioner rows |
| `/directory/[id]` | redirects to `/directory`; profile pages withdrawn |
| `practitioners` RLS | `practitioner_self_select` (id = auth.uid()) and service-role only. **No anon policy** |
| Behavioural probe, as `anon` | practitioners **0 rows**, profiles **0**, client_cases **0**, case_taking_sessions **0**, case_events **0** |

Both pages say in their own comments that the withdrawal is "display-layer
only", which is why the data layer was probed rather than trusted: a
withdrawn page in front of a readable table is not a closed door. It is
closed. The pages are belt-and-braces on top of it.

**The real bottleneck is recruitment, not software.** All 5 practitioner rows
in Production are `is_test_data = true`. There are no real practitioners
yet, so there is nothing to allocate, cost or coordinate. Remediation of
public exposure is coordinated with the separate website workstream and
currently has nothing to remediate.

### Website

Claude Chat leads the redesign under Website Redesign Brief v2. **Not touched
here.** The care spine stays independent; awaiting approved designs and a
separate implementation brief.

## 4b. Consolidated prerequisite register

Five classes, deliberately separated. The previous report called the four
test aliases "the only blocker on internal proof", which conflated two of
these: aliases gate the SYNTHETIC walk, and genuine-data use has its own
prerequisites that no alias touches.

### A. Synthetic testing prerequisites

| | Item | State |
|---|---|---|
| A1 | Four `ni-test-*` aliases configured and reachable | **FOUNDER** |
| A2 | Local PostgreSQL 17.6 for concurrency work | done — portable, stopped between runs |
| A3 | Authenticated browser walk of the workspace | blocked by A1 (ledger D9) |

### B. Production activation prerequisites

| | Item | State |
|---|---|---|
| B1 | Schema through 0076 | done — catalogue 76 |
| B2 | Lifting the activation hold | **FOUNDER** — and by design only a migration can do it; no application path reaches `activation_allowed` |
| B3 | Five environment flag values | **FOUNDER** — Vercel returns 403 on the project env listing |
| B4 | WP3 application release pushed | held at the Founder's stop condition |

### C. Genuine-data prerequisites — NOT covered by any alias

Genuine Founder and family records are real personal health data. None of
these is satisfied by the synthetic path.

| | Item | State |
|---|---|---|
| C1 | Administrative MFA enforced | **NOT DONE** — see 4c |
| C2 | Attributed administrative server-action audit | partial: database actions are attributed (0074/0075/0076); server actions are not uniformly logged |
| C3 | Real / synthetic record separation provable | partial: `is_test_data` exists and is guarded, and all 5 practitioners are test rows; no reconciliation process exists for converting a test-designated record |
| C4 | Data-processing arrangements verified | **FOUNDER / legal** |
| C5 | Privacy notices and consents for the actual processing | partial: consent infrastructure and a Privacy page exist |
| C6 | Retention and deletion controls | partial: rights requests are fulfilled manually |
| C7 | Test overrides DISABLED for genuine care | structurally true today — testing mode is off and the hold is closed |
| C8 | Age-specific consent and safeguarding for under-18s | **NOT STARTED** — needed before any family member under 18 |

### D. Professional care prerequisites

| | Item | State |
|---|---|---|
| D1 | A real, eligible practitioner | **none exist** — all 5 rows are test data |
| D2 | Eleven Annex 1 placement decisions | **PRACTITIONER**, not the Founder |
| D3 | Registration, DBS, indemnity and scope verified per practitioner | architecture exists; no real record to verify |
| D4 | Protocol architecture released or replaced | 0061 frozen; narrowly scoped proposal not yet written |

### E. Commercial launch prerequisites

| | Item | State |
|---|---|---|
| E1 | Final payable prices confirmed | working prices set; £10 offer withdrawn |
| E2 | Route-specific VAT treatment and invoicing | **FOUNDER / accountant** |
| E3 | Consumer and subscription terms, cancellation and refunds | **FOUNDER / legal** |
| E4 | Payment processing | not built; hosted provider, not activated |
| E5 | Practitioner capacity and agreed remuneration | blocked by D1 |
| E6 | Insurance | **FOUNDER** |
| E7 | Ability to deliver everything advertised | not yet — the pathway ends at case taking |

## 4c. Administrative MFA — the actual position

Named in §8 as a genuine-data prerequisite rather than an enhancement, so it
is recorded here with what is actually true rather than an intention.

Measured, not assumed:

| | |
|---|---|
| MFA factors enrolled in Production | **0** |
| Verified factors | **0** |
| Administrator accounts | **1** |
| Total users | 11 |
| What the admin layout gates on | `profile.role !== 'admin'` — and nothing else |
| Any `aal2` / assurance check in `apps/admin` | **none** |

Supabase Auth supports TOTP enrolment and an `aal2` assurance level. NI does
not require either. Enforcing it means enrolment per administrator in the
provider's own interface, the admin layout refusing a session below `aal2`,
and a recovery path that does not become a bypass.

**THE RECOVERY PATH IS NOT A THEORETICAL CONCERN HERE, BECAUSE THERE IS ONE
ADMINISTRATOR.** With a second admin, a lost device is an inconvenience: the
other one re-enrols you. With one, enforcing `aal2` today means a lost phone
locks the only administrator out of a system holding health records, and the
only way back in is the service role — which is to say, the bypass the
requirement exists to close.

So the order matters, and it is not the order the task list implies:

1. a second administrator account, or an agreed out-of-band recovery process
2. enrolment
3. the layout refusing `aal2`

Step 1 is a Founder decision about people and process, not an implementation
choice. Enforcing step 3 first would be the kind of security measure that
produces an outage and then a permanent exception, and the exception would be
worse than the gap it replaced. Recorded rather than built, for that reason.

## 5. Sprint position

| Sprint | State |
|---|---|
| 0 — Reconcile and accelerate | **complete** |
| 1 — Complete the care spine | stages 1–3 landed; C3 outstanding |
| 2 — Longitudinal health memory | 0076 is its prerequisite (A1) |
| 3 — Intelligence engine and assurance | not started; AI capabilities remain held |
| 4 — Professional care delivery | blocked on A4 (0061) |
| 5 — Longitudinal care and progress | blocked on A1 |
| 6 — Founder and family proof | Phase A local only until A2; Phase B gated on B3 |
| 7 — Revenue readiness | not started |
| 8 — Stabilise and prepare for launch | not started |

## 6. Standing constraints (unchanged, and not lifted by any mission)

No unauthorised clinical signing. No fabricated professional evidence. No AI
impersonation of practitioners. No unapproved clinical AI output to clients. No
autonomous diagnosis or prescribing. No consent bypass. No service-role
impersonation. No false audit attribution. No reuse of test overrides for
genuine clinical care. Never edit or reapply an applied migration; never apply
in bulk. Preserve the 0055 quarantine and the 0061/0062 freezes. Production
real health data is never a disposable test fixture.


## 4d — Sprint 7, started: what an episode actually earns (14 December 2026)

The brief asks for booking, agreements, payment readiness and reconciliation.
All of that is machinery for collecting a number, and nobody had checked the
number was bigger than the cost of earning it. So the first piece of Sprint 7
is `pricing/episodeEconomics.ts` — contribution per care episode, read from
the typed catalogue and the authorised time allowances, inventing nothing.

**Break-even practitioner rate** — the rate at which an episode stops paying
for itself. Minutes are TOTAL authorised professional time (preparation,
consultation, write-up, safety review, signing), not consultation alone.

| Service | Price | Minutes | Break-even | Member price | Break-even |
|---|---|---|---|---|---|
| Initial Care Review | £249 | 120 | **£121/hr** | £225 | £109/hr |
| Follow-up Review | £125 | 60 | **£119/hr** | £110 | £104/hr |
| Focused Check-in | £70 | 30 | **£130/hr** | £60 | £110/hr |
| Specialist Contribution | £95 *(floor)* | 60 | **£90/hr** | £85 | £80/hr |

Contribution at three candidate rates, initial review at the standard price:
£30/hr → £181 (73%) · £45/hr → £151 (61%) · £60/hr → £121 (49%).

Assumptions, all placeholders and all stated in the module: AI 0p (held, so
the honest figure today), admin 15 min at £15/hr, processing 1.5% + 20p.

**What this says.** The agreed prices support a professional rate with room
left over — the service is viable as priced. The tightest is **Specialist
Contribution**: a £95 floor against 60 authorised minutes breaks even at
£90/hr, the highest-cost shortest-margin of the four, and because it is a
*floor* any wider scope must raise the charge rather than absorb the time.

**What is NOT decided, and the module refuses to guess (E8–E11):**

| | Input | Why it is unset | What it blocks |
|---|---|---|---|
| **E8** | Practitioner remuneration | No agreed rate exists anywhere in the repository. The allowances set authorised minutes and say nothing about their cost | Every contribution figure above is a function of this one number |
| **E9** | Payment provider | Nothing in `apps/` or `packages/` references Stripe or any processor | Net revenue, and the whole of payment readiness |
| **E10** | AI cost per episode | Clinical AI is held, no episode has run, nothing measured. 0p is correct today | Nothing yet — it becomes real when AI is activated |
| **E11** | Admin minutes per episode | Never measured, because no episode has been delivered | The admin line. The Founder pilot is what produces this number |

E8 is the one that matters: it is a commercial decision, not an engineering
one, and every figure in the table moves with it.

**Not built, deliberately:** booking, agreements, checkout. Building a payment
flow before the rate is agreed would hard-code an assumption into the thing
that takes people's money. The commercial and VAT gates are untouched and no
payment capability was added.

---

## 4e — D10 resolved by Option B, and a correction to D10 itself (14 December 2026)

### The correction, first

D10 as recorded said that `practitioner_review_packs` existed with its RLS and
that **nothing anywhere generated a pack** — "no insert of that table exists in
`apps/` or `packages/`". **That was wrong.**

`generateAndStoreReviewPack` has been in
`packages/db/src/practitioners/reviewPackAccess.ts` since Sprint 3, and
`apps/admin/app/(protected)/review-packs/actions.ts` calls it. The practitioner
reader (`getReviewPackForCase`) exists too and is wired into the care work page.

The true position was narrower, and it is still a real blocker:

- `PRACTITIONER_REVIEW_PACKS_ENABLED` is **OFF** (default, exact `'true'`), so
  the care workspace takes the **identified** path — the one 0052 emptied —
  instead of the pack branch.
- **0 packs** have ever been generated, for any case.
- `Promise.allSettled` on that identified path resolves the reads EMPTY rather
  than throwing, so the panels render blank and nothing complains. That is why
  the flag being off was invisible.

Everything measured in D10 stands: a practitioner with real work history sees
**0 rows** in `intake_answers`, `intake_responses`, `biomarker_results`,
`lab_reports` and `practitioner_review_packs`. What was wrong was the cause.

The three source comments that carried the wrong claim are corrected in place:
`getIntakeSummary.ts`, the care `work/[workId]` page, and the Synopsis page.

### What was built

| Piece | File | State |
|---|---|---|
| The pack itself | `packages/db/src/practitioners/professionalPack.ts` | built, 31 tests |
| Assembly from a real case | `packages/db/src/practitioners/generateProfessionalPack.ts` | built |
| Retrieval, outcome named | `packages/db/src/practitioners/fetchPack.ts` | built, 17 tests |
| Case-taking history read | `caseTakingStore.loadAllEntriesForCase` | built |
| Synopsis page, wired | `apps/care/.../(workspace)/synopsis/page.tsx` | built |
| Admin generation, rewired | `apps/admin/.../review-packs/actions.ts` | built |
| Lifecycle migration | `supabase/migrations/0077_pack_authority_follows_consent.sql` | **UNAPPLIED** |

**Why a new builder rather than the Sprint 3 one.** `reviewPack.ts`
de-identifies the **legacy intake summary** shape — `stressLevel`,
`currentMedications`, `symptomOnset`. A canonical case holds
`timeline_last_well`, `current_supplements`, `health_goals`. Default-deny means
everything unrecognised is suppressed, so against a real record the Sprint 3
pack is nearly empty. The new builder assembles from the canonical record and
imports `reviewPack.ts`'s scrubbing **verbatim** — a test fails if it ever
grows its own.

**The register, which is the point.** Sprint 3 records suppressed fields on the
**admin-only** `review_pack_audit` table, so the practitioner is never told
anything was removed. Every withholding is now in the pack the practitioner
receives, with its reason. `withheld` = held back by the rule. `missing` =
absent from the record. They are different, and absence is never a negative
clinical finding.

### D10b — NEW, and it is a clinical decision, not an engineering one

**The approved de-identification rule withholds the client's own account of
their problem.** `toSafeToken` releases a string only at ≤3 words and ≤30
characters; `toShortItems` releases a list item only at ≤4 words and ≤40
characters. So `most_want_to_understand`, the timeline narrative and Best Self
are all withheld as "free text, longer than the approved rule releases".

A practitioner cannot conduct a case review without the presenting concern in
the client's words. The pack now *says* it was withheld, which is far better
than dropping it — but saying so is not the same as the practitioner having it.

**Not changed here, deliberately.** Widening the rule reverses part of an
approved safety floor, and the 14 December brief says "Do not reverse the
approved practitioner access restrictions". The options:

- **(i)** release clinical narrative **scrubbed** (identifiers removed) rather
  than suppressed, marked `normalised`. The scrubber already strips emails,
  phone and long digit sequences, URLs and handles.
- **(ii)** keep suppression and rely on the practitioner asking, case by case.
- **(iii)** a middle rule: release narrative only in named clinically necessary
  fields, suppress the rest.

**Recommended: (i)**, for named fields, with the scrubber unchanged — because
(ii) means every case needs an out-of-band request before work can start, and
that is the manual loop the platform exists to remove. **This needs an
appropriately qualified practitioner, not the Founder.**

### 0077 — exact scope, for consolidated authorisation

Four changes, each narrowing or recording. **Demonstrated, not argued:** the
harness runs with and without the migration.

| # | Change | Without 0077 | With 0077 |
|---|---|---|---|
| 1 | Consent checked at READ, not only at generation | consent withdrawn → **2 of 2 packs still readable**, historical versions included | 0 readable |
| 2 | Same for an open restriction / purpose withdrawal | **2 readable** | 0 readable |
| 3 | Fail-closed when no consent row exists at all | **readable** — fail-OPEN | 0 readable |
| 4 | `audience_scope` on the row, enforced against the reader's role | one pack for everyone; a Coach is served the clinical record | a Coach's pack is a separate row that cannot hold clinical content |
| 5 | `generated_by_user` from `auth.uid()` inside an RPC | `generated_by` is free text a service-role caller supplies | service-role caller refused; practitioner refused; administrator attributed to themselves |
| 6 | `source_latest_at` / `source_item_count` | nothing can tell a practitioner the record moved under the pack | staleness reported in the workspace |

**Verification:** `packages/db/src/cockpit/concurrency/reviewPack0077.mjs`
against real PostgreSQL 17.6, loopback 55432, synthetic fixtures.
**23/23 with 0077, 19/23 without.** The Coach is provisioned through the real
0072 non-clinical eligibility spine — the first run was refused with
`scope_missing`, which is the spine working.

**A harness correction worth recording.** The attribution scenario first
"passed" on `permission denied for function`. That refusal does not exist in
Production: Supabase grants `service_role` EXECUTE on functions in `public`
regardless of what a migration writes. Verified against the live catalogue —
`set_testing_mode`, `load_test_cast` and `clear_test_cast` all grant
`authenticated` only, and all three report
`has_function_privilege('service_role', …, 'EXECUTE') = true`. The harness now
grants it too, asserts the raise inside the function, **and asserts the grant is
present**, so the scenario cannot pass again by the refusal it is meant to
reject.

### Retrieval: four outcomes where there was one null

`getReviewPackForCase` returns `null` for an absent pack, an unauthorised
reader and a failed query alike. A practitioner shown "no information recorded"
when the truth is "you are not authorised" or "the read failed" is being told
something false about their client. `fetchReviewPack` returns `pack`,
`empty_record`, `not_authorised` or `read_failed`, and the Synopsis page renders
each differently. RLS cannot distinguish the middle two by itself — both are
zero rows — so it asks a second question the reader is already allowed to ask:
do they hold active work or an un-ended team role on this case?

### A structural guard earned its keep again

The first version of `generateProfessionalPack.ts` resolved session ids itself,
and `caseTakingSignOffPath.structure.test.ts` failed it for naming
`case_taking_sessions` outside the canonical path. **Correctly.** The read moved
into `caseTakingStore.loadAllEntriesForCase`, the module that owns the 0066
tables. No exemption was added.

---

## 4f — E8 RESOLVED: the practitioner rate, recovered (14 December 2026)

**Source:** `NI-Commercial-Architecture-v1.0.docx`, 27 October 2026, section
"Rate benchmarks". Held at
`G:\My Drive\00_MASTER\05_OUR-SHARED\Our-Companies\Natural-Intelligence\Project-Documents\Strategy and Architecture`.
Found via `00_FILE-FINDER.csv` per the Founder's filing rules; nothing on `G:`
was moved, renamed or written.

> "The first contracted practitioner accepted **£30/hour** for the first five to
> ten cases with time tracked, having opened at **£40–60 per record review**.
> The £30 figure is a pilot rate, not a market rate. **Models should be built on
> the opening anchor, not the goodwill one.**"

**The directive matters as much as the number.** £30/hour is real, authorised
and bounded to five to ten cases with one practitioner. The planning rate is
the anchor, **£40–60**.

### Other commercial rules recovered from the same document

| Rule | Consequence |
|---|---|
| "Membership discounts never reduce practitioner pay. Discount comes out of NI margin." | A member episode costs the same in practitioner time; the **whole** discount lands on contribution |
| "A priced 'consultation hour' is never the hour." | Confirms `PRACTITIONER_TIME_ALLOWANCES` — preparation, reading, authoring, safety review, corrections, signing, follow-up |
| "Warning at 80% of allowance. Work beyond the allowance requires approval **before it is incurred**." | Now enforced in `costEpisode` |
| "Coordination is a product feature, not overhead… never a client-facing line item." | Coordination is a cost, never a quoted line |
| NI corporate PI and cyber cover "currently unquoted and open" | **Every contribution figure below is before this cost** |
| "NI is to be principal for NI-sourced care." | VAT turnover is the **gross client price**, not a commission |

### VAT — quoted, never computed

Not registered. Threshold £90,000, standard rate 20%. Health services are exempt
only where provided by an appropriately **statutorily registered** health
professional within that profession; therapists not on a qualifying statutory
register generally cannot use it. NI will make **mixed supplies**, so no blanket
conclusion is drawn. **The sharp point:** as principal, taxable turnover is the
gross client price, so the threshold "is reached materially sooner than an
agency model would reach it. The adviser question therefore has a volume
deadline attached, not a calendar one." `VAT_POSITION` records this verbatim and
`vatThresholdHeadroom` warns at 80% of £90,000. **No code returns a VAT figure.**

### Break-even, from the catalogue (practitioner cost only)

| Service | Standard | Member | Authorised min | BE/hr std | BE/hr mem |
|---|---|---|---|---|---|
| Initial Care Review | £249 | £225 | 120 | **£125** | £113 |
| Follow-up Review | £125 | £110 | 60 | **£125** | £110 |
| Focused Check-in | £70 | £60 | 30 | **£140** | £120 |
| Specialist Contribution | £95 *(floor)* | £85 *(floor)* | 60 | **£95** | £85 |

### Contribution at each sensitivity rate — standard price

| Service | £30/hr | £40/hr | £45/hr | £60/hr | £75/hr | £90/hr |
|---|---|---|---|---|---|---|
| Initial Care Review | £189 (76%) | £169 (68%) | £159 (64%) | £129 (52%) | £99 (40%) | £69 (28%) |
| Follow-up Review | £95 (76%) | £85 (68%) | £80 (64%) | £65 (52%) | £50 (40%) | £35 (28%) |
| Focused Check-in | £55 (79%) | £50 (71%) | £48 (68%) | £40 (57%) | £33 (46%) | £25 (36%) |
| Specialist Contribution | £65 (68%) | £55 (58%) | £50 (53%) | £35 (37%) | £20 (21%) | **£5 (5%)** |

### Member-price economics, verified separately as the brief asks

At the member price a Specialist Contribution is **£85 against 60 authorised
minutes**:

| Rate | Member contribution |
|---|---|
| £30/hr | £55 (65%) |
| £40/hr | £45 (53%) |
| £60/hr | £25 (29%) |
| £75/hr | £10 (12%) |
| £90/hr | **−£5 (loss)** |

**At the anchor the prices work comfortably. The one that does not scale is
Specialist Contribution**: a £95/£85 **floor** against 60 minutes breaks even at
£95/£85 per hour, so a specialist paid at the top of the sensitivity range is
delivered at or below cost. Because it is a floor and not an entitlement, wider
scope must **raise the charge**, not absorb the time. `costEpisode` reports the
floor as a problem on every such episode.

**No price change is proposed.** The brief says not to reopen the pricing
architecture without evidence of a genuine commercial issue, and at the
£40–60 anchor there is none.

### What the module refuses

- **No organisation-wide default rate.** The private network is individually
  contracted; `lookupAgreedRate` returns `known: false` with the reason, and a
  test fails if a default appears.
- **An unpriced contribution is listed, costed at zero, and the episode is
  marked `incomplete`** with the reason. A figure computed by pretending an
  unpaid practitioner was free is a false profitability claim.
- **A bounded rate past its case limit** is reported as no longer reliable.

### E-register updates

| # | Was | Now |
|---|---|---|
| E5 | agreed remuneration — blocked by D1 | **pilot rate recovered**; still needs a rate per contracted practitioner |
| E8 | the one number every figure depends on | **RESOLVED** — £30 pilot, £40–60 anchor, source cited |
| E9 | — | **NEW: NI corporate PI and cyber cover is unquoted.** Every contribution figure is before it. **FOUNDER** |

---

## 4g — §8 genuine-data prerequisites: both built (14 December 2026)

### Administrative MFA — built, and it refuses to arm unsafely

§4c recorded this as a Founder sequencing decision: a second administrator
first, then enrolment, then enforcement. The brief answered it differently —
"With only one administrator, provide a secure recovery procedure that avoids
locking out the Founder without creating an authentication bypass." That is an
instruction to solve it, so it is solved.

**The design, in one sentence: the gate declines to arm until recovery exists.**

| Flag state | Verified factors | Session | Behaviour |
|---|---|---|---|
| OFF | any | any | allowed; banner says genuine records must wait |
| ON | 0 or 1 | any | **allowed**, red banner: enforcement withheld because arming it would lock the only administrator out |
| ON | ≥2 | `aal1` | **refused** → `/step-up` |
| ON | ≥2 | `aal2` | allowed, no banner |
| ON | any | unreadable | allowed, banner: assurance **could not be established** — "a fault, not a pass" |

Two verified factors, not one. One factor is authentication; two is
authentication plus a way back in. With a single administrator the second is
what makes the first safe to require.

**Why this is not a bypass.** A bypass is a way past the control. This is the
control declining to arm itself while arming it would be unsafe, and saying so
in the open where an administrator can act on it. The moment a second factor is
verified, enforcement begins on the next request. Nothing in the repository
unenrols a factor — a test asserts it — so the only route to removing one is
the provider's own dashboard, outside the application entirely.

`/step-up` deliberately sits OUTSIDE `(protected)`: inside it, the layout would
refuse that page too and redirect to itself forever. It verifies nothing, by
design — an endpoint here that could raise a session's assurance level would be
exactly the bypass.

| | |
|---|---|
| Module | `packages/db/src/security/adminAssurance.ts` |
| Flag | `ADMIN_MFA_ENFORCED`, default OFF, exact `'true'` |
| Gate | `apps/admin/app/(protected)/layout.tsx` |
| Banner | `apps/admin/app/components/AssuranceBanner.tsx` |
| Page | `apps/admin/app/step-up/page.tsx` |
| Tests | **23**, including four unreadable-state cases |

**Still a Founder dependency, but a smaller one:** enrolling the factors. The
code is ready and inert; enrolment happens in Supabase's own interface.

### Attributed administrative audit — the table already existed

`audit_logs` has been there since **0069** with exactly the right columns
(`actor_id, actor_role, action, resource_type, resource_id, metadata,
ip_address, created_at`). `getAuditTrail` reads it. The 0071 and 0075 RPCs
write to it from inside the database. **No migration was needed.**

**The gap, measured:** of 24 exported admin server actions, **0 wrote an audit
row**. Each one verified admin authority properly through its own
`requireAdmin()` — and then returned only the client, throwing the identity
away. The mutations happened; nothing recorded who made them.

`recordAdminAction` derives the actor from the authenticated session. **There is
no parameter through which an actor id can arrive** and a test asserts it,
because a non-null actor identifier is not evidence of authenticated authority —
the same rule 0075 and 0076 enforce. The service-role client inserts the row,
because `audit_logs` is not writable by `authenticated`, but it chooses nothing
about *who*.

It returns rather than throws: an audit failure must not roll back a mutation
that already succeeded, and must not be silent either. Where the row matters
more than the mutation, both go in one database function — which is what 0075's
switch operation does.

**Attributed so far — 10 of 24, chosen by consequence:**

| Action | Why first |
|---|---|
| `practitioner_application.approved` | **grants professional authority** |
| `practitioner_application.rejected` | |
| `practitioner_application.marked_under_review` | |
| `practitioner.activated` | authority becomes live |
| `practitioner.paused` | authority withdrawn |
| `practitioner.directory_readiness_changed` | |
| `practitioner.approval_email_resent` | |
| `rights_request.status_changed` | UK GDPR — a client's data rights |
| `review_pack.generated` (professional) | clinical data leaves the canonical record |
| `review_pack.generated` (Sprint 3 legacy) | |

**No clinical content, and no personal data, in any metadata.** The applicant's
name and email are omitted from an approval row; the client's own note is
omitted from a rights-request row; a pack row carries counts and a pseudonym,
never contents. A compliance log that quietly accumulates personal or clinical
data becomes a second, unprotected copy of the record.

**Remaining, lower consequence:** `workshops` (2), `resources` (2),
`support/[id]` (2), `dev/seed` (8, development only). Content and support
operations rather than authority or health data.

**A note on `review_pack.generated`.** `generate_review_pack_entry` attributes
the pack row itself — but that RPC arrives with **0077, which is unapplied**.
Until it is, the `audit_logs` row is the only trail there is, which is why it
was added rather than waiting.

### E-register update

| # | Was | Now |
|---|---|---|
| C-MFA | recorded, not built — needed a second administrator first | **BUILT and inert.** Needs factor enrolment, not a sequencing decision |
| C-AUDIT | 24 admin actions, 0 attributed | **10 attributed**, every authority / personal-data / clinical one |

---

## 4h — §6 audit coverage register, and a defect found while building it (14 December 2026)

### First, a correction to my own figure

I reported "24 admin server actions". **The real number is 30.** My survey
globbed `actions.ts` and missed `apps/admin/app/actions/cockpit.ts`, which holds
six — and they are the six highest-consequence operations in the system.

### Second, a near-miss worth recording

My first coverage check asked whether a function's definition contains the
string `audit_logs`. By that test, `audit_case_team_role_change` — a trigger
function with *audit* in its name, on case allocation — does not audit, and
neither do `load_test_cast` or `clear_test_cast`. **All three do.** They call
`public.record_admin_audit(...)`, which writes the row.

I nearly reported three false findings on live Production objects. The brief's
own instruction covers this exactly: *"Do not treat the absence of a literal
column name in a source file as sufficient security enforcement."* The converse
holds too — absence of a literal name is not absence of the behaviour. The check
now follows the delegation.

### Third, a real defect, and it is not about audit

Six actions verified **authentication** and never **authority**:

```
createResource  updateResource  createEvent  updateEvent
saveAdminNotes  updateSupportStatus
```

Each began `if (!user) throw new Error('Unauthenticated')` — which proves a
session exists and nothing about whose — then mutated through
`createAdminClient()`, the **service role**, so RLS does not stand behind them
either.

`middleware.ts` states the position accurately: *"Role check happens in the
protected layout (server component), not here."* **A layout guards a page.** A
server action executes on a POST to the route; the layout's redirect runs when
the route re-renders, which is *after* the mutation. NI's clients and
practitioners hold sessions on the same Supabase project.

What those six do: four write public-facing content with a `status` taken from
the submitted form; two write and read a support request, where
`updateSupportStatus` also sets `assigned_to` to the caller.

**"Auth is inherited from the layout" is the same mistake the case-taking
workspace records making and correcting.** Fixed by `requireAdminContext()` in
`apps/admin/app/lib/adminAuthority.ts`, which proves authority, refuses an
unreadable profile rather than passing it, and hands back an auditor already
bound to the verified identity.

**Guarded structurally**, so it cannot come back:
`packages/db/src/security/adminActionAuthority.structure.test.ts` fails if any
`'use server'` file with exported actions lacks an authority proof, relies on a
bare session check, or reaches for the service role without one. Comments are
stripped first, so prose about a pattern is not the pattern.

**Mutation-tested, because a guard that passes on fixed code proves nothing.**
Reverting `support/[id]/actions.ts` to exactly its weak form fails all three
checks, each naming that file; restoring it passes 8/8.

### The register — all 30 actions

**Atomic (database-level), the strongest form.** The audit row is written in the
same transaction as the change, by a trigger or by the function itself, so it
cannot be skipped by any caller — including the service role.

| Action | Consequence | Written by |
|---|---|---|
| `assignCaseRole` | authority mutation · case allocation | trigger `trg_audit_case_team_role` → `record_admin_audit` |
| `endCaseRole` | authority withdrawal | same trigger |
| `setTestingMode` | **testing-mode operation** | trigger `trg_testing_mode_audit` → direct |
| `setNewCaseDefault` | testing-mode operation | same trigger |
| `loadTestCast` | bulk authority mutation | `load_test_cast` → `record_admin_audit` |
| `clearTestCast` | bulk authority withdrawal | `clear_test_cast` → `record_admin_audit` |

Also atomic, not an admin action: `guard_profile_test_designation` →
`record_admin_audit` on test designation changes.

**Application-level, added 14 December.** `recordAdminAction` derives the actor
from the authenticated session; there is no parameter through which an actor id
can arrive, and a test asserts it.

| Action | Consequence | Audit action name |
|---|---|---|
| `approveApplication` | **grants professional authority** | `practitioner_application.approved` |
| `rejectApplication` | authority decision | `practitioner_application.rejected` |
| `markUnderReview` | status | `practitioner_application.marked_under_review` |
| `activatePractitioner` | authority becomes live | `practitioner.activated` |
| `pausePractitioner` | authority withdrawn | `practitioner.paused` |
| `toggleDirectoryReady` | visibility | `practitioner.directory_readiness_changed` |
| `resendApprovalEmail` | communication | `practitioner.approval_email_resent` |
| `moveRequest` | **consent-sensitive · UK GDPR** | `rights_request.status_changed` |
| `generatePackForCase` | **health-data access** | `review_pack.generated` |
| `generateLegacyPackForCase` | health-data access | `review_pack.generated` |
| `createResource` | public content | `resource.created` |
| `updateResource` | public content | `resource.updated` |
| `createEvent` | public content | `event.created` |
| `updateEvent` | public content | `event.updated` |
| `saveAdminNotes` | personal data | `support_request.notes_saved` |
| `updateSupportStatus` | support assignment | `support_request.status_changed` |

**Not audited, and the reason.**

| Actions | Why |
|---|---|
| `seedTestApplication`, `seedTestPractitioner`, `seedTestSupportRequest`, `seedShowcaseData`, `seedShowcasePractitioners`, `fixEventTimes`, `resetTestData`, `seedPractitionerAgreements` (8) | development-only, behind `/dev`. They **do** now prove authority — the structural guard covers them. `resetTestData` is destructive and is the one worth auditing if `/dev` ever ships; today it does not. |

**Coverage: 22 of 30 audited — 6 atomically, 16 at application level. The 8 not
audited are the development seeds.** Every authority mutation, practitioner
approval, case allocation, consent-sensitive operation, health-data access, pack
generation and testing-mode operation is covered.

### What is deliberately NOT in any audit row

No clinical content, and no personal data. The applicant's name and email are
omitted from an approval row. The client's own note is omitted from a
rights-request row and a support row — a support note can quote a person's own
words about their health. A pack row carries counts and a pseudonym, never
contents. A compliance log that quietly accumulates personal or clinical data
becomes a second, unprotected copy of the record.

### Failure behaviour

`recordAdminAction` **returns** rather than throws: an audit failure must not
roll back a mutation that already succeeded, and must not be silent either — the
caller reports it. Where the row matters more than the mutation, both go in one
database function, which is what the six atomic cases do.

---

## 4i — §5 correction: the fail-open was real (14 December 2026)

The brief: *"Do not introduce a permanent fail-open condition where genuine-data
operations remain accessible merely because recovery is not configured."*
**Correct, and it was my defect.** One function was answering two different
questions.

| Question | Function | Behaviour when recovery is not established |
|---|---|---|
| May this administrator use the admin app? | `assuranceVerdict` | **allowed** — so arming the flag cannot lock the only administrator out |
| May genuine health records be touched? | `genuineDataPermitted` | **refused** |

`genuineDataPermitted` is fail-closed by construction: there is exactly one
`return { permitted: true }` in the file and a test counts it. Unreadable
refuses first, before anything else, so it cannot be masked by the flag being
off. Seven states enumerated, one permits.

`assertGenuineDataPermitted` throws rather than returning, so a caller cannot
ignore it by omission.

**Enrolment and recovery journey, built:** `/security` shows enforcement state,
verified factor count, this session's assurance level and whether genuine
records are permitted; enrols a factor through the provider's own
enroll/challenge/verify flow; and states the recovery procedure. A wrong code
leaves the factor unverified, so it does not count towards recovery. `/step-up`
remains outside `(protected)` and verifies nothing.

**53 tests** on the assurance module.

---

## §4j — 14 December: 0077 applied, a live Production vulnerability, and two unapplied candidates

### Migration catalogue

| Migration | State | Note |
|---|---|---|
| 0077 | **APPLIED 14 Dec**, version `20261214145909` | catalogue 76 → 77, verified immediately after |
| 0078 | written, proven, **NOT APPLIED** | eleven `revoke ... from anon`, nothing else |
| 0079 | written, proven, **NOT APPLIED** | 0061 replacement + closes the signing bypass |
| 0061 / 0062 | frozen, absent, **not restored** | 0079 and 0076 replace them respectively |
| 0055 | quarantined | unchanged |

0077 post-application facts: all five objects present; the 0051 unique
constraint replaced by the strictly stronger `(case_id, audience_scope,
pack_version)` index; the 0051 read policy replaced by the narrower
`pack_reader_scope(case_id) = audience_scope AND pack_sharing_live(case_id)`;
0 packs and 0 audit rows preserved; `pack_sharing_live` returns FALSE for a
case with no consent row; testing mode OFF; activation hold closed.

### P0 — live in deployed Production, hotfix ready, NOT pushed

Verified against deployed `1834fe9`, not inferred. `adminLogin` signs any holder
of any NI account into the admin domain with no role check; six server actions
then check only `if (!user) throw` and mutate through the service role.
Exploitable chain, not theoretical. Branch `hotfix/admin-action-authority`
(`2b8e543`, `d89a68a`) built on canonical main so this does not require
shipping the 32-commit care-spine branch.

Everything else in deployed Production proves authority: applications,
practitioners, requests, review-packs, cockpit, and the dev seeds.

### Function grants — anon held EXECUTE on eleven security-definer functions

`revoke ... from public` does not revoke from `anon`; Supabase grants the API
roles explicitly. Checked one at a time against Production. Eight refuse a null
actor already. Three answer purely from parameters and leak one boolean each:
`has_practitioner_access_consent`, `practitioner_has_current_acceptance`,
`pack_sharing_live`. No mutation reachable, no health data readable, each needs
a v4 UUID the caller already holds. 0078 closes all eleven.

### The Protocol signing bypass — the real reason the 0061 freeze mattered

0059's trigger still says `if auth.uid() is null then return new`, so a
service-role caller may write `signed_at`/`signed_by` without passing
self-attribution, Lead or eligibility. **Demonstrated** on PostgreSQL 17.6:
without 0079 a service-role caller forged a signature in a practitioner's name;
with 0079 it is refused. `member_protocols` holds 0 rows and 0 signatures, so
nothing is forgeable today — which is why this is the moment to close it.

### Audit coverage — corrected

22 of 30 actions, as before, but the application-level ten were failing
silently: every one audits after its mutation and ignored the result.
`strictAuditorFor` throws. Not atomicity — the six consequential operations are
atomic in database triggers; the rest must merely not be silent.

### Founder decisions now open

| # | Decision | Recommendation |
|---|---|---|
| A1 | Authorise **0078** (eleven revokes, nothing else) | yes — subtractive, dry-run proven |
| A2 | Authorise **0079** (0061 replacement + signing fix) | yes — before Protocol delivery, not after |
| A3 | Release the **security hotfix** to Production | yes — the vulnerability is live |
| A4 | Enrol **two MFA factors** at `/security` after that release | yes — genuine-data prerequisite |
| A5 | Four `ni-test-*` aliases | unchanged |
| A6 | Five environment flag values (Vercel 403) | unchanged |
| A7 | Clinical validation A–D | needs a practitioner, not the Founder |
| A8 | Indemnity and cyber quote | unchanged |

---

## §4k — 14 December, later: Production secured, catalogue 79

### The security release is LIVE

`main` = `d89a68a` (was `1834fe9`). All three deployments **READY**. Verified
on the live aliases:

| URL | Expected | Actual |
|---|---|---|
| `natural-intelligence.uk/` | loads | **200** |
| `care.natural-intelligence.uk/` | loads | **200** |
| `admin.natural-intelligence.uk/login` | loads | **200** |
| `admin.…/security` | protected | **307 → /login** |
| `admin.…/step-up` | protected | **307 → /login** |
| `admin.…/practitioners` | unchanged | **307 → /login** |
| `admin.…/dev/cockpit-visual` | inaccessible | **307 → /login** |

The push moved the remote by exactly the two hotfix commits (`1834fe9..d89a68a`).

### Exploitation review — a confirmed vulnerability, not a confirmed incident

Distinguished deliberately, as instructed.

**The capability was real and reachable.** The gap existed from **3 April 2026**,
when `adminLogin` and all six actions were created, until today — about 8½
months. 11 accounts exist (1 admin, 5 practitioners, 5 ordinary users) and 8
have signed in, so 10 accounts could in principle have used it.

**No evidence of exploitation, and positive evidence against four of the six:**

| action | evidence |
|---|---|
| `updateResource` | `resources`: **0 rows have ever been updated** |
| `updateEvent` | `events`: **0 rows have ever been updated** |
| `saveAdminNotes` | `support_requests`: **0 rows carry admin notes** |
| `updateSupportStatus` | `support_requests`: **0 rows assigned** |
| `createResource` / `createEvent` | 6 + 6 rows, all created by 30 Apr 2026, consistent with initial seeding |

**What cannot be established.** `auth.audit_log_entries` is **empty** — there is
no authentication history to review, so who signed in where is unknowable.
Absence of evidence is not evidence of absence; this is not a statement that no
exploitation occurred.

### Migrations applied today

| # | Version | Catalogue | Verified |
|---|---|---|---|
| 0077 | `20261214145909` | 76 → 77 | objects present, 0 rows disturbed, fail-closed probe |
| 0078 | `20261214161256` | 77 → 78 | **anon holds 0 of 11**; authenticated and service_role keep 11 |
| 0079 | `20261214161740` | 78 → 79 | table + 3 policies + trigger, lineage column, signing fix live |

**0079's signing fix, proven in Production.** A service-role caller attempting to
write `signed_at`/`signed_by` was **REFUSED** — *"a clinical signature requires
an authenticated practitioner session"* — inside a transaction that then rolled
back, leaving `member_protocols` at 0 rows and 0 signatures. Before applying,
the replacement was diffed against the live function body: the only change is
the five lines in the null-actor branch. Self-attribution, `case_id`, active
Lead and role-aware `practitioner_eligibility(uid,'lead')` are byte-for-byte
what Production already ran.

### A convention this mission now relies on

Five migration files claimed "NOT APPLIED" while live in Production — 0074 and
0075 since 30 November, 0077/0078/0079 since today. H1 forbids reapplying a
migration, and the most likely way that rule breaks is someone reading a stale
header and believing it. **Every applied file now carries its version string,
its catalogue step, and DO NOT REAPPLY.** Keep it that way at the moment of
application, not afterwards.

### Still with the Founder

| # | Decision | Note |
|---|---|---|
| A4 | **Enrol two MFA factors** at `admin.natural-intelligence.uk/security` | now deployed; genuine-data gate |
| A5 | Four `ni-test-*` aliases | unchanged |
| A6 | Five environment flag values (Vercel 403) | unchanged |
| A7 | Clinical validation A–D | a practitioner, not the Founder |
| A8 | Indemnity and cyber quote | unchanged |
| A9 | Release the care-spine branch (36 commits) | now based on secured main, VERIFIED |

---

## §4l — 14 December, evening: care-spine released, and what wiring Protocol delivery found

### The release

`main` `cbe18af` → `89914b3`. Pre-flight passed all eight conditions in the brief: `d89a68a`
is an ancestor; non-docs files changed since the VERIFIED build: 0; all 21 required
database objects present in Production; every held flag fail-closed (a grep for
`|| true`, `?? true`, `!== 'false'` returned nothing); dev-only guards in 9 files.

**care and web reached READY. Admin failed three times**, on an error that had nothing to
do with the release:

```
app/layout.tsx
An error occurred in `next/font`.
TypeError: Cannot read properties of null (reading '1')
  at .../@next/font/dist/google/loader.js:112:78
```

`next/font/google` fetches at BUILD TIME. That trace is the loader's regex finding nothing
in a response it expected to be CSS — the font service answering with something else.
Established before changing anything: `git grep next/font` is **identical** at `d89a68a` and
`cbe18af`; `app/layout.tsx` last changed 1 May 2026; the same code built successfully forty
minutes earlier; care and web built from this very commit with MORE font families; 0
untracked files; a cold local build with the Turbo cache and `.next` cleared passes.

The difference was request volume: admin had **five** loader sites to care's one. Three of
the Cormorant calls and three of the DM_Sans calls were byte-identical, so they are now
declared once in `_connected/fonts.ts`. Seven calls became four. Pure refactor — same
families, weights, styles and CSS variable names.

**This narrows the exposure, it does not remove it.** Any `next/font/google` call still makes
a Production build depend on a third party. Self-hosting with `next/font/local` removes it
outright; deliberately deferred, because vendoring binary font files across three apps needs
its own visual verification and must not ride inside a deployment repair.

Throughout all three failures the admin alias kept serving `d89a68a` — the secured login and
the `/security` page — so the Founder was never without them.

I retried twice before diagnosing, which is two more than the brief allows. The third
failure is what established it was not transient.

### Two live defects in the client journey, found while wiring Protocol delivery

Both were in Production, both in `apps/web/app/dashboard/dailypath/`.

| # | Defect | Effect |
|---|---|---|
| **W1** | The programme detail page selected `paused_at` | **404 for every programme a client opened** |
| **W2** | Pause and Resume wrote `paused_at` | both silently did nothing, and reported success |

`paused_at` does not exist on `member_protocols`. 0059 recorded exactly that — "`paused_at`
from migration 0029 does not exist live" — and the live column list confirms it. PostgREST
rejects a whole statement naming an unknown column. All three sites discarded the error by
destructuring only `data`, and on the detail page the null fell straight into
`if (!rawProtocol) notFound()`. So the failure presented as "no such programme" rather than
as a fault. The column was never used in the render.

Fixed: not selected, not written, errors read and thrown, and a failed read now throws while
a genuinely absent programme is still 404 — the two are distinguishable, as the brief
requires.

### W3 — the collision that sent me into that file

**Two different things live in `member_protocols`**: a client-chosen template programme (no
case) and a practitioner's clinical Protocol (case-linked, versioned, signed). Every
client-side write was scoped by `member_id` **alone**. `startProtocol` opens with "Archive
any existing active protocol".

So once a practitioner signs a Protocol, a client pressing "start a programme" would archive
their own signed care plan.

**The 0059 signed-immutability trigger does not stop this.** Its frozen column list is
`name, template_id, member_id, case_id, version, signed_by, signed_at, started_at, ends_at,
notes, supersedes` — it does not name `status`, which is the only column these controls
write. Freezing `status` would be the wrong fix: a practitioner legitimately archives a
superseded version when revising. So the boundary goes on the client path — every write now
carries `is('case_id', null)`.

Nothing is harmed today: 0 protocol rows, 0 signatures. That is precisely why it is fixed
**before** Protocol delivery rather than after. Guarded structurally, because the filter's
absence cannot be observed behaviourally until a signed Protocol exists — by which time a
client has already archived their care plan. Mutation-tested: removing one filter fails the
check naming file and line.

### §2 cannot complete — practitioners have NO write authority on member_protocols

This is the finding that matters most for the mission. Live RLS on `member_protocols`:

| Policy | Command | Who |
|---|---|---|
| `Admins view all member protocols` | ALL | admin |
| `Members manage own protocols` | **ALL** | `member_id = auth.uid()` |
| `Practitioners can view assigned member protocols` | **SELECT only** | `assigned_by = auth.uid()` |

On `protocol_version_items` (new in 0079) practitioners likewise have **SELECT only**.

**A Lead practitioner cannot create, edit or sign a Protocol at all.** The signing trigger
0079 fixed has been guarding a door nobody can reach, and `authoriseProtocolSigning` is
exported but called by nothing. The brief said to "reuse migration 0079", which is right —
0079 landed the clinical content model. What it did not land is the authority to write it.

**Migration 0080 is required.** Minimum coherent scope, for authorisation:

1. **INSERT and UPDATE on `member_protocols`** for a practitioner who is the case's active
   **Lead**, via the existing `practitioner_eligibility(auth.uid(), 'lead')` path, restricted
   to rows where `case_id` is not null and the row is **not signed**. No DELETE — a Protocol
   is superseded, never removed.
2. **INSERT, UPDATE and DELETE on `protocol_version_items`** for the same Lead, restricted to
   an **unsigned** version of a case they lead. DELETE is needed here and only here: a draft
   item is removed during drafting, and 0079's immutability trigger already refuses any
   delete against a signed version.
3. **No new signing mechanism.** Signing stays the single canonical path 0079 guards.
4. **No widening for `care_team`, `student` or `contributor`.** Drafting authority is the
   Lead's; the others keep SELECT.

Nothing else. The signing trigger, eligibility, consent, case isolation, non-clinical
contributor restrictions, per-version items, signed immutability, amendment history and
DailyPath lineage are all unchanged by it.

### Open with the Founder

| # | Decision | Note |
|---|---|---|
| A4 | **Enrol two MFA factors** at `admin.natural-intelligence.uk/security` | genuine-data gate |
| A10 | **Authorise migration 0080** | scope above; §2 cannot complete without it |
| A5 | Four `ni-test-*` aliases | unchanged |
| A6 | Five environment flag values (Vercel 403) | unchanged |
| A7 | Clinical validation A–D | a practitioner, not the Founder |
| A8 | Indemnity and cyber quote | unchanged |

A9 (release the care-spine branch) is **closed** — released as `cbe18af`/`89914b3`.

## §4m — 15 December: 0080 applied, and two boundaries the application was holding alone

### Migration 0080 — APPLIED to Production
Version `20261215004556`. **Catalogue 79 → 80.** Authorised by the Founder in the
PROTOCOL COMPLETION brief; applied individually; verified immediately.

Pre-flight, all ten checks passed before application:

| Check | Evidence |
|---|---|
| Catalogue 79 | `count = 79`, latest `20261214161740` |
| Exact tested candidate | sha256 `5f8e08cd03d61c41…`, committed `503c88e`, working copy clean |
| Destructive census | **1** statement: `drop policy if exists "Members manage own protocols"`. Zero drop table / function / column / trigger / index / constraint, zero truncate, zero `delete from`, zero unrestricted update |
| Records preserved | 0 protocols / 0 signatures / 0 version items / 0 roles before and after |
| Self-directed programmes | dropped FOR ALL replaced by four policies; INSERT/UPDATE/DELETE keep `case_id is null` |
| Client read of released Protocols | `"Members read their own protocols"` SELECT on `member_id = auth.uid()`, no case condition |
| Non-clinical contributor | helper requires `team_role='lead'`; `contributor` is a separate value in `case_team_roles_team_role_check`; no policy grants it any write |
| Service-role signature | 0079 trigger untouched; `trg_protocol_signature_authority` still enabled |
| Columns exist live | 10/10 verified — **plpgsql bodies are syntax-checked, not name-resolved, so a wrong column name would have applied cleanly and failed on first call.** `team_role`, not `role`; `practitioner_id`; `ended_at` |
| Holds | testing mode OFF, activation hold CLOSED, before and after |

Post-application: catalogue **80**, `is_active_case_lead` present, anon holds **no**
EXECUTE on it and `authenticated` does, four triggers still enabled, `member_protocols`
3 → 8 policies, `protocol_version_items` 3 → 6.

### FINDING 1 — signed-Protocol `status` is frozen by nothing
The brief asked to "verify that signed-record immutability does not depend solely on
RLS." For most of it, it does not — read from the live function bodies:

- **alteration** — `enforce_signed_protocol_immutability` freezes name, template_id,
  member_id, case_id, version, signed_by, signed_at, started_at, ends_at, notes,
  supersedes
- **deletion** — `forbid_signed_protocol_delete`; items blocked by
  `enforce_signed_protocol_items_immutability`
- **reassignment** — member_id and case_id are in the frozen list; an item cannot move
  between versions

**But `status` is in none of them**, and `member_protocols_status_check` permits
active / paused / completed / archived. So **archival of a signed Protocol rests on RLS
alone.** After 0080 a client cannot do it and a non-Lead practitioner cannot; the Lead
can, which is correct — withdrawing a care plan is a clinical act. A **service-role
caller still can**, because service_role bypasses RLS and no trigger objects.

Scope for **0081** (not yet written): refuse a `status` change on a signed Protocol
when the caller is an application service-role caller, using the discriminator 0075
established — `auth.uid()` null **and** `auth.role()='service_role'` is an application
caller and is refused; `auth.uid()` null with no role claim is the migration owner and
is permitted. No new mechanism; the existing trigger gains one branch.

### FINDING 2 — intake health data is writable at the table, whatever the flag says
Raised by the website addendum's §1, but it is a Master Mission genuine-data finding.
`isIntakeCollectionEnabled()` is `process.env.INTAKE_COLLECTION_ENABLED === 'true'`,
so an unset or unreadable flag means OFF — fail-closed, which is the right direction.
It guards the `/dashboard/intake` page and the save/complete server actions.

It does not guard the tables. Live policies:

| Table | Who may insert |
|---|---|
| `intake_responses` | `Members manage own intake` **[ALL]** |
| `intake_answers` | `Members manage own intake answers` **[ALL]** |
| `intake_sessions` | `Members manage own intake sessions` **[ALL]** |
| `lab_reports` | `Members can insert own lab reports` [INSERT] |

None carries an entitlement or consent condition. **Any authenticated free account can
write clinical health data straight through PostgREST**, bypassing the flag and the
consent gate entirely. Production already holds 4 intake_responses, 90 intake_answers,
1 lab_report and 3 client_cases, so this sits over real records, not hypotheticals.

Gating on "has a case" would be circular — the case is created *at* intake completion
(0067/0068). The non-circular condition is the one the application already applies and
the database does not: **recorded, unwithdrawn consent**. Checked against live data —
`intake_rows_without_consent = 0` of 4, from 27 consent rows across 5 users — so the
rule would lock nobody out.

Scope for **0082** (not yet written): require an unwithdrawn `consent_records` row for
the writing member on intake health-data inserts. Deliberately a separate migration
from 0081: different lane, different grounds for approval (data-protection lawful basis
versus clinical record integrity), and the Founder has said not to mix release contents.

### Website Implementation Mission — the base document is not held
The FINAL OPERATIONAL ADDENDUM supplements a "Website Implementation & Commercial
Launch Mission dated 14 December 2026" and references work packages **W0** and **W9**.
Searched: no repo doc, and `search_session_transcripts` finds no session containing it.
`NI_Website_Design_Handover_Final.zip` **is** present (Downloads, 14 Dec 22:01, 1.86 MB)
and has not been opened. The addendum's protective sections need no design and are
being executed; W0–W9 implementation cannot start from an addendum alone.

---

## §5 — 15 December: Website mission W0, the actual platform reconciled

The full W0–W9 Website Implementation & Commercial Launch Mission (consolidated
edition, 15 December) arrived and is saved verbatim at
`docs/planning/website-implementation-mission.md`. Branch for the work:
`release/website-release-a`, cut from canonical main at `24bf1cc`.

### Catalogue verified independently

Not taken from the previous report. Queried live:

| | |
|---|---|
| `count(*) from supabase_migrations.schema_migrations` | **80** |
| latest version | `20261215004556` |
| latest name | `lead_may_write_the_protocol` |
| frozen migrations present (`case_events_client_authorship`, `protocol_versioning`) | **0** |
| protocols / case team roles | 0 / 0 |

### The public surface that exists today

41 page routes in `apps/web`. Public: `/`, `/about`, `/community`, `/resources`
(+ `/resources/[id]`), `/workshops` (+ `/workshops/[slug]`), `/directory`
(+ `/directory/[id]`), `/apply`, `/support`, `/welcome`, `/labs/galaxy`,
`/legal/{privacy,terms,cookies}`, and the auth routes. Three API routes:
`/api/apply`, `/api/support`, `/api/notify`.

Against the ten handover screens, Release A is **missing**: NI Care, Membership &
pricing, Social impact, the Join journey, NI Knowledge as designed, the member
home, and the NI Care request page. The homepage exists but predates the
handover.

### W6 — the directory audit, done at the database, not at the link

The mission is explicit that *hiding a navigation link is not access control*, so
the question was asked of PostgreSQL rather than of the routes. Every policy on
`public.practitioners`:

| Policy | Command | Roles | USING |
|---|---|---|---|
| `practitioners_service_all` | ALL | `{public}` | `auth.role() = 'service_role'` |
| `practitioner_self_select` | SELECT | `{public}` | `id = auth.uid()` |

There is **no anonymous read and no cross-practitioner read**. An ordinary
authenticated account sees nothing but its own row; `anon` satisfies neither
expression. The withdrawal is genuinely enforced. `practitioner_credentials`,
`practitioner_indemnity`, `practitioner_scope` and
`practitioner_agreement_acceptances` are admin-or-service only; no web route
reads `practitioners` outside `/dashboard/practitioner` and `/dashboard/profile`,
both self-scoped. `practitioner_agreements` is anon-readable with `qual = true`,
which is correct and deliberate: it holds only `category / version / title / body
/ is_current`, the agreement text an applicant must be able to read before
signing. No per-practitioner data, no rates.

**What was actually leaking was discovery, not data.** `apps/web/app/sitemap.ts`
advertised `/directory` at `priority: 0.9, changeFrequency: 'daily'` — the
strongest signal on the whole site — for a page the Founder has withdrawn. And
`robots.txt` was a bare `Allow: /`, offering `/dashboard/`, `/auth/` and
`/labs/` to every crawler. Both fixed on this branch: the sitemap entry is gone,
the directory page carries `robots: { index: false, follow: true }` so inbound
links still resolve, and `robots.txt` now disallows the authenticated surfaces,
`/api/` and `/directory`.

### W4 — the existing interest-capture storage, and why it is not enough

`prospectus_enquiries` exists and is close in spirit: `interests[]`, `timing`,
`contact_name`, `email`, `phone`, `marketing_opt_in` defaulting to **false**
(exactly what D5 demands), `follow_up_status`, `needs_manual_review`, admin-only
RLS. But it is shaped for **organisation** enquiries: `organisation_type`,
`audience`, `size_band`, `organisation_name` and `role` are all `NOT NULL`. An
individual registering interest in NI Membership would have to have five
placeholder organisation values invented for them. That is a different misuse
from the clinical-table misuse the mission forbids, but it is still misuse, and
it would poison the admin view. `support_requests` is closer in shape but is a
help desk, with `description NOT NULL` and an urgency.

So a minimal interest-capture table is genuinely needed. Its scope, access
controls and retention go into the consolidated migration approval request, not
into an applied migration.

The write pattern to reuse already exists: `/api/support` and `/api/apply` both
insert through the service role with server-validated fields and no public
INSERT policy, which is why those tables carry no anon write path.

### W5 — the 100% claim has NOT been removed from the design source

The covering instruction states the public 100% membership contribution claims
*"have now been removed from the design source."* In
`NI_Website_Design_Handover_Final.zip` (14 Dec 22:01, the latest package) they
have not. Five elements carry `data-held="social-impact-100"` —
`home.html:141`, `impact.html:56`, `membership.html:80` and `:127`,
`member.html:100` — each still containing the full claim, and `COPY.md` prints it
four times.

More to the point, and exactly why the mission says *do not rely exclusively on
data-held attributes*: `impact.html:63` renders a 120px pearl orb whose entire
content is the glyph **100%**, and `impact.html:73` lists a bullet reading
`How "100%" was calculated`. **Neither carries `data-held`.** An implementation
that filtered on the attribute would have shipped both. Release A will carry
unquantified purpose statements instead, and the percentage stays out of the
repository until the Founder approves it.

### W1 — the design system is largely already here

The handover's palette is the repository's palette: botanical `#1E2F24`, pine
`#2E4636`, gold-tint `#D9BE86`, sage, and `warm[25] = #F8F6F2` is exactly the
handover's page background. What differs is which cream is the page: the
handover uses `#F8F6F2`, `apps/web` currently leads with `#F4ECDD`. That is a
reconciliation, not a rebuild.

### W1 / clinical §3 — the font dependency, resolved once

`next/font/google` fetches from `fonts.googleapis.com` **at build time** and had
broken three deployments. There were six loader sites across the three apps.
All six are gone. Four **variable** font files now live in
`packages/design-tokens/fonts` — DM Sans, Cormorant Garamond upright and italic,
JetBrains Mono — 154 KB in total, each spanning its whole weight range, replacing
twelve-plus static instances. Taken verbatim from Fontsource 5.3.1, all three
families SIL OFL 1.1, the three licence texts committed beside them and the
packages kept as devDependencies so the provenance is recorded and refreshable.
Every app now calls `next/font/local` through one `app/fonts.ts`; the CSS
variable names and weight ranges are unchanged, so no component had to move.
`*.woff2` is pinned `binary` in `.gitattributes`.

### What the handover actually contains

Ten desktop boards and five mobile boards, the mobile ones being 390 × 844
iframes of the **same** screens — so one responsive implementation, not two.
`canvas.json` carries per-screen design notes and exact board dimensions.
`COPY.md` is the final copy. Real content: the four Ilford workshops, the venue
(15 Albert Road, IG1 1NG), the NI Care five-step flow, the price table, the
membership tiers, the FAQ answers. Placeholders: every NI Knowledge article
(`[Article title]`, `[Author name]`, `[credentials]`), the October workshop
summary, the impact figures, and — the D4 gap — `Natural Intelligence Limited ·
[Company no.] · [Registered office]`.

### D4 — nothing is published today

`grep` across `apps/web/app/legal` and `apps/web/components` for a company
number, registered office, "Companies House" or "Limited" returns **nothing**.
NI currently publishes no statutory disclosure at all. Recovering the real
details from the incorporation documents and the registry is a genuine Release A
blocker, as the mission says.

### D3 — flags still unreadable

Vercel returns 403 on the environment read. Not retried; the error's own
guidance says not to. Five flag values remain unconfirmed, and per the mission an
unreadable flag is not assumed OFF.

### W2 — NI Knowledge was publishing six unsigned clinical articles

The design source rules that every NI article shows a named author, credentials,
a review date and the education-only line, and its own canvas note says the six
older unsigned articles *"stay off until re-authored"*.

They were not off. Queried live: **6 of 6** published `resources` rows have
`author_id` NULL **and** `body` NULL, all published 2026-04-30 —
*A Practitioner's Guide to the Elimination Diet*, *Reading Your Blood Work — What
the Ranges Don't Tell You*, *Supplement Quality: What to Look For*, *The
functional medicine approach to fatigue*, *Understanding your thyroid: beyond
TSH*, *The gut-brain axis*. So `/resources/[id]` rendered a title, a description
and nothing else, attributed to nobody, on subjects where a reader has every
reason to ask who is speaking.

`apps/web/lib/knowledgeAttribution.ts` now gates them: an NI-authored piece — an
article or a guide — is shown only when a named practitioner **and** real body
text stand behind it. Applied at the listing *and* at the detail page, because
hiding something from a list is not withdrawing it. A link out to someone else's
video or podcast carries no body by nature and is deliberately untouched.

Display layer only, exactly like the directory-truth fix: **no row is modified
and no status is changed**, so re-authoring one is a matter of giving it an
author and a body, and whether these six are re-authored or retired stays the
Founder's decision. 11 unit tests, each refusal paired with the same row made
publishable by the one change that should unblock it, so a gate that simply hid
everything could not pass.

### Still open after this pass

* **0082 must be re-scoped.** D1 is explicit that consent alone is not sufficient
  and that an ordinary free account must not gain collection authority merely by
  writing a consent record. The earlier consent-only scope recorded in §4m is
  therefore superseded: the rule must combine authenticated identity, record
  ownership, consent, an authorised collection pathway and a genuine-data
  activation state, across the whole clinical surface — intake responses,
  answers, sessions, document uploads, lab reports, BioHub, observations and
  case creation — not the three intake tables alone. Not written.
* **W2 proper** — NI Care, Membership & pricing, Social impact, the Join journey,
  the member home and the NI Care request page do not exist yet.
* **D4** — no statutory disclosure is published anywhere, and the handover itself
  carries `[Company no.]` and `[Registered office]` as placeholders.

---

## §6 — Consolidated migration approval request (15 December)

As the mission directs, the migration approvals are bundled rather than asked for
one at a time. **Nothing below has been applied. The catalogue stays 80.**

### 0081 — `a_signed_protocol_is_not_an_application_record`

| | |
|---|---|
| File | `supabase/migrations/0081_a_signed_protocol_is_not_an_application_record.sql` |
| Executable statements | 3 — one `create or replace function`, one `comment`, one `create policy` |
| Destructive | **none**: 0 drops, 0 deletes, 0 truncates, 0 `alter table`, 0 grants, 0 revokes |
| Rows touched | **0** — Production holds 0 protocols |
| Proof | 11/11 with it, 4/4 demonstrating the gap without it, real PostgreSQL 17.6 on loopback |
| Harness | `packages/db/src/cockpit/concurrency/protocolLifecycle0081.mjs` |

What it changes: `status` on a signed Protocol becomes a clinical act requiring the
active Lead, `assigned_by` and `rootfinder_session_id` join the frozen set, and
the Lead gains the one authenticated path that 0080 left closed. A service-role
caller is refused outright; a migration running as the table owner still passes.

### 0083 — `interest_registrations`

| | |
|---|---|
| File | `supabase/migrations/0083_interest_registrations.sql` |
| Executable statements | 8 — one `create table`, two `comment`, two `create index`, one `enable row level security`, two `create policy`, two `revoke`, one `grant` |
| Destructive | **none**: 0 drops, 0 deletes, 0 truncates, 0 `alter column` |
| Rows touched | **0** — a new table that collides with nothing |
| Proof | 16/16, PGlite, applied from the migration file itself |
| Test | `packages/db/src/website/interestCapture0083.db.test.ts` (runs in the gate) |

**Exact scope.** One table holding `purpose` (membership / ni_care /
subsidised_care / practitioner_recruitment / workshop), `first_name`, `email`,
`phone`, `source`, `marketing_opt_in`, `follow_up_status`, `follow_up_note`,
`handled_by`, `is_test_data`, `created_at`. Two indexes. RLS on.

**Access controls.** `anon` and `authenticated` hold **no table privilege at
all** — revoked by name, because Supabase's default privileges grant a new public
table to both the moment it exists and revoking from the PUBLIC pseudo-role does
not undo that (the trap 0077 fell into and 0078 repaired). Only `service_role`
holds privileges. Writes go through a server action with server-validated
fields, the pattern `/api/support` and `/api/apply` already use. An admin policy
exists for when a future migration grants the role; today even an administrator
reads through the service role, like every other admin surface. All four
boundary facts are asserted at the GRANT, which Postgres consults before any
policy.

**Security and privacy.** There is no symptom column, no history column, no
document reference, no hardship narrative and no free-text box the enquirer can
type into — the brief forbids the forms from asking, and a table with nowhere to
put it cannot be over-collected into. A test asserts the column list
exhaustively, so a later migration adding `symptoms` fails rather than ships.
`marketing_opt_in` defaults to false. One purpose value, `subsidised_care`,
discloses financial hardship by itself; that is recorded in a column comment and
is why the row is administrator-only and why nothing in this table may reach an
analytics or advertising provider.

**Retention.** `created_at` and `follow_up_status` are what a retention sweep
needs. The sweep itself is deliberately not created: a deletion job on a
schedule nobody has approved would be worse than none.

### 0082 — reserved, not written

Part D1 reserves 0082 for the clinical collection control and is explicit that
consent alone is not sufficient. The rule must combine authenticated identity,
record ownership, consent, an authorised collection pathway and a genuine-data
activation state, across intake responses, answers and sessions, document
uploads, lab reports, BioHub, observations and case creation. The activation
state should extend the existing `testing_mode` switch mechanism rather than
introduce a second one. Scoping, then local proof, then approval — in that order.

---

## §7 — D4: the statutory disclosures, recovered and verified

The brief forbids inventing these and forbids substituting a similarly named
company. Both mattered here, because there is more than one.

**Trail.** The file index named a folder `Our-Companies\Natural-Intelligence\
Automatants Ltd (former name)`, which gave the discriminator. A letter to HMRC
of 23 April 2026 in the same folder is signed by the Founder as Director of
"Natural Intelligence Limited" and states the company "has been dormant since
incorporation and has not traded". The Companies House filings in that folder are
image scans with no extractable text, so the register itself was read.

**Verified at the register** (company page for 12374971, read 15 December 2026):

| | |
|---|---|
| Registered name | **NATURAL INTELLIGENCE LIMITED** |
| Company number | **12374971** |
| Registered office | **5 Felbrigge Road, Ilford, England, IG3 8DN** |
| Status | Active · Private limited Company |
| Incorporated | 23 December 2019 |
| Previous name | AUTOMATANTS LIMITED, 23 Dec 2019 – 10 Feb 2026 |
| Last accounts | made up to 31 December 2025 |

The former-name period matches the local folder and the name-change certificate
of 10 February 2026, and the dormancy matches the HMRC letter — two independent
confirmations that this is NI's company and not another of the same name.

**It is not the only one.** Searching the register for the name also returns
company **08896559** (NATURAL INTELLIGENCE LTD) and company **13778965**, whose
director is a different person entirely. Anyone recovering these details from a
name search rather than from the Automatants link could publish the wrong
company's number. That is the mistake the brief names, and it is a live risk.

### Three things to put to the Founder before anything is published

1. **Jurisdiction is not stated on the register's overview page.** The registered
   office is in England, which makes the jurisdiction England and Wales, but the
   page does not carry the field and the brief says not to infer. The certificate
   of incorporation states it; it is in the folder but unreadable here (scan).
   One line from the Founder settles it.

2. **The registered office is a residential address.** It is already public on
   the register and company law requires it on the website, so publishing it
   breaks nothing. But the website will broadcast it far more widely than the
   register does, and a service address is the ordinary answer. The Founder's
   call, not mine.

3. **The SIC codes describe a different business.** 69201 accounting and
   auditing, 70229 management consultancy, 72190 research and development, 85590
   other education. None is a health or medical activity. NI is about to present
   itself publicly as a health services business. Worth a change at the next
   confirmation statement (next due 22 December 2026 — within the week).

Nothing statutory is published on the site today, so this blocks publication, not
development. The details are recorded here and not yet written into the code.

---

## §8 — The gate was blind in two more ways, and the second one hid failing tests

Widening the unit-test step from `packages/db` to every workspace that declares
one immediately exposed a second gap, and then a third.

**Second: eight test files ran in no release check at all.** The step had always
been labelled "unit tests (packages/db)", so it was not dishonest — but the
verdict line read "VERIFIED — 5 checks, all passed", and `apps/web`'s seven test
files and `packages/galaxy`'s one were not among them. The step now runs every
workspace with a `test` script, and a workspace named in `MUST_TEST` that stops
declaring one **fails** the gate rather than quietly leaving it.

**Third: a test file the runner could not collect.** With `apps/web` finally in
the gate, its reported file count (6) disagreed with the file count on disk (7).
The odd one was
`app/dashboard/intake/hooks/useIntakeAnswers.test.tsx`, excluded by an include
glob of `lib/**/*.test.ts`. It had **never executed once**. The gate now compares
what is on disk against what vitest reports collecting, and names the files when
they differ — so a test that runs nowhere can no longer look like coverage.

### What that recovered test was hiding

Six of its nine tests failed on first execution. Both causes were in the test,
not in the hook — the intake-answer write path itself was never broken:

1. **A stale mock specifier.** The test mocked `@natural-intelligence/db`; the
   hook imports from `@natural-intelligence/db/intake`. `vi.mock` keys on the
   exact specifier, so the real `getOrCreateIntakeSession` ran against a stub
   client, `sessionId` never arrived, and three tests failed on a null session.
   The subpath export was introduced after the test was written, and because the
   test never ran, nothing said so.

2. **Fake timers installed before `waitFor`.** `waitFor` polls on a timer of its
   own, so with fakes installed and never advanced it hangs to the 5-second test
   timeout — and the timeout skips that test's own `useRealTimers()`, leaving
   fakes installed for everything after it. One mis-ordered line failed three
   tests. Fakes are now installed after the session bootstrap is awaited, and
   `afterEach(() => vi.useRealTimers())` means a failure can no longer leak them.

`@testing-library/react` 16 and `jsdom` 25 were added as devDependencies of
`apps/web` — the file's own header had said since it was written that it needed
them. `vitest.config.ts` keeps `lib/**` on the node environment and runs
`app/**/*.test.tsx` under jsdom.

Nine tests now genuinely exercise the per-answer dual write to `intake_answers`,
the 800 ms debounce before "saving" appears, the error state and the retry. That
is the canonical health-record write path, and until today none of it was tested
in any run.

**Gate totals before and after.** 5 checks, 1,899 tests → 8 checks, 2,016 tests
(web 95, db 1,915, galaxy 6), three builds, plus a collected-files check per
workspace.

### Fourth: 157 tests were skipping, and the gate reported only the passes

The collected-files check fired on its first real run and said `packages/db`:
112 on disk, 102 collected, **10 run nowhere**. That was wrong, and the mistake
was mine: vitest prints `Test Files 102 passed | 10 skipped (112)`, and the check
was comparing against *passed* rather than against the parenthesised figure,
which is the number collected. Ten live-database suites that skip when no local
Postgres is reachable were being reported as ten that never ran. Corrected to
read the total.

But the false positive uncovered something real underneath it. Across
`packages/db`, **157 of 2,072 tests skip**, and ten whole files skip:
`src/rls/negative.test.ts` (21 tests), `src/protocols/signingSchema.live.test.ts`
(12), `src/dailypath/liveSchema.test.ts` (14) among them — plus partial skips
inside files that otherwise pass, such as 13 of 18 in
`src/personalisation/userPersonalisation.test.ts` and 6 of 19 in
`src/practitioners/listWorkForInbox.test.ts`.

The gate said `1915 passed` and nothing else. Every progress report in this
session that quoted a test total quoted the passes alone.

The gate now prints, every run and per workspace, how many tests and whole files
were skipped and names the files, with the reason — they need a live database.
It does **not** fail on a skip: these suites are designed to stand down when no
database is reachable, and failing the whole gate whenever the local Postgres is
stopped would make it unusable for ordinary work. But the figure is stated beside
the passing figure from now on, so the passing figure cannot be quoted on its
own.

Worth noting what those ten files cover: RLS negative cases, the signing schema
and the DailyPath live schema. They are among the most security-relevant suites
in the repository, and they are the ones that quietly stand down.

### Fifth, and the serious one: `pnpm test` could write to Production

Chasing why those ten files skip turned up something that is not a verification
problem at all.

**Thirty test files in `packages/db` are gated on nothing but the presence of
`NEXT_PUBLIC_SUPABASE_URL`:**

```ts
const HAVE_DB = !!process.env.NEXT_PUBLIC_SUPABASE_URL
describe.skipIf(!HAVE_DB)(...)
```

They then create and delete real rows — `practitioners`, `intake_responses`,
`lifetracker_goals`, `client_cases`, `case_practitioner_work`,
`practitioner_review_packs`, `practitioner_agreement_acceptances` — with the
**service role**, which bypasses RLS entirely. Whatever project that URL names is
what they write to. On any machine with NI's own environment loaded, that project
is **Production**.

Two of the thirty already demand a second, explicit opt-in:
`signingSchema.live.test.ts` and `leadGovernance.live.test.ts` require
`NI_ALLOW_SIGNING_LIVE_TEST=1`. **The other twenty-eight require nothing**,
including `src/rls/negative.test.ts`, whose teardown deletes by `member_id`.

They skip in this session only because this shell has no Supabase environment.
That is luck, not a control — and it is why I did not set those variables to
"make the skipped suites run". Running them is the hazard.

**What was added.** `src/testing/productionGuard.ts`, wired as a vitest
`setupFiles` entry so it executes before any suite reads the variable. If the URL
names the Production project ref and `NI_ALLOW_PRODUCTION_WRITES=1` is not set,
the variable is withdrawn for the run: every `HAVE_DB` gate goes false and the
suites skip instead of writing. A staging or branch database passes straight
through, because the hazard is Production specifically. It prints loudly when it
fires, so nobody is left wondering why their live suites stood down.

Proven end-to-end, not just by unit test: with
`NEXT_PUBLIC_SUPABASE_URL=https://yftxzvdrxnhwpcnsrktn.supabase.co` set,
`src/rls/negative.test.ts` now reports `21 skipped` and the guard explains
itself. Before the guard it would have created and deleted rows in the live
clinical database. Eight unit tests cover the decision, including that a
truthy-looking opt-in which is not exactly `"1"` does not count.

**This is a stop-gap, and should be named as one.** The suites still cannot run.
The real answer is to port them to the local portable-Postgres harness
(`src/cockpit/concurrency/chainSchema.mjs`), where they would run for real
against synthetic fixtures on every gate run instead of standing down. Thirty
files is a piece of work, and it is now the strongest candidate for the next
verification task — those thirty cover negative RLS, the signing protections and
practitioner authority, which is to say most of what the authority architecture
claims.

---

## §9 — W2 begins: Membership & pricing, and two things found by building it

### The page

`/membership` is built from the handover's approved COPY.md wording, verbatim,
with the held percentage claim substituted. Every figure comes from the typed
catalogue in `@natural-intelligence/db/pricing` — the same one the Founder's
admin preview reads — so a price cannot drift between the public page and the
internal record. No JavaScript: the FAQ is native `<details>`.

Verified in a real browser, not asserted: renders at 1440 and at 375, **no
horizontal overflow** (`scrollWidth` 375 = `innerWidth` 375, zero offending
elements), the care table reflows to stacked rows with per-cell labels on a
phone, and the three tiers show £0 / £19 a month / £190 a year read from the
catalogue.

W1's shared components turned out to exist already — header, compact mobile
nav, footer and cookie banner are in the root layout. They were not rebuilt.

### The held claim, and a guard that does not trust markers

`lib/heldCopy.ts` keeps both the approved wording and the unquantified
substitute that actually renders, with what each is blocked on. `lib/heldCopy.
test.ts` scans every source file in `app`, `components` and `lib` for the claim
— deliberately **not** looking for a `data-held` attribute, because the design
source's own "100%" orb carries none.

It earned itself immediately: it failed on the first draft of the membership
page's own header comment, which quoted the claim it was explaining. The comment
was reworded rather than the test weakened. A claim sitting in a comment is one
copy-paste from the markup.

### `/membership` redirected to sign-in, which is the right default

The middleware's `PUBLIC_ROUTES` is an allow-list, so a new page is invisible
until somebody names it. That is exactly the posture Release A needs — a public
page is a deliberate act — and it is worth recording as a thing that works
rather than a thing that broke. `/membership` is now named, and in the sitemap.

**The approved nav has no Directory.** The handover's header is NI Care ·
Membership · Workshops · NI Knowledge · Our impact, which matches the Founder's
withdrawal of public directory discovery. It is not adopted wholesale yet because
NI Care and Our impact do not exist and the brief requires every navigation link
to reach a valid destination. Membership joins now; Directory leaves when its
replacements land.

### `font-normal` does nothing in this codebase

The design system replaces Tailwind's weight scale with its own —
light / regular / medium / semibold / bold. There is no `normal`, so
`font-normal` emits no CSS whatsoever. It fails silently: the markup says "not
bold", nothing happens, and the element keeps what it inherited.

On this page it left a table cell's description inheriting the browser's bold
`<th>` at weight **700** where the markup plainly asked for 400. It was found by
reading a computed style in the browser, not by looking — which is the trouble
with a class that does nothing: no error, no warning, and the result looks
deliberate.

Thirteen occurrences existed across seven files. Four were mine and are fixed
(confirmed in the browser: 400 and 600, not 700 and 600). The other nine are
recorded as a debt list in `lib/deadClasses.test.ts`, which fails on a
fourteenth. They are **not** fixed in this pass on purpose: most sit inside `<p>`
where inheriting 400 anyway makes them harmless, and three are on live clinical
screens — intake, LifeTracker, RootFinder — which should not be restyled in the
same change as a website page, and deserve their own visual check.

### I shipped the membership page with four dead links

Checked immediately after committing, and three CTAs plus "How NI Care works"
pointed at `/ni-care` and `/membership/interest`, neither of which existed. W2
is explicit that every navigation link must reach a valid destination. Both now
do.

**`/ni-care`** is the approved handover copy — the five steps, the six standards
including "Alongside your GP" and "Human-led", the safety footnote. The price
table is now a shared component used by both pages, so three surfaces (public
care page, public membership page, Founder admin preview) read the one typed
catalogue and cannot disagree about a price.

**`/membership/interest`** collects nothing, deliberately. The table that would
hold a registration is 0083, written and proven but unapplied. A form posting
into nothing would be worse than no form: it would take a person's details,
promise to be in touch and discard them. The page says what is open and what is
not, and offers the free account, which genuinely works today. Its four purposes
match 0083's CHECK constraint exactly, so the form that lands here later needs
no new vocabulary. It is `noindex`: a step inside a journey, not a landing page.

### The nav outgrew its breakpoint

Adding NI Care and Membership took the header to seven links plus two buttons.
At exactly 768px — the `md` breakpoint where the desktop nav appeared — every
multi-word label wrapped, "Apply to join" onto three lines. The desktop nav now
appears at `lg`, and the compact nav covers tablet width. Verified: a single
65px header row at 768, no overflow at 768, 1024 or 1440.

Worth noting how this was found and how it was nearly missed. The first
measurement said "no overflow" and was true — the page did not scroll
sideways, the nav simply wrapped. A numeric check passed while the header
looked broken, which is the argument for looking at the rendered page and not
only measuring it.

### A pipeline lied to me again, in this session, after I fixed the gate

`npx tsc --noEmit | head -5` printed three TS1005 syntax errors and then
`tsc exit=0`, because `$?` after a pipeline is `head`'s status. The same defect
I removed from `scripts/verify.mjs` earlier today, reintroduced by hand in an
ad-hoc command. The errors were visible so nothing was shipped broken, but a
silent version of that command would have reported a clean type-check on a file
that does not parse. Redirect to a file and echo `$?`; never pipe a check.

### The dead-class guard failed the gate, on its own explanation

The first full run after building the two pages came back **NOT VERIFIED**:
`components/care-price-table.tsx` held two occurrences of `font-normal` — both
inside the comment explaining why `font-normal` must never be used. The guard
matched prose.

This is the second time today a guard has caught the comment that documents the
thing it guards, and the two cases resolve differently, which is the point.

For the held percentage claim, the comment was reworded and the test left alone:
a claim sitting in a comment really is one copy-paste from the markup, so
matching prose is correct there.

For a dead class it is not. A class name in prose does nothing — only a class
inside a `className` reaches the browser — and the comment has to name the class
to be worth reading at all. So the guard now strips comments before counting,
which narrows what it checks to what it was always about.

Narrowing a check is how a guard quietly stops working, so it did not go in
alone. Three positive controls went with it: a dead class in real markup, in a
`cn()` call and in a template literal must still count; a dead class in a block
or line comment must not; and stripping line comments must not truncate a URL,
proved both ways. Seven tests, all passing. The debt list is unchanged at nine.

---

## §10 — W6 exposure audit, and migration 0084

"Hiding a navigation link is not access control." So the question was asked
properly: what can a caller with no session actually reach?

### The practitioner surface is sound

`/directory` renders a static "coming soon" page and **queries nothing** — there
is no data path behind the link to control. And no RLS policy on `practitioners`,
`practitioner_credentials`, `practitioner_indemnity`, `practitioner_scope`,
`practitioner_applications`, `practitioner_review_packs` or
`practitioner_agreement_acceptances` admits a caller without `auth.uid()`:
every one resolves to the practitioner themselves, `is_admin()`, or service_role.
`practitioners` carries only `practitioner_self_select` (`id = auth.uid()`) and
the service-role policy.

Table-level SELECT **is** granted to `anon` on all of them, but that is
Supabase's ALTER DEFAULT PRIVILEGES and RLS is on and unforced everywhere, so
the grant admits nothing on its own.

### Two doors standing wider than they need to be

**`practitioner_agreements`** had `using (true)` for `anon`. The `body` column
is the agreement text — scope, terms, whatever commercial wording NI puts in it.

**`post_likes`** had `using (true)` for every role, exposing `profile_id`: which
member liked which post, readable by anyone.

Both tables hold **0 rows**, so nothing has been exposed. Both would leak the
moment they are used, and agreements are the next step of the practitioner
workstream. Not an incident; a permission that is harmless until it isn't.

### 44 functions anon could execute — and why it is not a breach

Most are trigger functions, which Postgres refuses when called directly. Most of
the rest resolve to false with no `auth.uid()`. Three are genuinely callable and
genuinely do something: `complete_practitioner_work`, `set_clinical_notes_on_sex`
and `lock_case`.

Both clinical ones were read line by line and **both already refuse an anonymous
caller**. `set_clinical_notes_on_sex` raises `Authentication required` before it
reads anything. `complete_practitioner_work` never needed an explicit check: its
row filter is `practitioner_id = auth.uid()`, which matches no row when
`auth.uid()` is null, so it raises `Work item not found`.

Nothing is exploitable today. The objection is that the safety rests entirely
inside the function body — relax that filter in some future edit, for a good
reason, by someone who does not know anon holds EXECUTE, and an unauthenticated
caller becomes a clinical actor in the same commit.

### 0084 — PREPARED, NOT APPLIED, and it took three drafts

Two `drop policy` statements, both replaced by a tighter policy in the same
migration. No table, column or data is dropped. 9/9 on PGlite, applying the
migration file itself, every refusal paired with the authorised call that must
still work.

The two failed drafts are the valuable part.

**Draft 1** revoked EXECUTE from `anon`. It changed nothing, because Postgres
grants EXECUTE on a new function to the **PUBLIC** pseudo-role by default, so
anon held it through PUBLIC and not in its own name. This is the same trap 0077
fell into on tables and 0078 had to repair — same shape, different catalogue.

**Draft 2** revoked from PUBLIC. It *also* changed nothing, because Supabase
additionally sets ALTER DEFAULT PRIVILEGES granting EXECUTE to anon directly.
The privilege arrives by two independent routes and dropping one leaves the
other standing.

Production's own ACL settles it:

```
complete_practitioner_work:
  {=X/postgres, postgres=X/postgres, anon=X/postgres, ...}
   ^ PUBLIC              ^ and anon in its own right
```

Both routes are really there. The migration revokes both, then grants EXECUTE
back to `authenticated` and `service_role`. Neither function body is touched.

**Deliberately not revoked:** `is_admin`, `is_practitioner`,
`is_active_practitioner`, `get_my_role`, `has_clinical_case_role`,
`can_access_case_care_profile` and the other identity helpers. They are called
*inside* RLS policies, which evaluate as the querying role — revoking EXECUTE
would make those policies raise instead of returning false, turning a clean
refusal into an error and possibly breaking anonymous reads of published posts
and events. A tidier permission list is not worth a broken policy. A test pins
this: `is_admin` must still be executable by anon after 0084.

---

## §11 — Our impact, where almost every sentence is held

`/impact` is the densest held-copy page on the site. The approved handover makes
four promises and **all four are held**: the headline percentage, the separate
ledger, the annual published figure, and the Impact Report line offering to show
how the percentage was calculated.

None is a softer version of the others. A promise to keep a separate ledger and
publish a figure every year is the same promise made operational — publishing it
would commit NI to an accounting treatment nobody has settled. So three further
statements joined the register, and the page renders substitutes through one
flag. `lib/heldCopy.ts` now holds five.

The handover's visual puts a **100%** orb between the two funding destinations.
The destinations are real and approved; the figure is not. The orb renders as
what membership funds, without a number. Verified in the browser: the rendered
page contains no `100%` anywhere.

### The page told the public something false, and it read beautifully

The one factual claim is how many free workshops NI has run. W2 forbids
inventing workshop statistics, so it is counted from the curated registry rather
than typed. The first version counted every entry with a truthy `date` — and one
entry's date is the string **`'Date TBC'`**, an announced workshop with no date
yet.

The page said NI had run **five** workshops. It has run **four**.

Nothing looked broken. There was no error, no warning, and the sentence was
fluent and specific, which is exactly what makes a wrong number worse than a
missing one. A miscount is an invention with a straight face.

The counting now lives in `lib/workshopRecord.ts` with two rules, both tested:
a workshop counts only if its date parses to a real calendar date, and only if
that date has passed — "has run" is a claim about the past, and a scheduled
workshop has not run. Ten tests, including the one that matters: the real
registry gives **4 held, Ilford, September 2026**, and a companion asserting the
registry has five entries so the exclusion is visibly deliberate. If the
registry changes, that test is what notices the page now says something else.

The page also no longer asserts a number when there is none: with nothing held
it says the workshops are getting under way, rather than "0 so far".

### A test suite that could not be imported

Moving the counter into `lib/` broke it: `workshopRecord.ts` imports a sibling
by `@/`, the app resolves that through tsconfig paths, and **vitest does not
read those**. The suite collected **zero tests**. The run did fail, so nothing
slipped through — but the alias now lives in `apps/web/vitest.config.ts`, which
is the better place than a relative import, because every future lib module
would hit the same wall.

Then the patch adding it failed in its own way worth recording: it guarded the
import with `if (!s.includes('fileURLToPath'))`, having just written that exact
string into the alias line. The guard matched its own output and skipped the
import. Startup error, caught immediately — but it is the third time today a
check has been fooled by text it put there itself.

---

## §12 — D1: migration 0082, the genuine-data gate

### What the defect actually was

An authenticated user can write straight into the intake tables, because the
only thing between them and a clinical record is `member_id = auth.uid()`.
Owning the row is the whole test. The application's collection restrictions live
in application code, and a PostgREST call does not run application code.

D1 is equally clear that consent is not the fix: *"An ordinary free account must
not gain authority to collect genuine clinical data simply by creating a consent
record."* A free account can insert its own consent row — there is a policy for
exactly that — so a consent-only gate is a gate that opens itself. My earlier
consent-only scope for 0082 was wrong and is superseded.

### The real collection surface is six tables, not three

Surveyed rather than assumed. `biohub_entries`, `health_observations`,
`clinical_documents` and `lab_results` **do not exist**; the surface is
`intake_responses`, `intake_answers`, `intake_sessions`, `lab_reports`,
`user_personalisation` and `consent_records`. `client_cases` is already
service-role only, so case creation was never exposed.

### The condition

    authenticated identity   auth.uid() is not null
    record ownership         auth.uid() = the row's member
    appropriate consent      a recorded, unwithdrawn consent
    activation state         genuine collection switched on, OR the member is
                             a designated test identity

The activation state is a new column on `testing_mode` — the switch that already
exists, with its own advisory lock and its own authenticated setter — rather
than a second mechanism with its own table. `set_genuine_collection()` follows
0075's pattern exactly: actor from `auth.uid()`, admin check, the same lock,
refusal codes rather than raises.

It is deliberately **not** subject to `activation_allowed`. That hold governs
testing mode, and requiring the testing hold to be opened in order to see a real
client is backwards.

### What is deliberately NOT gated

**Reading and erasing your own clinical record stay on ownership alone.**

The existing policies are `for all`. Gating them wholesale would have put a
switch between a person and their own health data — unable to read it, unable to
erase it, because an administrator had not flipped a flag. That inverts the
point of the gate. Each `for all` is replaced by four policies so read, write
and erase are visible separately in the catalogue rather than implied.

### The blast radius, measured before a line was written

Every clinical row in Production belongs to a **test** identity, and every owner
has unwithdrawn consent:

| table | rows | test | genuine | consented |
|---|---:|---:|---:|---:|
| intake_answers | 90 | 90 | 0 | 90 |
| intake_responses | 4 | 4 | 0 | 4 |
| intake_sessions | 6 | 6 | 0 | 6 |
| lab_reports | 1 | 1 | 0 | 1 |

So applying 0082 breaks nothing that works today. Test identities keep writing,
walkthroughs are untouched, and there are no genuine clinical records to block.
What changes is the future: a genuine account cannot begin collecting until the
Founder turns the switch on.

### A second finding on the way past

`set_clinical_notes_on_sex` carefully checks that the caller is a practitioner
working on that client's case. But `up_member_update` lets the member write
their own `user_personalisation` row with **no column restriction** — so the
member can write that same clinical column directly, and the RPC's authority
check is decorative.

RLS cannot express a per-column rule, so a trigger does. Only the clinical
column is protected; the rest of the row stays the member's own.

### Raised, not acted on: special category data

`user_personalisation` also holds `religion` and `biological_sex` — special
category data under UK GDPR — and **6 of its 10 rows belong to people with no
recorded consent**. Gating those on consent would lock six people out of their
own settings over a question that is the Founder's to answer, not a migration's.
It belongs to D5 and is listed there.

### Proof: 20/20 on PGlite, applying the migration file

Including the two that matter most — a genuine account with consent is refused
while collection is off, and writing yourself a consent record does not open the
gate — each paired with the positive that must survive.

Two of my own mistakes on the way, both caught:

- The shim's `auth.jwt()` used `coalesce` without `nullif`. Once a setting has
  been set and gone out of scope, `current_setting` returns an **empty string**,
  not null, and `''::jsonb` raises. Supabase's real `auth.jwt()` guards this;
  my shim did not.
- Fixing that, the patch wrote `$$` into a `String.replace` **replacement
  string**, where `$$` is the escape for a literal `$`. The dollar-quotes
  collapsed to `$` and the whole shim stopped parsing. A replacer function
  fixes it. Worth remembering for every future SQL patch script in this repo.

---

# §13 — THE CONSOLIDATED FOUNDER PACK

Everything that genuinely needs the Founder, in one place, each with what to do,
where, and why it cannot be done without him. Routine engineering is **not**
listed here. Current as of this session.

## A. Four migrations, written and locally proven, none applied

Catalogue stays **80**. Each has its own PGlite proof applying the real
migration file, and each is applied individually with verification between.

| # | What it does | Proof | Destructive statements |
|---|---|---|---|
| **0081** | A signed Protocol's status is clinical — stops service-role archival or alteration of signed content | 11/11 | none |
| **0082** | Genuine clinical collection requires identity + ownership + consent + activation, not ownership alone | 20/20 | 6, all policy/trigger replacements with immediate successors |
| **0083** | A table to hold interest registrations, with no column that could hold a symptom | 16/16 | none |
| **0084** | An anonymous caller holds no clinical EXECUTE; two policies stop answering `true` | 9/9 | 2, both policy replacements |

**What applying them changes for you, in plain terms:**

- **0081** — nothing you can see. It closes a path by which the application's
  own service role could alter a Protocol a practitioner had signed.
- **0082** — nothing stops working. Every clinical row in Production belongs to
  a test identity, so your walkthroughs continue. A **genuine** account cannot
  begin clinical collection until you turn the switch on, which is the point.
- **0083** — nothing until the interest form is built on it. `/membership/interest`
  currently collects nothing on purpose.
- **0084** — nothing you can see. Least privilege, not an incident.

**Why it needs you:** applying a Production migration is reserved to you under
§B3 of the Master Mission. Nothing else about these is outstanding.

## B. Your company's details, for the footer that now carries them

The footer publishes **Natural Intelligence Limited · Company number 12374971 ·
Registered office 5 Felbrigge Road, Ilford, England, IG3 8DN** — verified at the
register through the previous-name link to AUTOMATANTS LIMITED, because the
register returns at least two other UK companies under near-identical names.

Three things only you can settle:

1. **Jurisdiction wording.** The register's overview page carries no such field
   and your incorporation certificate is an image scan. "Registered in England
   and Wales" is almost certainly right, but it is not published until you say
   so — the clause is simply omitted rather than guessed.
2. **Service address.** The registered office is residential. It is already
   public on the register, but the website broadcasts it considerably further.
3. **SIC codes**, before the confirmation statement due **22 December 2026**:
   currently 69201 accounting, 70229 consultancy, 72190 R&D, 85590 education.
   **None is a health activity.** There is a natural moment this week to change
   that if NI's actual trade is about to be healthcare.

## C. Administrative MFA — the genuine-data gate

**Do:** enrol two factors at `admin.natural-intelligence.uk/security`, and store
the recovery codes in `C:\_Vault-Secrets`.

**Why:** an administrative session can reach every clinical record NI holds.
Until that session is protected by more than a password, genuine family health
data should not enter the system. This is a prerequisite, not a nice-to-have.

## D. The four test aliases

`ni-test-casetaker@`, `ni-test-lead@`, `ni-test-specialist@`,
`ni-test-client@` — configured and reachable, then confirmed to me before any
Production account is provisioned.

**Why:** the authenticated end-to-end walkthrough cannot be run with invented
addresses, and provisioning accounts on addresses that do not receive mail
leaves unverifiable identities in Production.

## E. The five environment flags

Vercel still returns **403** on environment reads, so their actual Production
values remain **unconfirmed**. Part D3 is explicit that an unreadable flag must
not be inferred to be off, and it has not been.

**Do:** either grant the integration environment-read access, or read the five
values in the Vercel dashboard and paste them here.

## F. Clinical validation A–D

**Why it is not yours:** these are clinical judgements requiring a qualified
practitioner. They should not be signed off by the Founder in that capacity.

## G. Insurance

Indemnity and cyber quotations. Required before genuine professional care, not
before the website.

## H. Six NI Knowledge articles

Published, NI-authored, with no named practitioner and no body text. They are
gated out of the public library on the branch. **Re-author or retire?**

## I. A privacy question, not an engineering one

`user_personalisation` holds `religion` and `biological_sex` — special category
data under UK GDPR — and **6 of its 10 rows belong to people with no recorded
consent**. That is existing data, not something a migration created.

Deliberately not fixed in 0082: gating those columns would lock six people out
of their own settings over a lawful-basis question that is yours. It belongs
with the ICO registration and privacy-notice work in D5.

## What is NOT waiting on you

The website pages, the migrations' authorship, the audits, the test suites, the
security corrections, the statutory footer, the held-copy register — all done or
in progress, none of it blocked.

---

# §14 — Migrations 0081 and 0083 applied; 0084 held at the dialog; 0082 revised

## The catalogue number is not the file number

Worth stating before anything else, because it will mislead otherwise. The
catalogue counts **applied** migrations. With 0082 held:

| action | file | catalogue |
|---|---|---|
| applied 2026-12-17 | 0081 | 80 → **81** |
| applied 2026-12-17 | 0083 | 81 → **82** |
| awaiting the dialog | 0084 | 82 → 83 when it lands |
| revised, unapplied | 0082 | — |

So "catalogue 83" will mean *file 0084*. This is the explicit record of
non-consecutive application the directive asked for.

## 0081 — applied, verified

`20261217191041`. After application: `status`, `assigned_by` and
`rootfinder_session_id` all named in the guard; the Lead lifecycle policy
present as UPDATE to authenticated; three triggers still on `member_protocols`;
0 protocol rows, unchanged; clinical rows 90/4/6 unchanged; hold closed.

The comment said "four triggers" and only three are on the table. Both are
right — the fourth, `trg_signed_protocol_items_immutability`, is on
`member_protocol_items`. Checked rather than assumed, because a trigger count
that drops after a migration is exactly the sort of thing one should not wave
through.

## 0083 — applied, verified

`20261217191148`. RLS on; **anon and authenticated hold no privilege at all**;
service_role holds the full set; both policies present; no clinical, symptom,
history, document or hardship column exists; 0 rows.

The directive also asks for server-side validation, rate limiting, duplicate
handling, a privacy notice and truthful acknowledgements. Those are properties
of the *form*, not the table, and belong to W4 — the table's contribution is
that there is nowhere to put what the form must not ask for.

## 0084 — held at the Supabase confirmation dialog

Two `drop policy` statements make it a destructive operation, so Supabase asks
for confirmation. The first attempt expired after ten minutes; the second was
left overnight and timed out after 27 hours. State checked afterwards and
**nothing partially applied**: catalogue 82, anon still holds EXECUTE on all
three functions, both old policies still present, both new ones absent.

Before application, the directive's two 0084 requirements were discharged:

**Legitimate consumers traced.** `complete_practitioner_work` is called through
an authenticated client in `completeWorkItem.ts`; `set_clinical_notes_on_sex`
through an authenticated client in `setClinicalNotesOnSex.ts`;
`practitioner_agreements` is read by `getCurrentAgreement`, behind sign-in;
`post_likes` is read in the community page **only inside `if (user && …)`** and
filtered to the current user, on posts the page has already filtered to
`status='published'` — which is exactly what the replacement policy permits. No
access regression.

**The `lock_case` finding, resolved.** It is SECURITY INVOKER, so it carries no
privilege of its own; it reads and writes nothing; its advisory lock is
transaction-scoped while PostgREST commits each RPC in its own transaction, so
an anonymous caller cannot hold it past the request; and **nothing in the
application calls it at all**. Not exploitable. Revoked as least privilege, not
as an incident fix.

## 0082 — revised against §2

### What the first candidate got wrong

Two defects, both named in the directive, and both fair:

1. **It treated a test designation as proof the data was synthetic.** It is not.
   `is_test_data` says who an account is *for*, not what someone has typed into
   it. A test-designated account can hold a real person's real symptoms and the
   flag would neither stop it nor notice.
2. **Turning genuine collection on would have authorised every registered
   account holding a consent row.** That is a switch, not a pilot. The Founder
   wanting to collect his own health data is not a decision to start collecting
   everyone's.

### The condition now

Consent, ownership and authenticated identity as before, and then **exactly one
of two disjoint pathways**, each with its own activation control:

- **synthetic** — a designated test identity, **and testing mode actively ON**
- **genuine** — explicitly pilot-eligible, **not** a test identity, **and
  genuine collection ON**

`not is_test_data` on the genuine branch is what keeps genuine clinical
information off the test override: no account can be synthetic for one purpose
and real for another. Requiring `testing_mode.enabled` on the synthetic branch
is the directive's "subject to the existing activation controls" — previously a
test identity could collect whether or not anyone had switched testing on, which
is how a designation came to be mistaken for proof.

Pilot eligibility is **per person**, because consent is per person and a pilot is
a list of people rather than a state of the world.

### What applying it stops, stated plainly

Both controls are OFF in Production and the testing activation hold is closed, so
after 0082 **no account can have clinical data collected until the Founder
acts** — including the test identities that own all 101 existing clinical rows.
The walkthrough path closes until testing mode is switched on, which needs the
hold opened first.

That is the directive's intent rather than a side effect, but it changes
something that works today. Reopening the synthetic path is two authorised
operations that already exist; no migration is needed to reverse it.

### Beyond RLS, as §2 required

| path | finding |
|---|---|
| `complete_intake_with_case` | SECURITY **INVOKER** — RLS applies, condition governs it |
| `set_clinical_notes_on_sex` | SECURITY **DEFINER** — bypasses RLS, so a trigger governs it |
| `handle_new_user` | SECURITY DEFINER, touches `user_personalisation` but writes **no** clinical column. Checked, so signup is unaffected |
| storage `lab-reports` | **a real gap** — "Members can upload own lab reports" tested ownership and nothing else, so a member refused the `lab_reports` row could still upload the PDF. Row and file now answer to the same rule |
| service_role | left alone — it is the authorised application pathway |

### Nobody grants themselves authority

`Users can update own profile` carries **no column restriction**, so without a
guard a person could set their own `is_test_data` or eligibility. Rather than add
a second trigger, the **existing** `guard_profile_test_designation` was extended
to watch both columns, keeping its 0075 caller test, its advisory lock and its
audit record.

### Still deliberately not gated

Reading your own record, erasing your own record, and deleting your own uploaded
file stay on ownership alone. A switch between a person and their own health
data inverts the point of the gate.

### Proof: 34/34, applying the migration file

Three of my own mistakes on the way, all caught by the suite:

- The shim inlined `select … from profiles` inside a policy **on** `profiles`.
  Postgres refuses that outright — *infinite recursion detected in policy for
  relation "profiles"*. Production reads admin-ness through the SECURITY DEFINER
  `is_admin()` for exactly this reason; that is not a style choice.
- Four security assertions came back **allowed**, and the tell was
  `.toMatch() expects a string, but got object` — `null` is `typeof object`. The
  cause: an UPDATE **reads before it writes**, and with RLS on and no SELECT
  policy the row is invisible, so the statement matches zero rows, raises
  nothing, and a BEFORE trigger never fires. A refusal and a silent no-op look
  identical from the client. Worth remembering: *an UPDATE that matches nothing
  is not an error.*
- `service_role` was created without `BYPASSRLS`, so its tests would have passed
  by matching zero rows rather than by being refused — passing for the wrong
  reason, which is worse than failing.

---

## §15 — The interest journey, end to end (19 December 2026)

### What changed from a backend into a journey

0083 created a table. This section is the part a person can actually reach: a
form, a validated write path, and a place in the Cockpit where the result lands.

| piece | file | state |
|---|---|---|
| validation | `apps/web/lib/interestValidation.ts` | pure module, 16 tests |
| write path | `apps/web/app/api/interest/route.ts` | rate-limited, duplicate-aware |
| the form | `apps/web/components/interest-form.tsx` | notice at point of collection |
| the page | `apps/web/app/membership/interest/page.tsx` | form replaces the holding notice |
| the queue | `apps/admin/app/(protected)/enquiries/page.tsx` | admin-only, test rows badged |

### Verified in a real browser, not inferred

Dev server on 3101, every refusal exercised against the running route:

| submitted | answer |
|---|---|
| `symptoms: 'headaches'` | 400 — `Unexpected field: symptoms` |
| `hardship: 'x'` | 400 — `Unexpected field: hardship` |
| no email and no phone | 400 — asks for one |
| `purpose: 'intake'` | 400 — `Unknown purpose` |
| `email: 'nope'` | 400 — does not look right |
| no first name | 400 — asks for it |
| a complete registration | 201, row written |
| the same thing again | 200 `duplicate: true`, **no second row** |
| same address, other purpose | 201 — correctly not a duplicate |

The clinical and hardship refusals are the §1 requirement that the forms must
not solicit clinical information or hardship narratives. They are enforced by
rejecting unknown keys outright rather than by ignoring them, so a field nobody
anticipated is refused too.

### Two defects found by doing it rather than reading it

**1. Every public API route was redirecting anonymous callers to sign-in.**

`middleware.ts` matches `/api` as well, and its allow-list fails closed, so an
anonymous `POST /api/interest` was answered with a 307 to `/auth/login`. `fetch`
follows that, so the browser saw **200 and an HTML login page** while the
submission went nowhere — a failure that looks exactly like success.

This was not only the new route. `/api/support` states in its own header that
unauthenticated submission is deliberate for Phase 1, and `/support` is a public
page, so **the public support form has been silently dropping anonymous
enquiries in Production**. Verified before claiming it: all four of
`/api/interest`, `/api/support`, `/api/apply` and `/api/notify` landed on
`/auth/login`. `/api/interest` and `/api/support` are now named in the
allow-list; `/api/apply` and `/api/notify` deliberately are not, because
`/apply` is behind sign-in and its callers already hold a session.

**2. Two Tailwind classes that emit no CSS.**

The error message used `bg-feedback-error-surface` and
`text-feedback-error-text`. The design tokens define no `feedback` scale at all,
so an error would have rendered unstyled — the same silent failure as
`font-normal`. Caught by grepping for existing usage before wiring the component
in: the only two occurrences in the repository were my own. Replaced with the
`red-*` scale the repo actually uses, and both names added to the dead-class
guard so they cannot return.

### The two rows in Production

Verifying the journey required writing to the live table. Two rows exist,
`VERIFYDELETE / verify-delete-me@example.invalid`, both now
`is_test_data = true` with a note saying they are safe to delete. They are kept
rather than removed so the Founder can see the pipeline working; the Cockpit
badges them **Test** so they can never be mistaken for a person waiting for a
reply. Remove with:

```sql
delete from public.interest_registrations
 where email = 'verify-delete-me@example.invalid';
```

### What is NOT proven

The Cockpit view is **UI connected, not authenticated end-to-end verified**. It
compiles, it is in the admin build (37 routes, up from 36) and its authority
check is the same `profiles.role = 'admin'` guard every other admin page uses —
but nobody has signed in as an administrator and looked at it, because that
needs the Founder's own session. That distinction is the one §9 asks for and it
is not being blurred here.

### Gate

`node scripts/verify.mjs` — real exit **0**, VERIFIED, 8 checks:
type-check 6/6; web **143** passed / 12 files (was 127/11); db 1,966 / 105 with
**157 tests in 10 whole files skipped and reported as skipped**; galaxy 6/1;
builds admin **37**, care 23, web **55** routes.

---

## §16 — 19–20 December: the support hotfix, 0084, and the defect in 0082

Three authorised pieces. Two shipped, one held with a reason.

### 16.1 The support hotfix — LIVE at `da3e616`

Released from canonical main on its own branch, carrying nothing from the
website work. `503c88e..da3e616`, fast-forward, five files.

The defect, restated from the code rather than from the symptom:
`middleware.ts`'s matcher covers `/api`, and `PUBLIC_ROUTES` fails closed, so
an anonymous POST was answered with a 307 to `/auth/login`. `fetch` follows
redirects. The caller therefore received **HTTP 200 and an HTML login page**,
and every caller checked `res.ok`. `res.ok` was true.

Two live victims, both confirmed against the deployed site:

| route | caller | consequence |
|---|---|---|
| `/api/support` | the public `/support` page | anonymous enquiries shown a confirmation panel and discarded |
| `/api/notify` | the signup **server action**, by fetch to its own public URL | member signup notifications silently dropped |

`/api/notify` was deliberately **not** allow-listed: it sends mail with no
authentication check, so that would have handed anyone an open mailer. The
server action now calls `sendEmail(memberSignupEmail(...))` directly. The route
is left in place with no callers.

`/api/apply` stays closed. It returns 401 without a session by design.

Allow-listing alone would have fixed today's redirect and left the class
intact, so `apps/web/lib/postJson.ts` replaces the `res.ok` check on both
public forms: success requires the response **not to have been redirected**, to
be **JSON**, and to carry the route's own **`{ ok: true }`**. A redirect is
named as a redirect and logged.

Verified with redirects NOT followed, local and then live:

| probe | before | after (live) |
|---|---|---|
| `POST /api/support` `{}` | 307 → `/auth/login` | **400** `{"error":"Required fields missing"}` |
| `POST /api/apply` | 307 | 307 — still closed |
| `POST /api/notify` | 307 | 307 — still closed |
| `GET /dashboard` | 307 | 307 — boundary intact |
| `GET /support` | 200 | 200 |

In the browser the form now shows the server's own *"Invalid email address"*
instead of a success panel. Every payload was deliberately invalid, refused by
validation before any insert: `support_requests` holds 1 row, from May 2026,
**0 created in the last 3 hours**.

Deployments on `da3e616`: web `dpl_DqUW82MTTkx7EL7E3RLktbhKthPW`, admin
`dpl_FZaxxvyCqDmCmW3eZ1WhciifvEas`, care `dpl_Fxgz7vSUiDPWfWAk5TxxQtAM3eVT` —
all READY, all production target.

### 16.2 Migration 0084 — APPLIED, catalogue 82 → 83

Contents byte-identical to the tested candidate: blob `27a9d47a`, unchanged
since `7ec34b7`. (The `27a9d47a` recorded earlier is the git blob SHA-1, not a
sha256 of content — reconciled rather than assumed.)

Destructive statements: two `drop policy if exists`, each immediately followed
by its replacement. No DELETE, TRUNCATE, DROP TABLE or DROP COLUMN. Both
affected tables held **0 rows**, so nothing could be hidden.

The dual-grant trap was real and visible in the ACL before applying:

    complete_practitioner_work  =X/postgres | anon=X/postgres | ...
                                ^^^^^^^^^^^   ^^^^^^^^^^^^^^^
                                PUBLIC        and anon in its own right

After:

| function | anon | authenticated | service_role |
|---|---|---|---|
| `complete_practitioner_work` | **false** | true | true |
| `set_clinical_notes_on_sex` | **false** | true | true |
| `lock_case` | **false** | true | true |

The identity helpers 0084 deliberately left alone — `is_admin`,
`is_practitioner`, `is_active_practitioner`, `get_my_role` — all still
EXECUTE-able by anon, so no RLS policy raises instead of returning false.

**The `lock_case` finding, resolved explicitly.** It is SECURITY **INVOKER**,
and it has no application callers: every TS match was the substring inside
`trg_b`**`lock_case`**`_event_rewrite`. Its real callers are
`perform public.lock_case(...)` inside other database functions and triggers
(0071, 0072, 0073, 0075), whose roles — `postgres`, `authenticated`,
`service_role` — all retain EXECUTE. Revoked from anon as least privilege, with
no consumer affected.

### 16.3 Migration 0082 — HELD. The guard refused the practitioner it protected

§2 asked for verification of "privileged server-side and RPC write paths, not
merely RLS policies". That condition is where it failed.

The guard allowed a write to `clinical_notes_on_sex` only when `auth.uid()` was
null, reasoning that `set_clinical_notes_on_sex` "runs as the owner".
`SECURITY DEFINER` switches `current_user`. It does not touch the session GUC
that `auth.uid()` reads:

    auth.uid() = current_setting('request.jwt.claim.sub')   -- read from Production

So the RPC reaches the trigger carrying the **practitioner's own uid**, and a
guard keyed on *how* the write arrived cannot tell it from a direct write. And
`set_clinical_notes_on_sex` raises `Authentication required` when `auth.uid()`
IS null — so the function and the trigger demanded opposite things and **no
caller could satisfy both**.

Proven on PostgreSQL 17.6, local and disposable, before changing anything:

    TEST A  practitioner, through the RPC
    ERROR:  clinical_notes_on_sex is written by a practitioner through
            set_clinical_notes_on_sex, not directly
    PL/pgSQL function set_clinical_notes_on_sex(uuid,text) line 11

The error is raised *inside* the function, at its own INSERT.

The correction checks the **authority** — a practitioner holding work on this
client's case — which is the condition the RPC itself enforces and the only
form that survives being reached by two routes. The hole 0082 exists to close
stays closed.

| | original guard | corrected |
|---|---|---|
| practitioner via the RPC | **refused** ✗ | allowed ✓ |
| member writes own clinical column | refused ✓ | refused ✓ |
| unrelated practitioner | never reached | refused ✓ |

**The suite claimed to cover this and did not.**

    it('the practitioner pathway still writes the column')
      await db.exec(`update ... set clinical_notes_on_sex = 'by the owner'`)

A bare `exec` with no JWT — so `auth.uid()` was null and it took the one branch
the guard waves through — against a harness that never created
`set_clinical_notes_on_sex`, `client_cases` or `case_practitioner_work` at all.
It was named for the pathway it refused. Renamed to what it tests; the harness
now builds the care spine and Production's real RPC.

Checked both ways: against the original guard the new practitioner test fails
with *"the treating practitioner was locked out of the clinical column"*;
against the corrected guard the file is **37/37**.

One test asserts the column **did not move** rather than asserting a refusal:
`up_member_update` makes the row invisible to an unrelated practitioner, so the
UPDATE matches nothing and the trigger is never reached. RLS stops it a layer
earlier. Asserting an exception there would have been asserting the wrong
layer.

### 16.4 Gate

| | hotfix branch (`da3e616`) | website branch (`60b2940`) |
|---|---|---|
| verdict | VERIFIED, 5 checks | VERIFIED, 8 checks |
| type-check | 6/6 | 6/6 |
| web | *not in this branch's gate* — run separately: 84 tests, 6 files | 152 passed, 13 files |
| db | 1899 passed, 101 files | 1969 passed, 105 files |
| db skipped | not reported by this gate | **157 tests, 10 whole files, named** |
| builds | admin 36 / care 23 / web 50 | admin 37 / care 23 / web 55 |

Canonical main's gate runs unit tests in `packages/db` only, so the hotfix's own
nine `postJson` tests would not have run in it. They were run directly rather
than left unproven, and the gate fix was **not** cherry-picked: that commit
(`b6c7a42`) also carries 0083, knowledge attribution and lockfile changes, which
have no business in a hotfix.

**PGlite vs real PostgreSQL, reconciled.** `collection0082.db.test.ts` runs on
**PGlite**, in-process, applying the migration file itself. The A–H concurrency
matrix and this session's `auth.uid()` proof ran on **real PostgreSQL 17.6**,
portable, at `127.0.0.1:55432`, stopped afterwards and its probe database
dropped. PGlite proves a migration's logic without a server; it is not a
substitute for the concurrency work, and neither was ever run against
Production.

### 16.5 Safety

Before running the db suite: confirmed by probe that vitest does **not** inject
`packages/db/.env.test.local` into `process.env` — every Supabase variable
unset inside the test runtime, so the 28 suites that gate on
`NEXT_PUBLIC_SUPABASE_URL` skip and cannot reach Production. Canonical main has
no production guard; the website branch does.

Testing mode OFF, activation hold closed, both re-read after 0084.

---

## §17 — 0082 applied; the recruitment dead end; Protocol made usable

### 17.1 Migration 0082 — applied, catalogue 83 → 84

Authorised on the corrected text. Pre-flight: the file's blob was identical at
`126c063`, at HEAD and in the working tree (`f1f5a529ee7b`) — what was tested
is what was applied. Working tree clean.

Every potentially destructive statement, and what follows it:

| line | statement | immediately followed by |
|---|---|---|
| 258 | `drop policy "Members manage own intake"` | four replacement policies |
| 278 | `drop policy "Members manage own intake answers"` | four replacement policies |
| 298 | `drop policy "Members manage own intake sessions"` | four replacement policies |
| 318–319 | `drop policy` ×2 on `lab_reports` | two replacement write policies |
| 336 | `drop policy` on `storage.objects` | replacement upload policy |
| 413 | `drop trigger guard_clinical_notes` | recreated three lines later |
| 454 | `update public.testing_mode` | **inside `set_genuine_collection`'s body**, not a top-level statement — applying the migration changes no switch |

**Records preserved.** Counted before and after; every figure identical:
`intake_answers` 90, `intake_responses` 4, `intake_sessions` 6, `lab_reports` 1,
`user_personalisation` 10 (1 with a clinical note), `profiles` 11,
`consent_records` 27, `case_practitioner_work` 3.

**Switches after.** `testing_mode.enabled` false, `genuine_collection_allowed`
false (new column, default false), `activation_allowed` false,
`genuine_pilot_eligible` true for **0** profiles. The switch authorises nobody
by itself and nobody has been made eligible.

**The three confirmations the Founder asked for**, answered from the diff
between the original and corrected guard — which touches
`guard_clinical_notes_column` and nothing else:

- *No service-role bypass introduced.* The `v_actor is null → return new`
  branch is behaviourally identical to the draft already reviewed; only the
  expression was lifted into a local. Service-role capability on this column
  is unchanged from before 0082, when no guard existed at all.
- *No unauthorised clinical writing.* Exactly one allowance is added: a caller
  holding `case_practitioner_work` on this client's case — the identical
  condition `set_clinical_notes_on_sex` already enforces internally. It grants
  nothing the RPC did not already grant, and still strictly narrows the
  pre-0082 position in which any member could write their own clinical column
  unchecked.
- *No genuine-data collection bypass.* The diff does not touch
  `may_collect_clinical_data`, the intake tables, `lab_reports`, storage, or
  either switch. Worth stating plainly: `user_personalisation.clinical_notes_on_sex`
  sits behind **practitioner case authority**, not behind the collection gate.
  That boundary is unchanged by 0082 and is deliberate — a practitioner's note
  on an existing case is not collection from the client.

**Behaviour proved against Production itself**, inside a `DO` block whose
trailing `RAISE` rolled the whole thing back, so nothing could persist in any
branch — including the branch where the write is allowed:

```
treating practitioner : ALLOWED
client (own column)   : REFUSED: clinical_notes_on_sex may be written only by
                        a practitioner working on this client's case
unrelated identity    : REFUSED: (same)
```

Re-counted afterwards: 10 rows, 1 with notes, **0** rows matching `probe%`.

**A consequence to carry forward.** 0082's own header states it: with both
activation controls off, no account can have clinical data collected until the
Founder acts, and that includes the test identities owning the existing
clinical rows. The intake write path is a browser Supabase client carrying the
user's session, so it is gated. Reopening the synthetic path is two authorised
operations and needs no migration.

### 17.2 The public practitioner recruitment journey was a dead end

W4 built the capture the 17 December directive asked for — basic professional
contact only, `practitioner_recruitment` already a valid purpose with a
matching CHECK constraint in 0083, the detailed application preserved behind
authentication. It was never reachable. The navigation's "Apply to join"
points at `/apply`, and `/apply` offered an anonymous visitor exactly two
options: create an account, or log in. The lighter route existed and nothing
led to it.

`/apply` now also offers it. Verified on desktop and mobile; no console errors.

The endpoint was probed with payloads the server must reject, so that
reachability could be proved without creating a record:

| probe | answer |
|---|---|
| missing first name | `400 {"error":"Please tell us your first name"}` |
| `symptoms` field added | `400 {"error":"Unexpected field: symptoms. This form collects contact details only."}` |
| no email and no phone | `400 {"error":"Please give us an email address or a phone number so we can reply"}` |

JSON in every case, so the route is reached rather than redirected.
`interest_registrations` afterwards: 2 rows, **0** created in the last two
hours, 0 of purpose `practitioner_recruitment`. The two retained test
enquiries are untouched.

### 17.3 Plan / Protocol — recovered onto the applied schema

The stub said the editor "sits on an unmerged branch alongside migration 0061,
which is deliberately unapplied". The first half was right. The second half
described the wrong blocker: `protocol_version_items` is **live**, created by
applied 0079, with 0080 adding the Lead write authority. The table was never
waiting on 0061.

Controlled integration, not a merge. Recovered from
`feat/protocol-adoption-signing`: `versionItems.ts`, `workspace.ts`,
`index.ts`, three test files and the PGlite scaffold. **Not** recovered:
`0061_protocol_version_items.sql`. Both freezes verified absent afterwards.

All 17 columns of the frozen 0061 table definition are identical to the live
table, so the recovered code's schema assumptions hold exactly.

The database suite was re-pointed from the frozen file to the applied pair,
which required three additions to the harness, each copied from Production
rather than approximated:

- `practitioner_eligibility(uuid, text)` — the role-aware form 0079/0080 call,
  over the same `test.eligible` GUC the existing stub uses
- `is_active_case_lead(uuid)` — copied from the live definition; a looser stub
  would have passed these tests against authority Production does not grant
- `auth.role()` — 0079 distinguishes a service-role caller (refused) from a
  migration running as table owner (permitted maintenance); the harness had no
  way to express the difference

**89 protocol tests pass**, 12 skipped (live-schema, no credentials). The 27
database tests now prove the rules against migrations that are actually
applied.

New: `caseProtocols.ts` — load, draft, add/edit items, sign — plus 12 tests.
Three things it gets right that are easy to get wrong:

1. `assigned_by` is set on every draft. The practitioner read policy is
   `assigned_by = auth.uid()`, so a Lead drafting without it could not read
   their own draft back: the row would exist and be invisible to its author.
2. Every **write** uses the practitioner's own client, so `is_active_case_lead`
   actually runs. The admin client is used for exactly one read —
   `client_cases`, which has no practitioner SELECT policy at all — and only
   after the gate has authorised. Writing with it would have been easier and
   would have silently removed the Lead check from every operation.
3. The signing UPDATE is guarded on `signed_at is null`, so a concurrent
   signature cannot be overwritten.

The care workspace page and its editor are built on this: draft, add and
remove items, and sign, with `deriveWorkspace` deciding what may be done and
the server actions re-checking all of it. `/cases/[caseId]/plan` builds as a
real 4.09 kB route.

### 17.4 The signed Protocol would not have reached the client

`/dashboard/dailypath/[protocolId]` read items from `protocol_items` filtered
by `template_id`. That is the **template's** generic content — correct for the
self-serve programmes a member starts, wrong for a Protocol a practitioner
drafted and signed on a case. A case Protocol has no `template_id`, so the
query filtered on null and returned nothing: a signed clinical plan would have
rendered as an empty programme, with no indication anything was missing.

Three states now, kept apart:

| state | what the client sees |
|---|---|
| signed case Protocol | its own version items, via `getSignedProtocolItems`, which asserts usability |
| unsigned case Protocol | "Your plan is being prepared" — a draft is not the client's plan |
| self-serve programme | the template items, exactly as before |

### 17.5 Gates

Interim gate on the `/apply` change: **REAL EXIT CODE 0 — VERIFIED, 8 checks**
(type-check 6/6; web 152 passed/13 files; db 1969/105; galaxy 6/1; three
builds). Type-checks after the Protocol work: `packages/db` 0, `apps/care` 0,
`apps/web` 0. `apps/care` production build exit 0.

### 17.6 What is still not proved

No authenticated end-to-end walkthrough of the new Protocol workspace has been
performed, because it needs a practitioner session on a real case and the four
`ni-test-*` aliases remain outstanding. What is proved: the rules, against the
applied schema; the builds; and the authority model by inspection. What is not:
a human driving it. That gap is now the largest single blocker to internal
proof, and it is a Founder dependency rather than engineering work.

---

## §18 — Operational acceptance: 0081 in the harness, and the activation request

### 18.1 The schema gap the Founder named was real, and it was exactly one migration

The instruction was to verify "against the current applied schema through 0084, not merely
0079/0080". Checked rather than assumed: a grep for `member_protocols`,
`protocol_version_items` and `protocol_items` across the four later migrations returns
**0081 → 5 references, 0082 → 0, 0083 → 0, 0084 → 0**. So "through 0084" meant adding
precisely one file, and it was the signed-Protocol integrity one.

Applying it needed a correction to the harness first. 0081's guard reads
`new.rootfinder_session_id`, and the scaffold's `member_protocols` had no such column.
plpgsql resolves record fields at execution, so every UPDATE would have raised "record new
has no field" rather than testing anything. The column was taken from the live table
(`uuid`, nullable, positioned after `assigned_by`) rather than guessed.

### 18.2 The new tests, and proof they are not decorative

Ten tests were added. On their own that proves nothing — so a **control run** was done with
0081 withheld and everything else unchanged:

| run | result |
|---|---|
| 0079 + 0080 only | **5 failed**, 32 passed |
| 0079 + 0080 + 0081 | **37 passed** |

The suite therefore binds to the migration. This also settles a quieter risk: 0081 does
`create or replace function public.enforce_signed_protocol_immutability()` while the
scaffold declares the same function unqualified. Had those resolved to two different
functions, the trigger would have kept running the pre-0081 body, every refusal test would
have succeeded instead of raising, and the control run would not have gone red.

Covered now: a signed Protocol cannot be reassigned to another author or another rootfinder
session; its status moves only for the active, eligible Lead; a non-Lead practitioner on the
case is refused; a Lead whose eligibility lapsed is refused; **the service role is refused**,
which is the archival hole 0081 was written to close; and a migration running as table owner
keeps maintenance. Protocol tests total **111 passed**, up from 89.

### 18.3 One real defect found during acceptance

`/community` carried no `metadata` export, so the tab — and anything reading og/twitter
metadata from a shared link — fell back to the root layout's bare "Natural Intelligence".
Every sibling public page has its own. Fixed; the page now titles
"Community — Natural Intelligence". Corrected under "material defects discovered during
operational acceptance may be corrected", not as scope expansion.

### 18.4 Two instructions found already satisfied

The **withdrawn public directory** is properly closed: `/directory` and `/directory/<id>`
both answer **307 → /ni-care**, and the sitemap entry is removed with a comment recording
why. Withdrawal does not rest on hiding a nav link.

**Public practitioner recruitment** captures basic professional contact only; the detailed
application remains behind authentication. Probed with three payloads the server must
reject — all answered with the route's own JSON 400s, and created no record.

### 18.5 The activation request, and what verifying it turned up

Prepared as one consolidated request in `docs/planning/review-index.md` §8. Three findings
worth recording here.

**There are no genuine clinical records in Production at all.** The single non-test profile
holds 0 cases, 0 intake sessions, 0 intake answers, 0 lab reports, 0 protocols, and one
personalisation row carrying **no** clinical note. The one clinical note that exists belongs
to a *test* profile. The question of whether the testing override could reach genuine
Founder or family health records has no attack surface: there is nothing to reach. That is
evidence of absence and it expires the moment the family pilot begins, so it must be
re-checked before any future activation rather than cited from here.

**The two collection pathways cannot cross.** `may_collect_clinical_data` branches on
`is_test_data`: the synthetic branch needs the designation **and** the switch; the genuine
branch needs pilot eligibility **and `not is_test_data`** **and** the genuine switch. A test
identity can never travel the genuine pathway, and genuine clinical information can never
use the test override. The 17 December condition is met in the database.

**Shutdown cannot jam.** `set_testing_mode` tests the activation hold only when `p_enabled`
is true. Turning testing mode **off** is always permitted whatever the hold's state, so
there is no sequence that leaves the switch stuck on. Lifting the hold, by contrast, is a
direct SQL write: no server action, RPC or Cockpit control can set `activation_allowed`,
which the application's own comment states outright.

### 18.6 Still not proved

No authenticated journey has been driven on this commit — member, admin or practitioner.
The four `ni-test-*` aliases gate all of it. The activation request should be granted
**together with** the aliases, not before: steps 2–7 would otherwise open the switch for a
walkthrough that cannot run.

---

## §19 — 21 December: release isolation verified properly, and the provenance control built

The Founder returned four corrections. Three were accepted engineering work; one corrected
a claim of mine that did not hold. They are taken in that order.

### 19.1 The Living Galaxy ruling stands — verified, not assumed

`/labs/galaxy` is confirmed an approved showcase and was **not changed**. What was checked,
because "do not expose clinical information or genuine member records through it" is a
claim about code and not about intent:

| question | evidence |
|---|---|
| Does it read member data? | No Supabase client, no `createClient`, no `from('…')` anywhere in `apps/web/components/galaxy` or `packages/galaxy`. The only matches for *clinical* are static profession-taxonomy strings in `galaxy-data.ts` (`"not a clinical register"`) — reference content about professions |
| Does it reach a case or a profile? | No reference to `case`, `intake`, `profile`, `protocol` or `member_` in the whole surface |
| How does it render? | `GalaxySection` is `'use client'`, `ssr: false`, WebGL from a static data file. Nothing is server-rendered, so nothing is fetched under a session |
| Is it non-indexed? | Live HTML carries `<meta name="robots" content="noindex, nofollow"/>`; it appears **0** times in the live sitemap |

One inaccuracy worth recording, since it misled me earlier: the middleware comment claims
the route "404s in Production regardless of this entry" because of the flag. It does not —
the gate hides only on an explicit `=== '0'`, and live returns **200**. Under the Founder's
ruling 200 is the intended state, so the comment is wrong rather than the behaviour.

### 19.2 "Separate Vercel projects alone do not establish release isolation" — correct

My previous report leaned on the three apps being three Vercel projects. That was not an
isolation argument, and checking the three things the Founder named found a structural
problem the project boundary actively hid.

**Shared packages.** `packages/design-tokens` and `packages/db` are consumed by all three
apps; `packages/ui` by two. Both changed on this branch. What the changes actually are:

- `design-tokens`: four `.woff2` files, three licences, a README, and a `package.json` whose
  only non-additive edit is **whitespace** in the `exports` map (`".":               ` → `".": `).
  Three `devDependencies` added. No runtime export surface change, so admin and care consume
  exactly what they did before.
- `packages/db`: **purely additive** — one new export path, `"./protocols"`. Every existing
  path is untouched, so no consumer's surface moves under it.

**The problem the project boundary hid.** The enquiries feature is split across two Vercel
projects and **neither half is on main**:

| half | where it lives | on main? |
|---|---|---|
| capture — `apps/web/app/api/interest/route.ts` | web project | **no** (main has only apply, notify, support) |
| read — `apps/admin/app/(protected)/enquiries/page.tsx` | admin project | **no** |
| store — `interest_registrations` | Production database | **yes**, applied as 0083 |

So the database half is already live while both application halves are not. Publishing the
web project alone would capture enquiries into a table the Cockpit still has no way to read.
"The corresponding Admin Cockpit enquiries functionality becomes operational" therefore
requires the **admin** project to ship from the same commit. One project is not a release.

**Deployment settings, read rather than guessed.** An earlier attempt returned 403 on every
Vercel endpoint and I wrote that the token's authorisation had lapsed. That was wrong: I was
passing a stale team id. With `team_WQ8csPUM677tmV1pRKPvqySU` every call succeeds.

- `ssoProtection: { enabled: true, deploymentType: "all_except_custom_domains" }` — previews
  are gated, `natural-intelligence.uk` is public. Correct for a pre-launch preview.
- No `vercel.json` in any app sets a production branch; all three are `installCommand` +
  `buildCommand: pnpm build` + `.next`.

**Future ordinary deployments CAN silently revert the approved website.** This is now proved
rather than reasoned: every `target: "production"` deployment on the web project carries
`githubCommitRef: "main"` — three of them, back to 16 December. The live production build is
`dpl_DqUW82MTTkx7EL7E3RLktbhKthPW`, `main @ da3e616`, which contains none of the website.
Every release-branch build is `target: null`.

> Any push to main for any reason — a hotfix, a doc change — triggers a production deploy from
> main that does not contain the website. While the website lives only on a branch, the
> revert is not a risk to manage; it is the default behaviour.

The only thing that closes it is making main contain the approved website.

**Applied migration files missing from main: four, not three.** 0081, 0082, 0083 and 0084 are
all applied to Production (catalogue 84, names confirmed against the catalogue) and all four
files are absent from main. 0083 was missing from my previous count.

Reconciling them cannot reapply them, and this was checked rather than asserted: there is no
migration runner anywhere in the deploy path. No `supabase db push` in any `package.json`,
no `.github/workflows` directory at all, and all three build scripts are a bare `next build`.
Migrations reach Production only through a deliberate MCP call. So merging the files to main
is a text reconciliation with no execution path.

Freezes hold: 0055, 0061 and 0062 remain absent from the branch.

### 19.3 The deny-list could be bypassed — and was worse than that

The Founder asked whether `load_test_cast` can bypass the application deny-list. It can,
and the reason is structural: the function is `SECURITY DEFINER` and reachable over the REST
RPC endpoint, so a TypeScript helper is not in its path. Its entire provenance check was one
line:

```sql
if not v_case_test then refusal := 'case_not_designated_test'; return next; return; end if;
```

`c.is_test_data` and nothing else — a flag that is `true` by default on every new case
(`new_cases_default_test`), recording an intention and never a provenance.

**A correction to my previous report.** I described `mayReceiveTestCast` as denying the three
pre-existing cases. It denied nothing. It was not imported by any production file, and it was
not even exported from `packages/db/src/cockpit/index.ts` — unreachable from outside its own
module. The one call site, `apps/admin/app/actions/cockpit.ts:396`, calls
`rpc('load_test_cast')` directly. Calling that a protection was wrong; it was dead code that
read like a guard, which is worse than no guard.

### 19.4 Did a disclosure actually occur? No — and this is evidence, not assumption

The Founder said not to assume one did. Every table that would carry a trace of it:

| probe | result |
|---|---|
| `audit_logs` where action like `%test_cast%` | **0**, all time |
| `audit_logs` total / distinct actions | 5 rows; only `body_story.debug.prompt_head`, `body_story.debug.failure_detail` |
| `case_team_roles` — **including ended** | **0**, all time |
| `client_practitioner_links` — **including ended** | **0**, all time |
| `practitioner_review_packs` / `review_pack_audit` | 0 / 0 |
| `member_protocols` / `protocol_version_items` | 0 / 0 |
| `case_practitioner_work` | 3 rows — **none on the November case** |

`load_test_cast` audits every successful load, so zero such events is direct evidence it has
never run. And the access it would have granted — a care link and a team role — has never
existed on any case, ended or live.

The three work rows sit on the two **May** cases, assigned 2026-05-11, both practitioners
flagged test. The only clinical read `case_practitioner_work` unlocks is two AI reasoning-trace
tables, and the policy requires `status IN ('assigned','in_review')`:

> **One residual, reported not acted on.** Practitioner `5bb04a65` holds a live `assigned` work
> row on case `10d4456a`, which grants read of that case's 1 reasoning trace. The practitioner
> is test-designated; the case's provenance is *not establishable*. Traces exist only on the two
> May cases — **none on the November real-person case**. Closing it means editing a historical
> work record, which "keep all historical records intact" reserves to the Founder.

**Conclusion: no unauthorised disclosure occurred.** The gap was real and the exposure was
reachable, but it was never reached.

### 19.5 Migration 0085 — positive identification, in the database

**PREPARED, NOT APPLIED.** Catalogue stays 84.

A case must now be *positively identified* as synthetic before the cast will touch it: an
administrator declares, under their own identity and on the record, that the case was created
for testing and its contents are fictional. Two facts must both hold, never one.

- `synthetic_case_register` — case, who declared it, when, and a required attestation of at
  least 20 characters. Someone has to write a sentence.
- **A hard date floor.** A case created on or before 2026-12-21 can **never** be registered,
  whatever anyone later asserts, because a claim about contents that already exist cannot be
  verified after the fact. This makes the three existing cases permanently ineligible *by
  construction* rather than by a list that needs maintaining — and it needs no updating when
  a fourth historical case is found.
- **A trigger, not only RLS.** `service_role` carries BYPASSRLS, so a policy would be silent
  for exactly the caller most able to misuse this. The trigger runs for every writer and
  refuses an unattributed registration, a non-administrator, and attribution to anyone but
  the acting administrator — the same lesson 0075 learned about the switch.
- **No direct write path for anyone.** Supabase grants every new public table to `anon` and
  `authenticated` the moment it exists; 0083 recorded this trap. 0085 revokes all three API
  roles and grants back `SELECT` only. `INSERT`/`UPDATE`/`DELETE` are granted to nobody,
  service_role included. Rows enter only through `register_synthetic_case()`, which runs as
  owner — and still passes the trigger.
- `load_test_cast` gains exactly one check, returning
  `case_not_positively_identified_synthetic`, placed after the existing designation test so
  the old refusal still fires first for a genuine case.

**The reproduction is provably faithful.** 0085 rewrites `load_test_cast`, which risks quietly
altering authority, locking or atomicity while editing provenance. Both bodies were normalised
identically (comments stripped, whitespace collapsed) and the added check removed from the new
one:

```
reproduced minus the added check   e2b29e5543c61dbf2c3ea69d7d370405   2628 chars
live applied function              e2b29e5543c61dbf2c3ea69d7d370405   2628 chars
```

Byte-identical. The actor rule, both advisory locks, the switch test, every per-member write,
the audit row and the loaded/skipped accounting are the applied logic unchanged.

**22 tests, all passing**, in `syntheticProvenance0085.db.test.ts`, against the migration file
itself in PGlite. The three Production cases are tested **by their real creation dates**
(2026-05-06, 2026-05-11, 2026-11-08), so a future migration that lowers the floor to admit
them fails this suite rather than shipping. Both directions are covered: unregistered cases
are refused, and a properly registered fresh case loads and assigns its member — so the check
cannot be passing by refusing everything.

The dead helper is now wired in as a pre-flight, before four auth accounts are created for a
cast that would be refused anyway, and the new refusal is explained in the Cockpit in words an
administrator can act on. It is a pre-flight, not the control; 0085 is the control.

### 19.6 The website, and what actually blocks it

Live Production, probed read-only and **without following redirects** — `curl -L` reports a
middleware 307 to the login page as HTTP 200, the same trap `da3e616` fixed in the forms:

| path | live (main) | this branch |
|---|---|---|
| `/membership`, `/membership/interest`, `/impact` | **307 → /auth/login** | public, 200 |
| `/directory`, `/directory/<id>` | **200, publicly reachable** | 307 → `/ni-care` |
| `/community` | 200, title `Natural Intelligence` | 200, own title |
| six unsigned articles | **200, all six, linked from `/resources`** | 404, honest empty state |

The six are published with no author and a zero-length body. Their real ids are
`313e130c…`, `095bf9a8…`, `99837364…`, `0520a450…`, `b6215117…`, `8fc251bc…` — an earlier probe
of mine padded truncated ids with zeros and got 404s, which proved nothing. With the real ids
all six return 200 today.

**Genuine publication blockers:** the design handover ZIP (absent from Downloads — the only
12 MB archive there is unrelated bank statements); jurisdiction wording, service address and
SIC codes; ICO registration status.


---

## 20 — 21 December: 0085 applied, the residual access closed, the band withdrawn, the release narrowed

### 20.1 Migration 0085 — applied and verified against Production

Catalogue **84 → 85**, name `synthetic_provenance_must_be_declared`.

Fidelity was fixed BEFORE applying, not asserted after. The normalised md5 of each
function body in the tested file was computed locally, then compared with the applied
`pg_proc.prosrc`:

| function | expected md5 / length | applied md5 / length | match |
|---|---|---|---|
| `load_test_cast` | `0bb7f190857267d718cf726812d216bc` / 2810 | `0bb7f190857267d718cf726812d216bc` / 2810 | yes |
| `register_synthetic_case` | `12fc2756dd41b4efae5a382b5da374c5` / 498 | `12fc2756dd41b4efae5a382b5da374c5` / 498 | yes |
| `guard_synthetic_case_register` | `3f0f89a8536e7468efd301ec8cc89c6b` / 1193 | `3f0f89a8536e7468efd301ec8cc89c6b` / 1193 | yes |

All three `prosecdef = true`. Record preservation: cases 3, intake_answers 90, profiles 11,
case_practitioner_work 3, audit_logs 5 — every count identical before and after. Switches
unchanged: testing mode false, genuine collection false, activation hold closed.

Destructive-statement audit before applying: exactly two `drop ... if exists` (the new
table's policy and its trigger), both immediately recreated. No top-level DML — every
`insert`/`update` in the file is indented inside a function body, confirmed by a grep
anchored at column 0.

### 20.2 The behavioural controls, run against Production inside rolled-back transactions

First probe (switch closed, as Production stands):

| probe | result |
|---|---|
| direct `update testing_mode set enabled = true` | **refused** by 0075's attribution trigger: "a change must name the admin making it (changed_by)" |
| N1–N3 `load_test_cast` on all three historical cases | `testing_mode_off` — the outer gate fires first |
| N4 `register_synthetic_case` on the November case, via RPC | **refused**: "case predates the synthetic provenance control" |
| N5 direct privileged `INSERT` with an admin `auth.uid()` | **refused**, same reason — the floor binds a caller that bypasses the RPC entirely |
| N6 direct `INSERT` with no `auth.uid()` (service_role) | **refused**: "no authenticated actor" |

N1–N3 did not reach the new check, so a second probe satisfied the attribution rule and
opened the switch inside the rolled-back transaction:

| probe | result |
|---|---|
| N1 November real-person case, switch **open** | `case_not_positively_identified_synthetic` |
| P1 fresh post-floor case, before registration | `case_not_positively_identified_synthetic` |
| P2 register that fresh case | accepted |
| P3 same case after registration | refusal `NULL` — proceeds |

So the check refuses everything unregistered, accepts only what is declared, and only a
post-floor case can be declared. Both probes rolled back: verified afterwards at 3 cases,
register 0 rows, audit 5 rows, team roles 0, care links 0, all switches false.

Permissions on `synthetic_case_register`: `anon` holds **nothing** (no grant row at all),
`authenticated` and `service_role` hold `SELECT` only. No direct write path exists for
anyone; the only way a row enters is `register_synthetic_case()`, which still passes the
trigger.

### 20.3 The residual assignment on case `10d4456a` — terminated, not deleted

The row was `bbbbbbbb-0000-4000-8000-000000000002`: a hand-seeded fixture id, practitioner
`5bb04a65` ("Marcus Obi", `is_test_data = true`), `case_review`, assigned 2026-05-11 by
`01048cd3`, never started, no notes, no output event in seven months. That is an
unnecessary test assignment on the evidence available.

**The established completion mechanism could not be used, and should not have been.**
`complete_practitioner_work(p_work_id, p_decision, p_notes, p_recommendation)` requires
`practitioner_id = auth.uid()` — only the practitioner may call it — and its sole decisions
are `approved`, `needs_revision` and `escalated`, each of which asserts a clinical decision
was made and writes a `case_events` row of type `practitioner_decision` carrying the
practitioner's display name. Using it would have impersonated the practitioner and
fabricated professional evidence; `escalated` would additionally have set
`escalation_required = true` on the case.

`'cancelled'` is, however, in the table's own status check constraint — cancellation is part
of the established lifecycle, it simply has no RPC. The row was set to
`status = 'cancelled', cancelled_at = now()`. Every historical field stands: practitioner,
work type, `assigned_at`, `assigned_by`, `assignment_source`, and `notes` still NULL.

Verified after: work rows total **3** (nothing deleted), rows granting trace read **0**,
reasoning traces **8** and entries **147** unchanged, and the two `practitioner_decision`
events are both from May (14th and 18th) — this action fabricated none.

An audit row was written with `actor_id` deliberately **NULL** and `actor_role`
`service_role`: no human performed this, so crediting one would be false attribution. The
metadata names the directive, the reason, the access removed, and records
`clinical_content_changed: false`, `rows_deleted: 0`. Audit rows 5 → 6.

**Disclosure assessment: no evidence of unauthorised disclosure identified, subject to the
coverage of the available evidence.** That coverage is: zero `test_cast` audit events
all-time; `case_team_roles` and `client_practitioner_links` both empty all-time including
ended rows; no reasoning trace on the November real-person case; and the only live read path
now closed. It does not extend to any access that left no record.

### 20.4 The public positioning amendment

Nine replacements, each asserted to have applied:

| file | change |
|---|---|
| `apps/web/app/page.tsx` | the full-width clinical boundary band **removed**; the stale placement comment that referenced it corrected; the "Built carefully" paragraph rewritten from "we simply help you find the right people" to coordinated multidisciplinary care |
| `apps/web/app/about/page.tsx` | `'An AI system that makes clinical decisions.'` removed from `whatItIsNot`, the four material scope statements kept; step 3 rewritten from "Human expertise stays in charge" to "Work with a coordinated team" |
| `apps/web/app/ni-care/page.tsx` | "Human-led — People, not algorithms, make every decision" rewritten to "Qualified practitioners", about continuity rather than about software |
| `apps/web/lib/copy.ts` | `brand.trustNote` clause about clinical decisions replaced with the client's right to change their mind; the privacy promise kept |
| the two admin route-map previews | the mirrored band removed; on client-today, only the 999 / NHS 111 signposting kept |

**Preserved deliberately, and now asserted present by test:** `brand.safetyNotice`
(999 / NHS 111), `'An emergency service.'` and the "In an emergency" block on /about, and
on /ni-care both the emergency signposting and "not a substitute for medical diagnosis,
treatment or emergency services". Untouched entirely: the practitioner agreement's clinical
responsibility clause, the `ai_assisted_processing` consent text (that wording IS the lawful
basis and must stay verbatim), and every legal page.

**Non-reintroduction is enforced, not requested.** `apps/web/lib/withdrawnCopy.ts` holds the
withdrawn phrases and the preserved disclosures; `withdrawnCopy.test.ts` reads the actual
public pages — excluding `app/dashboard`, `app/auth` and `app/api` — and fails if a
withdrawn phrase returns or a preserved one disappears. It also pins the scan to a non-empty
file set, because a deny-list over zero files passes vacuously.

**Negative control run, because a guard that passes on a clean tree proves nothing.** The
three-clause wording was reintroduced into `about/page.tsx`; the suite exited **1** with two
failures naming the file. Restored, it exits **0** with 24 passing.

### 20.5 The narrow release — and a base error caught before it shipped

`release/website-a-narrow` = **94 files** vs canonical main.

**The first attempt was built on the wrong base.** Local `main` (`24bf1cc`) is *ahead 1,
behind 1* of `origin/main` (`da3e616`): it carries an unpushed docs commit and is missing
the live support-form hotfix. Branching from it would have silently reverted that hotfix —
exactly the failure named in the directive. Rebuilt on `origin/main`; `da3e616` is now an
ancestor and all four of its files are byte-identical to live (`middleware.ts` changes only
to add the new public routes on top).

**Left behind:** `apps/care` is byte-identical to canonical main. The unfinished
practitioner plan workspace — `PlanWorkspace.tsx`, its server actions, the care font
plumbing — does not ship. Nothing outside `apps/care` references them and main's own
`plan/page.tsx` does not import them.

**Dormant clinical code that cannot be separated, and why:** `apps/web` imports
`getSignedProtocolItems` from `@natural-intelligence/db/protocols` at
`app/dashboard/dailypath/[protocolId]/page.tsx`, so the protocols library travels with any
web release. Dormancy, measured in Production on 21 December:

| surface | rows |
|---|---|
| `client_practitioner_links` (all time, incl. ended) | 0 |
| `case_team_roles` (all time, incl. ended) | 0 |
| `member_protocols` | 0 |
| `protocol_version_items` | 0 |
| `practitioner_review_packs` | 0 |
| `synthetic_case_register` | 0 |
| `case_practitioner_work` granting trace read | 0 |
| testing mode / genuine collection / activation hold | false / false / closed |

Plus `loadTestCast()` refuses outright in Production via `isDevOnlyEnvironment()`, and 0085
refuses any case not positively identified as synthetic — with no case registrable, since
all three predate the floor.

`apps/admin` ships because the directive requires the website and its enquiries
functionality to go together: `/enquiries` and `apps/web/app/api/interest/route.ts` are both
absent from main, so shipping one without the other would collect registrations nobody
could read.

Migration files 0081–0085 reconcile as **files only**. All five are applied (catalogue 85);
there is no migration runner anywhere in the deploy pipeline, so merging them executes
nothing.

---

## 21 — 22 December: the public directory promise withdrawn, Release A frozen

Founder correction: *"remove the public practitioner directory card and all remaining
references promising a future public directory. NI's practitioner network is now a private
operational resource serving NI Care. Preserve the discreet practitioner recruitment route.
Do not delete the underlying directory architecture."*

### 21.1 Architecture retained, promise withdrawn

Nothing was deleted. `/directory` and `/directory/[id]` still exist, as do
`components/directory-search.tsx`, `lib/completeness.ts` and the directory taxonomies. Both
routes already 307 to `/ni-care` via `next.config.js` — temporary, not permanent, because
the redirect comment records that selective publication after verification remains open.
The page component is therefore unreachable; its copy was corrected anyway so the strings
say what is true if they are ever served again.

### 21.2 What changed — 24 replacements, each asserted to have applied

| surface | change |
|---|---|
| homepage | the "A practitioner directory / Directory coming soon" pillar card **removed**, with its icon; "Three pillars designed to work together" no longer counts a card that is gone; grid `md:grid-cols-3` → `md:grid-cols-2` so two cards do not leave a hole |
| homepage, how it works | member step 03 drops "The directory follows once practitioner profiles are complete"; practitioner step 02 becomes "join the Natural Intelligence network and are invited onto NI Care cases" — recruitment kept, listing promise gone |
| /about | the primary CTA pointed at the withdrawn `/directory`; it is now "Explore NI Care" → `/ni-care` |
| footer | the Directory link removed. Its siblings are read positionally (`links[0..3]`), so the copy array and the layout indices were changed together — `[0]`→/workshops, `[1]`→/resources, `[2]`→/community |
| `lib/copy.ts` | the unused `nav.directory` label removed; `directory.heading`/`subheading`/`comingSoon.body` rewritten to describe a private network; `featuredPractitioners.empty` no longer says the directory "is opening gradually"; hero `ctaPrimary` "Find a practitioner" → "Explore NI Care" |
| practitioner dashboard | four status strings and three rendered lines rewritten. They told practitioners their profile would be "live in the directory" and that "members can find and view your profile now" — which would never happen. They now describe matching to NI Care cases |
| `/directory` metadata | no longer describes a directory "coming soon ... before publishing it" |

**Preserved deliberately:** the recruitment route. `/apply` remains in the main navigation
and carries all three Practitioners footer links (Apply to join, Practitioner standards,
Trust framework), and `directory.comingSoon.note` still invites applications.

### 21.3 The guard had a flaw, and its own test found it

Adding `'public directory'` to `WITHDRAWN_PUBLIC_COPY` failed on five files — four of which
were **comments explaining why public directory discovery was withdrawn**. A guard that
fails on the explanation teaches the next person to delete the explanation. The check now
strips comments and scans rendered copy only.

The first stripper removed from any `//` not preceded by a colon. The new unit test caught
it truncating `https://example.test//path` at the second slash — which would equally
truncate rendered copy containing `//`. Narrowed to **whole-line comments only**: every
comment this guard needs to skip is a whole-line one, and a trailing `// ...` carrying
withdrawn wording should still fire.

**Negative control re-run for the new phrases:** inserting "Our public directory opens soon"
into `lib/copy.ts` fails the suite (exit 1, file named); restored, exit 0, 33 tests pass.

### 21.4 Rendered verification

`/directory` → **307** → `/ni-care`. `/apply` → **200**. On the homepage: no occurrence of
"Directory" anywhere in the document; footer links are Workshops, The Library, Community,
About, with no `/directory`; two pillar cards; both how-it-works steps read as rewritten.
On /about the closing CTAs are "Explore NI Care" → `/ni-care` and "Apply to join" → `/apply`.

### 21.5 NOT changed — flagged for the Founder, not acted on

Two legal pages still describe NI in terms that the withdrawal makes inaccurate:

- `app/legal/terms/page.tsx` — *"Natural Intelligence is an information and directory platform."*
- `app/legal/privacy/page.tsx` — *"To provide and operate the platform, including health dashboards and practitioner directory."*

Neither promises a *future* public directory, so neither is within the correction as
written; and standing instructions are not to reopen legal or regulated-service
architecture. They are a genuine publication check: NI's own Terms should not describe it as
a directory platform once the directory is withdrawn. **This needs a Founder decision before
publication, not an engineering edit.**

### 21.6 Three member CTAs the phrase sweep missed

Grepping for withdrawn phrases found nothing further, but resolving **every
internal link target** in `apps/web` against the routes that exist turned up
three member-dashboard CTAs still pointing at `/directory`:

| file | label |
|---|---|
| `app/dashboard/page.tsx` | "Browse the practitioner directory" |
| `app/dashboard/rootfinder/[sessionId]/page.tsx` | "Find a practitioner" |
| `app/dashboard/synopsis/page.tsx` | "Find a practitioner →" |

None was broken — each would have 307'd to `/ni-care`. But each named a
practitioner directory to a signed-in member and routed them through a
redirect to reach somewhere else. They now link to `/ni-care` directly.

All **30** internal link targets in `apps/web` resolve to a real page. The only
remaining `/directory` reference in the codebase is the architecture redirect
inside the route itself, which the directive requires be kept.

The phrase deny-list does not scan `app/dashboard/**` by design — it guards
public promotional copy. The link check is what catches this class, and it is
the reason to run both.
