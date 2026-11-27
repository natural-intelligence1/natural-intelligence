import { notFound } from 'next/navigation'
import { isDevOnlyEnvironment } from '@natural-intelligence/db/environment'
import type { TestingModeState } from '@natural-intelligence/db/cockpit/authority'
import { TestingModeBanner } from '@/app/components/TestingModeBanner'
import {
  Pill, AuthorityBadge, BlockerList, Field, SectionCard, WithheldNotice,
} from '@/app/components/cockpit/Primitives'

// ─── Fixture-backed visual verification of the Cockpit components ────────────
//
// WHAT THIS IS, AND WHAT IT IS NOT.
//
// It renders the REAL components — the same TestingModeBanner the protected
// layout mounts, the same AuthorityBadge the Person page uses — against
// hand-written fixtures, so all three testing-mode states and all six
// authority states can be SEEN at once. The ON and UNKNOWN states are
// otherwise hard to photograph: one needs the switch flipped, and the other
// needs the database read to fail.
//
// IT IS NOT END-TO-END VERIFICATION. Nothing here touches the database, no
// eligibility is computed, no switch is read. It proves these components
// render correctly given a state; it proves nothing about whether the state
// they are handed is the right one. That second question is answered by the
// authenticated Cockpit and by the unit and acceptance suites, and the two
// kinds of evidence must not be confused — so the page says so at the top, in
// the screenshot, where it cannot be cropped out of the claim.
//
// WHY IT IS NOT AN AUTHENTICATION BYPASS
//
// Two independent reasons, either sufficient:
//
//   1. isDevOnlyEnvironment() fails closed and refuses Production AND Vercel
//      preview builds. In Production this route is a 404 — not a 403, not a
//      redirect. There is nothing here to bypass.
//   2. It imports no database client and reads no request context. Even if it
//      somehow rendered, it would disclose nothing: every value below is a
//      literal written into this file.
//
// A structural test in packages/db asserts both properties.

export const dynamic = 'force-dynamic'

const FIXED_DATE = '2026-11-27T09:15:00.000Z'

const SWITCH_STATES: { label: string; note: string; state: TestingModeState }[] = [
  {
    label: 'ON',
    note: 'Overrides are live. Amber, and it names who switched it on and when.',
    state: {
      status: 'on', enabled: true, newCasesDefaultTest: true,
      changedBy: 'fixture', changedByName: 'K Rahman', changedAt: FIXED_DATE,
      readError: null,
    },
  },
  {
    label: 'OFF',
    note: 'Normal authority, positively confirmed. Quiet, but present — so a blank '
      + 'page edge means the banner itself failed rather than "all clear".',
    state: {
      status: 'off', enabled: false, newCasesDefaultTest: true,
      changedBy: null, changedByName: null, changedAt: null, readError: null,
    },
  },
  {
    label: 'UNKNOWN',
    note: 'The read failed. This is the state the original design got wrong by '
      + 'reporting it as OFF, which would have hidden live override authority '
      + 'behind an ordinary-looking page.',
    state: {
      status: 'unknown', enabled: false, newCasesDefaultTest: null,
      changedBy: null, changedByName: null, changedAt: null,
      readError: 'could not read the testing_mode row (fixture)',
    },
  },
]

const AUTHORITY_FIXTURES = [
  { state: 'ELIGIBLE' as const, note: 'Genuine professional eligibility. No override involved.' },
  { state: 'OVERRIDE_ACTIVE' as const, note: 'Live authority the database granted through the override.' },
  { state: 'WOULD_BE_ELIGIBLE' as const, note: 'A HYPOTHETICAL. Dashed, italic, and labelled in words.' },
  { state: 'NOT_ELIGIBLE' as const, note: 'Not eligible, and the override would not help.' },
  { state: 'NEVER_PERMITTED' as const, note: 'An adverse finding. No switch ever reaches it.' },
  { state: 'UNKNOWN' as const, note: 'The spine could not be asked. Nothing is claimed.' },
]

