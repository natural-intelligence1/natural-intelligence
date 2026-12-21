# NI Review Index

**Branch** `release/website-release-a` · **Commit** `7cb0f1c` · **Built** 21 December 2026
**Production catalogue** 84 · **Testing mode** OFF · **Genuine collection** OFF · **Activation hold** closed

All three previews are Vercel **preview** deployments (`target: null`). They sit behind
Vercel SSO: they open for KR signed in to the Vercel account and are closed to the public.
Nothing here is published.

| App | Preview base URL |
|---|---|
| Website | `https://natural-intelligence-git-08a6a7-natural-intelligence1s-projects.vercel.app` |
| Admin Cockpit | `https://natural-intelligence-git-62ad2c-natural-intelligence1s-projects.vercel.app` |
| NI Care | `https://natural-intelligence-git-2dd094-natural-intelligence1s-projects.vercel.app` |

---

## 1. Public website — no sign-in needed

Every page below returned **HTTP 200** with its own title when exercised locally against
this commit on 21 December. "Opened" marks the pages whose rendering was also inspected
visually; the rest were confirmed to render but not eyeballed.

| Path | Title | |
|---|---|---|
| `/` | Natural Intelligence | opened, desktop + mobile |
| `/about` | About | renders |
| `/ni-care` | NI Care | renders |
| `/membership` | Membership | renders |
| `/membership/interest` | Register interest | opened — the capture both journeys land on |
| `/apply` | Apply as a practitioner | opened — now offers the lighter route |
| `/impact` | Our impact | renders |
| `/community` | Community | renders (title fixed in this commit) |
| `/workshops` | Workshops & events | renders |
| `/resources` | Health resources | renders |
| `/support` | Support | renders — the form fixed in `da3e616` |
| `/legal/privacy` · `/legal/terms` · `/legal/cookies` | Legal | render |

**Withdrawn public directory — confirmed closed.** `/directory` and `/directory/<id>` both
answer **307 → `/ni-care`**, and the sitemap entry is removed with a comment recording why.
Withdrawal does not rest on hiding a nav link.

## 2. Member area — needs a member sign-in

`/dashboard` · `/dashboard/intake` · `/dashboard/intake-v2` · `/dashboard/safety` ·
`/dashboard/dailypath` · `/dashboard/dailypath/[protocolId]` · `/dashboard/synopsis` ·
`/dashboard/biohub` · `/dashboard/rootfinder` · `/dashboard/trajectory` ·
`/dashboard/story` · `/dashboard/privacy` · `/dashboard/requests` · `/dashboard/profile`

`/dashboard/dailypath/[protocolId]` is where a signed Protocol reaches the client. It was
repaired in `7cb0f1c` — see §5.

## 3. Admin Cockpit — needs an admin sign-in

| Path | What it is |
|---|---|
| **`/enquiries`** | **The enquiries preview — where `/membership/interest` submissions land** |
| `/support` · `/support/[id]` | Support requests from the public form |
| `/applications` · `/applications/[id]` | Authenticated practitioner applications |
| `/people` · `/people/[userId]` | Person detail |
| `/cases` · `/cases/[caseId]` | Case list and detail |
| `/practitioners` · `/practitioners/[id]` | Practitioner records |
| `/testing-mode` | The master switch, with the three-state banner |
| `/security` | MFA enrolment — a standing KR dependency |
| `/review-packs` · `/review-packs/founder-review/[caseId]` | Professional Intelligence Pack |
| `/route-map/preview/pricing` | The Founder pricing preview |
| `/route-map/preview/{case-overview,client-today,signed-protocol}` | Route-map previews |

## 4. NI Care — needs a practitioner sign-in

`/cases` · and per case: `intake` · `aims` · `evidence` · `safety` · `nutrition` ·
**`plan`** · `synopsis` · `progress` · `team` · `reasoning`

**`/cases/[caseId]/plan`** is the Protocol workspace built in `7cb0f1c`: drafting, item
editing, removal and signing. It builds as a real 4.09 kB route.

---

## 5. What is proved, and what is not

**Proved against the applied Production schema.** The protocol authority rules now run
against 0079 **+ 0080 + 0081**. 0081 is the last migration that touches a protocol table —
0082, 0083 and 0084 contain no reference to `member_protocols`, `protocol_version_items`
or `protocol_items` — so this *is* the applied schema through 0084 for these rules.

