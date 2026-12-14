# Founder action and approval pack

**Prepared 14 December 2026.** One document, per the brief of 14 December §8.
Everything below needs *you*; nothing below is engineering work waiting to be
re-labelled as a dependency.

For each item: **what to do**, **where**, **why it cannot be done here**, the
**recommendation**, and **what carries on regardless**.

---

## Summary — nine items, four of them five minutes' work

| # | Item | Your action | Effort | Blocks |
|---|---|---|---|---|
| **1** | Migration 0077 | say yes or no | 1 min | pack authority following consent |
| **2** | MFA enrolment | enrol two factors | 10 min | **all genuine health data** |
| **3** | Four test aliases | create or confirm | 10 min | authenticated end-to-end testing |
| **4** | Five environment flags | read them to me, or grant access | 5 min | knowing what is actually on |
| **5** | Testing activation hold | authorise a migration | 1 min | any Production test cast |
| **6** | Clinical validation (A–D) | pass to a practitioner | — | adaptive discovery, narrative in packs |
| **7** | Protocol freeze-release | authorise the patch and migration | 1 min | signed Protocol, DailyPath |
| **8** | Indemnity and cyber quote | obtain a quote | external | true cost per episode |
| **9** | Commercial activation | several, below | — | taking money |

---

## 1 · Migration 0077 — pack authority follows consent

**What to do.** Reply authorising it. I apply it and verify 76 → 77.

**Why it cannot be done here.** Mission §B3 reserves applying a Production
migration to you.

**Why it matters.** Without it, a client withdrawing consent **does not** lose
anything: the packs stay readable, historical versions included. With no consent
row at all the read fails **open**.

**Pre-application verification, completed 14 December:**

| Check | Result |
|---|---|
| Catalogue | **76**, latest `20261211230549` |
| 0077 applied? | **no** — `audience_scope`, `source_latest_at`, `generated_by_user` all absent; all three new functions absent |
| Rows at risk | **0 packs, 0 pack-audit rows** |
| 0061 / 0062 | absent from `supabase/migrations/` |
| 0055 | still quarantined in `supabase/deferred/` |
| Testing mode | OFF · activation hold CLOSED |
| With 0077 | **23/23** on real PostgreSQL 17.6, loopback 55432, synthetic fixtures |
| Without 0077 | **19/23 — the same four fail**, each a consent gap |

**Every statement that could remove or overwrite anything — nine, all checked:**

| Line | Statement | Exists in Production? | Data affected | Replacement |
|---|---|---|---|---|
| 44 | `drop constraint if exists …audience_scope_check` | **no** | none | idempotency guard for a constraint this file creates |
| 58 | `drop constraint …case_id_pack_version_key` | **yes** | **0 rows** | line 59 — unique index on `(case_id, audience_scope, pack_version)`, strictly stronger |
| 188 | `drop policy "Practitioners read packs for their work"` | **yes** | **0 rows** | line 189 — strictly narrower |
| 98, 146, 202 | `create or replace function` ×3 | **no** (0 each) | none | these are creates, not replaces |
| 141, 185, 255 | `revoke all … from public` ×3 | n/a | none | removes the default PUBLIC grant on functions this file creates |

**No `DELETE`. No `TRUNCATE`. No `UPDATE` of existing rows.** The single
`INSERT` (line 234) is *inside* `generate_review_pack_entry` — it writes an
audit row when the function is called, not when the migration runs. All three
functions are `SECURITY DEFINER` with `search_path` pinned to `public, pg_temp`
and `EXECUTE` granted to `authenticated` only.

**One thing to know rather than decide:** an administrator still reads every
pack regardless of consent. That is 0051's existing admin policy, unchanged by
0077, and NI needs it to answer a subject access request. Scenario 23 asserts it
deliberately.

**Recommendation: yes.**

---

## 2 · MFA enrolment — the one that gates genuine health data

**What to do.** Sign in to the admin app, go to **Security**, and enrol **two**
authentication factors on **two different devices** (phone and laptop, say).
Each takes about a minute: the page shows a secret, your authenticator app turns
it into a six-digit code, you type the code back.

