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

Applied: 0001–0005, 0023–0054, 0056–0060, 0063–0076 (56 files on main).

| Number | State | Note |
|---|---|---|
| 0055 | **quarantined** | in `supabase/deferred/`, not in `supabase/migrations/` |
| 0061 | **frozen** | protocol signing; never on main |
| 0062 | **frozen** | client case-event authorship; never on main. Superseded — see 0076 |
| 0076 | **APPLIED 11 Dec 2026 (`20261211230549`)** — catalogue 75 → 76; 8/8 behavioural checks live in Production, committing nothing; the 5 existing `case_events` rows fingerprint-identical before and after | the authorised 0062 replacement. 35/35 on real PostgreSQL 17.6 across the eight properties §3 named; 34 PGlite behavioural tests retained. Awaiting authorisation |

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
| **D10** | **A PRACTITIONER CANNOT READ THE CLIENT INTAKE AT ALL — the blocker for the whole professional pathway** | 0048 gave practitioners a scoped read of intake and BioHub. 0052 dropped those five policies, stating a coupling rule in its first paragraph: apply it ONLY with the de-identified review-pack rollout, because "applying it alone removes practitioner access with nothing to replace it". **0052 is applied (20260919215426). The rollout is not.** `practitioner_review_packs` exists with its RLS and **nothing anywhere generates a pack** — no insert of that table exists in `apps/` or `packages/`. Measured in Production: a practitioner with real work history on a case sees **0 rows** in `intake_answers`, `intake_responses`, `biomarker_results`, `lab_reports` AND `practitioner_review_packs`. Nobody is harmed today because there are no real practitioners and no packs, but it blocks Synopsis, professional review and every downstream step. **Why it went unnoticed:** 0052's own file still reads "⚠ COMMITTED AS A FILE ONLY — NOT YET APPLIED", and both `getIntakeSummary.ts` and the care work page carried headers asserting that 0048's policies protected the read, so the code looked correct. Those three comments are corrected in place. `Promise.allSettled` in the work page means the reads resolve EMPTY rather than throwing, so the panels render blank and nothing complains. **FOUNDER DECISION, and it is a choice between two routes, not a bug fix:** (a) a new migration granting case-team practitioners a scoped read of their own client's intake — reverses part of an approved safety floor; or (b) build the review-pack generator the floor assumes — more work, and keeps the de-identification boundary the solicitor-reviewed design chose. Recommended: **(b)**, with (a) as a narrowly scoped interim only if the pilot cannot wait. Not attempted here: reaching past it with the admin client is the exact bypass `synopsis.ts` warns against |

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