Adding 0081 was not cosmetic. A control run with 0081 withheld fails **5 tests**; with it
applied all **37** pass. The suite therefore binds to the migration rather than passing
regardless of it. **111 protocol tests pass** in total (was 89).

What 0081 adds, now covered: a signed Protocol cannot be reassigned to another author or
another rootfinder session; its status may be moved only by the **active, eligible Lead**;
a practitioner on the case who is not the Lead is refused; a Lead whose eligibility has
lapsed is refused; **the service role is refused** — the archival hole 0081 exists to close;
and a migration running as table owner retains maintenance.

**Not proved: any authenticated end-to-end journey.** No member, admin or practitioner
session has been driven through these screens on this commit. That needs real identities,
which is a KR dependency, not engineering work. Nothing in §§1–4 above should be read as
operational acceptance.

---

## 6. The four release gates, kept apart

### A — Website Release A (public information, non-clinical acquisition)
Not blocked by any clinical milestone.

- [x] Public pages render; withdrawn directory closed and redirected
- [x] Public support form reaches its endpoint (`da3e616`, live)
- [x] Practitioner recruitment journey reachable (`cb9e70a`)
- [x] Interest endpoint refuses over-collection, missing name, missing contact
- [x] Privacy-conscious cookie banner; optional cookies declinable
- [ ] **Design completion against the handover ZIP — not supplied**
- [ ] **Jurisdiction wording, service address, SIC codes — due 22 December**
- [ ] **ICO registration status**
- [ ] Authenticated registration-to-Cockpit walkthrough *(needs an identity)*
- [ ] Six unsigned NI Knowledge articles stay unpublished *(standing)*

### B — Controlled genuine-data family pilot
- [x] `genuine_collection_allowed` defaults **false**; consent alone grants nothing
- [x] Pilot eligibility is a separate flag; **0 profiles** hold it
- [x] A user cannot alter their own test designation or eligibility (0082)
- [ ] **Lawful-basis review for `user_personalisation` special-category data**
- [ ] **MFA enrolment**
- [ ] **Indemnity and cyber cover**

### C — Paid membership activation
- [x] Pricing frozen and preview-only; no public publication
- [ ] **Payment activation — not begun, and deliberately so**
- [ ] **The 100% commitment's accounting definition**

### D — Public NI Care service opening
- [x] Activation hold closed; testing mode OFF
- [x] Signed-content immutability does not rest on RLS alone (0081, proved)
- [ ] **Four `ni-test-*` aliases → synthetic walkthrough**
- [ ] **Clinical validation A–D**
- [ ] Clinical AI remains held

---

## 7. The one thing that unblocks the most

The **four `ni-test-*` aliases**. They gate the synthetic care walkthrough, the
authenticated registration-to-Cockpit evidence, and every visual acceptance shot that needs
a signed-in session. Everything else on this page is either done or is a decision only KR
can make.

---

# 8. CONSOLIDATED ACTIVATION REQUEST — synthetic care walkthrough

One request, as instructed, rather than incremental approvals. Everything below is
verified against Production on 21 December. **Nothing here has been actioned.**

## 8.1 Designation — verified

| | count |
|---|---|
| Cases, total | 3 |
| Cases designated **test** | **3** |
| Cases designated genuine | 0 |
| Cases **undesignated** (null) | **0** |
| Profiles designated test | 10 of 11 |
| Practitioners designated test | **5 of 5** |
| `new_cases_default_test` | **true** — a new case is test by default |

Every case and every practitioner already in the system is explicitly designated for
synthetic testing. There is no undesignated case.

## 8.2 No genuine health record can be reached — verified, and stronger than expected

The single genuine (non-test) profile holds:

| record | count |
|---|---|
| Cases | **0** |
| Intake sessions | **0** |
| Intake answers | **0** |
| Lab reports | **0** |
| Protocols | **0** |
| Personalisation rows | 1, **with 0 clinical notes** |
| Consent records | 2 |

**CORRECTED 21 December 2026 — the paragraph that stood here was wrong.**