**Where.** `https://admin.natural-intelligence.uk/security` once this branch is
deployed. Until then, locally.

**Why two.** One factor is authentication; two is authentication plus a way back
in. You are the only administrator — with one factor, a lost phone locks you out
of a system holding health records, and the only way back in would be the
service role, which is the bypass the requirement exists to close. **Two factors
on two devices is the recovery procedure**, and it needs no new mechanism.

**Why it cannot be done here.** Enrolment happens in the provider's own flow and
needs your authenticator app. I never see or type a factor.

**What changed on 14 December.** The brief was right that my first design left a
permanent fail-open. It is now two separate questions:

- **Using the admin application** still lets you through when recovery is not
  established, so switching enforcement on cannot lock you out.
- **Touching genuine health records** now refuses in **every** state except one:
  flag on, two verified factors, and this session having presented a factor.
  Unreadable refuses. Unknown refuses. Not-enforced refuses.

So the enforcement gap is no longer a route to real records.

**After you enrol**, tell me and I will set `ADMIN_MFA_ENFORCED=true`. The order
matters: enrol first, switch second.

**If you lose a device:** sign in with the other one, enrol a replacement, then
remove the lost factor in the Supabase dashboard (Authentication → Users → your
user → MFA). Nothing in NI removes a factor, deliberately.

---

## 3 · Four test identities

**What to do.** Create these four mailboxes or aliases and confirm they receive
mail:

```
ni-test-casetaker@natural-intelligence.uk
ni-test-supervised@natural-intelligence.uk
ni-test-specialist@natural-intelligence.uk
ni-test-coach@natural-intelligence.uk
```

**Where.** Your mail provider for the `natural-intelligence.uk` domain.

**Why it cannot be done here.** I have no access to your DNS or mail hosting,
and I will not create Production accounts against addresses that may not reach
you — a sign-up confirmation going nowhere leaves an unverifiable account on a
system holding health records.

**Why it matters.** Every authenticated end-to-end test needs real sessions for
the four canonical roles. Everything proven so far is proven at the database and
domain level, which is real evidence and is not the same thing.

**Note:** `NI_TEST_CAST_ALIASES_CONFIRMED` exists as a flag; it does not make
the aliases work, it records that you have confirmed they do.

---

## 4 · Five environment flag values

**What to do.** Either read me the current Production values, or add my Vercel
access to the project's environment variables.

**Where.** Vercel → each project → Settings → Environment Variables.

**Why it cannot be done here.** The Vercel API returns **403** when I list
project environment variables. I can see deployments and domains; not these.

**The flags that decide actual behaviour:**

| Flag | What it turns on | What I believe, and how confident |
|---|---|---|
| `INTAKE_COLLECTION_ENABLED` | collecting intake answers | **ON** — proved by observation 2026-11-06 |
| `INTAKE_V2_ENABLED` | the V2 intake | unknown |
| `PRACTITIONER_REVIEW_PACKS_ENABLED` | the pack path in the care workspace | **OFF** — it is the default, and 0 packs exist |
| `AI_INTERPRETATION_ENABLED` | held clinical AI | **OFF** — nothing has ever run |
| `COCKPIT_PILOT_REVIEW_ENABLED` | Founder Review Mode | unknown |

**Why it matters.** Three of these are inferred rather than read. An inference
about what is switched on in a system holding health records is not good enough
to plan a pilot around.

---

## 5 · Testing activation hold

**What to do.** Authorise a migration when you want a Production test cast.

**Where.** Here, in a reply.

**Why it cannot be done here, or anywhere else.** The hold is enforced in the
database and **by design only a migration can lift it** — there is deliberately
no application path, no admin switch and no RPC. That was the point.

**Recommendation: leave it closed** until items 2, 3 and 4 are done. There is
nothing it currently blocks that local synthetic testing has not covered.

---

## 6 · Clinical validation — for a practitioner, not for you

**What to do.** Pass one document to an appropriately qualified practitioner:
[`docs/clinical/annex1-link-validation-pack.md`](../clinical/annex1-link-validation-pack.md).