export default function CockpitVisualPreview() {
  // Absent in Production and in preview builds. A 404, with nothing to probe.
  if (!isDevOnlyEnvironment()) notFound()

  return (
    <div style={{ background: '#FBF9F4', minHeight: '100vh' }}>
      <div className="max-w-[1100px] mx-auto px-6 py-8">
        <div
          role="note"
          className="rounded-lg px-4 py-3.5 mb-7"
          style={{ background: '#EFEFF2', border: '2px solid #4A4A55', color: '#2A2A33' }}
        >
          <p className="text-[13px] font-bold uppercase tracking-[0.08em] mb-1">
            Fixture-backed visual verification — not end-to-end
          </p>
          <p className="text-[12.5px] leading-relaxed">
            These are the real Cockpit components rendered against hand-written fixtures. No
            database is read, no eligibility is computed, no switch is consulted. This page
            shows that each state <em>renders</em> correctly; it shows nothing about whether
            the state a live screen receives is the right one. The authenticated Cockpit and
            the unit and acceptance suites answer that.
          </p>
        </div>

        <h1 className="text-2xl font-semibold mb-1" style={{ color: '#1F2F23' }}>
          Admin Cockpit — component states
        </h1>
        <p className="text-[13px] mb-8" style={{ color: '#5A6A5E' }}>
          WP3 §19 C/D/E. Fixtures only.
        </p>

        {/* ── The three banner states ──────────────────────────────────── */}
        <h2 className="text-[16px] font-semibold mb-3" style={{ color: '#2A3A2E' }}>
          Testing-mode banner — all three states
        </h2>
        {SWITCH_STATES.map(({ label, note, state }) => (
          <div key={label} className="mb-6">
            <div className="flex flex-wrap items-baseline gap-2 mb-1.5">
              <Pill tone={label === 'ON' ? 'test' : label === 'OFF' ? 'good' : 'bad'}>
                {label}
              </Pill>
              <span className="text-[12px]" style={{ color: '#6A7A6E' }}>{note}</span>
            </div>
            {/* The real component, handed nothing but the fixture. */}
            <div className="rounded-lg overflow-hidden" style={{ border: '1px solid #E0D4BE' }}>
              <TestingModeBanner state={state} />
            </div>
          </div>
        ))}

        {/* ── Authority states ─────────────────────────────────────────── */}
        <SectionCard
          title="Authority states"
          subtitle="Five distinguishable states, plus an honest sixth for a failed read"
        >
          <ul className="space-y-3">
            {AUTHORITY_FIXTURES.map(({ state, note }) => (
              <li key={state} className="flex flex-col gap-1">
                <AuthorityBadge state={state} />
                <span className="text-[11.5px]" style={{ color: '#7A8A7E' }}>{note}</span>
              </li>
            ))}
          </ul>
        </SectionCard>

        {/* ── Blockers ─────────────────────────────────────────────────── */}
        <SectionCard
          title="Blockers, with and without a readable override scope"
          subtitle="Absent evidence is worded differently from an adverse finding"
        >
          <div className="grid sm:grid-cols-2 gap-6">
            <div>
              <p className="text-[12px] mb-2" style={{ color: '#6A7A6E' }}>
                Scope readable — each blocker marked in or out of it
              </p>
              <BlockerList
                blockers={[
                  'practitioner_class_not_set', 'indemnity_missing',
                  'dbs_outstanding', 'some_unrecognised_code',
                ]}
                scope={['practitioner_class_not_set', 'indemnity_missing']}
              />
            </div>
            <div>
              <p className="text-[12px] mb-2" style={{ color: '#6A7A6E' }}>
                Scope unreadable — nothing is marked either way rather than guessed
              </p>
              <BlockerList
                blockers={['practitioner_class_not_set', 'indemnity_missing', 'dbs_outstanding']}
              />
            </div>
          </div>
        </SectionCard>

        {/* ── Truthful absence ─────────────────────────────────────────── */}
        <SectionCard
          title="Truthful absence"
          subtitle="A field with no value says so. It is never blank, zero or inferred."
        >
          <dl className="grid sm:grid-cols-2 gap-x-8">
            <Field label="Professional category" value={null}
              hint="Overridable under testing mode (practitioner_class_not_set)" />
            <Field label="Registration body" value={null} />
            <Field label="DBS status" value="outstanding"
              hint="An adverse DBS finding is never set aside by testing mode" />
            <Field label="Display name" value="NI Test — Case Taker" />
          </dl>
        </SectionCard>

        {/* ── Withheld ─────────────────────────────────────────────────── */}
        <SectionCard
          title="Withheld action"
          subtitle="Shown wherever an action is unavailable — always with the reason"
        >
          <WithheldNotice reason={
            'Assignment is withheld while the testing-mode switch cannot be read. Creating a '
            + 'role depends on whether override authority is active, and that is exactly what '
            + 'is currently unknown.'
          } />
        </SectionCard>
      </div>
    </div>
  )
}