It said there are no genuine clinical records in Production, on the grounds that every
clinical record belongs to a test-designated identity. That conclusion does not follow from
that evidence, and the Founder was right to stop it: *a database designation of*
`is_test_data` *does not establish that the records contain fictional information.* The flag
is `true` by default on every new case (`new_cases_default_test`); it records an intention,
not a provenance.

What is actually true: no clinical record hangs off a profile flagged **genuine**. But case
`37603918`, created 2026-11-08 and flagged test, carries a **real person's** intake across
three sessions — 27 answers. So genuine information is present in Production, under a test
designation.

`load_test_cast` tested exactly that flag and nothing else, so it would have accepted that
case and granted four practitioner accounts a care link and a case team role over it. The
gap was real.

**It was never reached.** The function audits every load and there are zero `test_cast` events
all-time; `case_team_roles` and `client_practitioner_links` are both empty all-time, ended
rows included. No unauthorised disclosure occurred — see ledger §19.4 for the full evidence.

**The fix is migration 0085** (prepared, not applied): a case must be positively identified as
synthetic by a named administrator, enforced by a trigger rather than RLS alone, with a hard
date floor that makes all three existing cases permanently ineligible by construction. The
TypeScript deny-list referred to elsewhere was **not** a protection — it was never imported by
any production file. It is now wired in as a pre-flight, but 0085 is the control.

## 8.3 The two pathways cannot cross — verified in the function body

`may_collect_clinical_data(p_member)` requires an authenticated caller writing **their own**
row, with consent recorded and not withdrawn, **and** exactly one of:

- **synthetic** — the profile `is_test_data` **and** `testing_mode.enabled`
- **genuine** — the profile `genuine_pilot_eligible` **and `not is_test_data`** **and**
  `genuine_collection_allowed`

The branches are mutually exclusive by construction on `is_test_data`. A test identity can
never travel the genuine pathway; genuine clinical information can never use the test
override. The 17 December condition is satisfied in the database, not in the UI.

Current switch state: `enabled` **false** · `genuine_collection_allowed` **false** ·
`activation_allowed` **false** · profiles holding `genuine_pilot_eligible` **0**.

## 8.4 The exact operations requested

| # | Operation | Where | Who |
|---|---|---|---|
| 1 | `update public.testing_mode set activation_allowed = true;` | **Direct SQL — no application path can do this** | KR authorises; this is the reserved decision |
| 2 | Turn testing mode on → `set_testing_mode(true, true)` | Admin Cockpit `/testing-mode` | An **admin** session; refuses `not_an_administrator` otherwise, and `activation_hold` if step 1 is skipped |
| 3 | *(optional)* `load_test_cast(case_id, members)` | Admin Cockpit | Same admin session |
| 4 | Run the twelve-step walkthrough | Website / Cockpit / NI Care | The four `ni-test-*` identities |
| 5 | Turn testing mode off → `set_testing_mode(false, true)` | Admin Cockpit | Admin |
| 6 | `clear_test_cast(case_id)` | Admin Cockpit | Admin |
| 7 | `update public.testing_mode set activation_allowed = false;` | Direct SQL | Re-closes the hold |

**Step 1 is the only genuinely reserved decision.** It is deliberately outside the
application: `set_testing_mode` reads `activation_allowed` and no server action, RPC or
Cockpit control can set it.

**Shutdown cannot jam.** The hold is tested only when `p_enabled` is true, so turning
testing mode **off** is always permitted regardless of the hold's state. There is no
sequence in which the switch gets stuck on.

**Permitted duration — proposed:** a single working session, same day on and off, with
step 5 run before the session ends rather than left to a later one. Testing mode is a
global switch, not a per-case one, so a window left open is a window in which any new case
defaults to test.

**What stays untouched throughout:** `genuine_collection_allowed` remains **false** and no
profile is granted `genuine_pilot_eligible`. Neither is needed for the synthetic
walkthrough, because the synthetic branch does not consult them.

## 8.5 Still outstanding before step 1 is worth taking

The **four `ni-test-*` aliases**. Without reachable mailboxes the identities cannot be
provisioned, their authentication and role assignments cannot be verified, and steps 2–7
would open the switch for a walkthrough that cannot run. **This request should be granted
together with the aliases, not before them.**