**What it contains — four decisions, deliberately in one pack:**

- **A** — three Annex 1 mappings where NI's own reading is doubtful. *A "no" is
  the expected answer on all three*; they are in the pack because leaving them
  unasked would be worse.
- **B** — seven ordinary section mappings.
- **C** — one conditional routing proposal (item 13, temple/eye pain, age 50+).
- **D** — **new**: may a practitioner read the client's own account of their
  health, and in what form? Five options, no recommendation between them.

**Why it cannot be done here.** These are clinical judgements. I will not invent
clinical mappings, and I will not widen an approved privacy rule on my own
reading of what a practitioner needs.

**What carries on regardless.** Everything except adaptive clinical branching
and narrative in packs. The 16 immediate-notice rules already reach every
client through the universal safety layer.

---

## 7 · Protocol freeze-release

**What to do.** Authorise (a) patching `0061_protocol_version_items.sql` and
(b) applying the patched version as a **new** migration number.

**Why it is frozen, precisely.** 0061 `create or replace`s
`enforce_protocol_signature_authority()` and, at line 280, calls the
**role-neutral** `practitioner_assignment_eligibility(auth.uid())`. Migration
**0064 is live** and replaced that same function with **role-aware Lead**
eligibility. So **applying 0061 today would silently revert protocol-signing
authority to the role-neutral question** — verified by running 0061's function
against a post-0064 database.

**What I would do.** Patch the call to the role-aware function, prove it against
a post-0064 database, and bring you the smallest coherent migration. The
original 0061 stays unapplied and unrestored either way.

**Why it matters.** Signed Protocol and DailyPath are the last two steps of the
pathway, and both sit behind this.

**Recommendation: authorise the patch**, review the migration before it is
applied.

---

## 8 · Indemnity and cyber insurance

**What to do.** Obtain a quote for NI's own corporate professional indemnity and
cyber cover.

**Why it cannot be done here.** It is a commercial purchase, and I will not
commit NI to a recurring third-party cost.

**Why it matters, in numbers.** Your own commercial architecture names this as a
direct delivery cost and records it as *"currently unquoted and open"*. **Every
contribution figure NI has is before this cost.** At the £40–60 planning anchor
an Initial Care Review contributes £169–£129; how much of that survives
insurance is unknown, and it is the difference between a viable service and a
busy one.

---

## 9 · Commercial activation

Not one decision but several, and none is urgent until a client is ready to pay.

| Sub-item | Your action | Why |
|---|---|---|
| **VAT** | ask your accountant | Health-service exemption applies only to **statutorily registered** professionals within their profession; NI will make mixed supplies; and as **principal** your taxable turnover is the **gross client price**, so the £90,000 threshold arrives far sooner than an agency model's. Your own document calls this *"a volume deadline, not a calendar one"*. Nothing in NI computes a VAT figure. |
| **Payment provider** | choose one | None is chosen; nothing in the code references any processor. |
| **Consumer terms, cancellation, refunds** | legal | Required before taking money. |
| **Practitioner rates beyond the pilot** | agree per practitioner | £30/hour is recovered and **bounded to five to ten cases with one practitioner**. The private network is individually contracted; NI has no default, and the code refuses to invent one. |
| **Specialist Contribution scope** | operational rule | £95 standard / £85 member against 60 authorised minutes breaks even at £95 / £85 an hour. A specialist at £90/hour is delivered at 5% standard and **at a loss on the member price**. It is a **floor**, so wider scope must raise the charge. |

---

## What is NOT on this list

Deliberately. These are mine:

- Attributing the remaining admin actions — done 14 December, all 30 covered
- Completing the care pathway UI
- The Protocol migration patch itself (item 7 is the authorisation, not the work)
- Any further concurrency or regression testing
- Deploying this branch

---

## If you only do two things

**Item 2 (enrol two factors)** and **item 1 (authorise 0077)**. Between them they
unblock genuine health data and make pack access follow consent — the two things
standing between NI and using the platform on a real person.
