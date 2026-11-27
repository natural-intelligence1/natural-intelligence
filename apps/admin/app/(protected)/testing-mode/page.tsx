import { redirect } from 'next/navigation'
import {
  createServerSupabaseClient, createAdminClient,
  getTestingMode, getOverrideScope, getAuditTrail, listPeople, listCases,
  TEST_CAST, COCKPIT_AUDIT_ACTIONS,
} from '@natural-intelligence/db'
import { NEVER_OVERRIDDEN_BLOCKERS } from '@natural-intelligence/db/cockpit/authority'
import {
  Pill, Field, SectionCard, BLOCKER_TEXT,
} from '@/app/components/cockpit/Primitives'
import { SwitchControls } from './SwitchControls'
import { CastControls } from './CastControls'
import { isDevOnlyEnvironment } from '@natural-intelligence/db/environment'
import { castAliasesConfirmed } from '@/lib/runtimeEnv'

// ─── The master testing switch ───────────────────────────────────────────────
//
// One row in one table grants every override in the system. This page is where
// the Founder sees it, and the design follows from one asymmetry:
//
//   TURNING IT ON   is the dangerous direction. Unavailable in Production.
//   TURNING IT OFF  is the safe direction. Available everywhere, always.
//
// The OFF control is never disabled — not when the state is unknown, not when
// the environment cannot be determined, not while another action is pending.
// Any condition that could disable it is a condition in which someone might
// most need it.
//
// The page also states what the switch CANNOT do, because a switch described
// only by what it permits invites the belief that it permits everything.

export const dynamic = 'force-dynamic'

function when(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleString('en-GB', {
        day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
      })
}

export default async function TestingModePage() {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const admin = createAdminClient()
  const { data: viewer } = await admin
    .from('profiles').select('role').eq('id', user.id).single()
  if (viewer?.role !== 'admin') redirect('https://natural-intelligence.uk')

  const [testing, scope, audit, people, cases] = await Promise.all([
    getTestingMode(admin),
    getOverrideScope(admin),
    getAuditTrail(admin, { actions: COCKPIT_AUDIT_ACTIONS, limit: 20 }),
    listPeople(admin),
    listCases(admin),
  ])
  const isProd = !isDevOnlyEnvironment()

  const testIdentities = people.filter((p) => p.isTestData)
  const testCases = cases.filter((c) => c.isTest)
  const castPresent = TEST_CAST.filter((m) =>
    people.some((p) => p.fullName === m.displayName))

  const stateTone = testing.status === 'on' ? 'test' : testing.status === 'off' ? 'good' : 'bad'

  return (
    <div className="p-6 lg:p-8 max-w-[1000px] mx-auto">
      <header className="mb-6">
        <p className="text-[11px] font-medium tracking-[0.14em] uppercase mb-1"
          style={{ color: '#7A8A7E' }}
        >
          Admin Cockpit
        </p>
        <h1 className="text-2xl font-semibold mb-2" style={{ color: '#1F2F23' }}>
          Pre-launch testing mode
        </h1>
        <p className="text-[14px] leading-relaxed max-w-3xl" style={{ color: '#4A5A4E' }}>
          One switch, in one row of the database, granting every eligibility override in the
          system. The database enforces it; this page only shows it and offers to change it.
        </p>
      </header>

      {/* ── State ───────────────────────────────────────────────────────── */}
      <SectionCard
        title="Current state"
        subtitle="Read live from the authoritative row on every page load"
        actions={
          <Pill tone={stateTone}>
            {testing.status === 'on' ? 'ON' : testing.status === 'off' ? 'OFF' : 'UNKNOWN'}
          </Pill>
        }
      >
        {testing.status === 'unknown' ? (
          <div
            role="alert"
            className="rounded-lg px-4 py-3 text-[13px] leading-relaxed mb-4"
            style={{ background: '#FBEAE7', border: '1px solid #C0392B', color: '#7A2318' }}
          >
            <strong className="block mb-1">The switch could not be read.</strong>
            This is not the same as off. The database may be granting overrides right now, and
            nothing on these screens can tell you whether it is. Authority-sensitive actions are
            withheld across the Cockpit until this clears.
            {testing.readError && (
              <span className="block mt-1.5 text-[12px]">Read failure: {testing.readError}</span>
            )}
          </div>
        ) : null}

        <dl className="grid sm:grid-cols-2 gap-x-8 mb-4">
          <Field
            label="Override authority"
            value={
              testing.status === 'on' ? 'Enabled'
                : testing.status === 'off' ? 'Withdrawn'
                  : null
            }
            hint={testing.status === 'unknown' ? 'Cannot be established' : undefined}
          />
          <Field
            label="New cases are designated"
            value={
              testing.newCasesDefaultTest === null ? null
                : testing.newCasesDefaultTest ? 'Test data' : 'Live data'
            }
            hint="At launch this becomes live data"
          />
          <Field label="Last changed" value={when(testing.changedAt)} />
          <Field
            label="Changed by"
            value={testing.changedByName ?? (testing.changedBy ? 'Name not recorded' : null)}
          />
          <Field label="Designated test identities" value={String(testIdentities.length)} />
          <Field label="Designated test cases" value={String(testCases.length)} />
        </dl>

        <SwitchControls
          status={testing.status}
          newCasesDefaultTest={testing.newCasesDefaultTest}
          enablingAvailable={!isProd}
          environmentLabel={isProd ? 'Production' : 'Non-production'}
        />
      </SectionCard>

      {/* ── Scope ───────────────────────────────────────────────────────── */}
      <SectionCard
        title="What the switch permits"
        subtitle="Read from overridable_eligibility_blockers() — not restated in application code"
      >
        {scope.available ? (
          <>
            <p className="text-[13px] mb-3" style={{ color: '#4A5A4E' }}>
              When on, a <strong>designated test identity</strong> may hold a role on a
              {' '}<strong>designated test case</strong> despite these{' '}
              {scope.blockers.length} gaps — and only these. Every one of them is
              <em> absent evidence</em>: something not yet recorded.
            </p>
            <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-1 mb-1">
              {scope.blockers.map((b) => (
                <li key={b} className="text-[12.5px] flex items-start gap-2">
                  <span aria-hidden className="inline-block flex-shrink-0 rounded-full mt-[6px]"
                    style={{ width: 6, height: 6, background: '#B8862B' }}
                  />
                  <span style={{ color: '#3A4A3E' }}>{BLOCKER_TEXT[b] ?? b}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-[13px]" style={{ color: '#7A2318' }}>
            The override scope could not be read from the database. It is not listed from memory
            here, because a scope quoted from application code could differ from the one actually
            enforced.
          </p>
        )}
      </SectionCard>

      <SectionCard
        title="What the switch never overrides"
        subtitle="Adverse findings, and one governance rule"
      >
        <p className="text-[13px] mb-3" style={{ color: '#4A5A4E' }}>
          These are not gaps in evidence — they are evidence of a problem. No switch, no
          designation and no administrator reaches them, and the database refuses them with
          testing mode on exactly as it does with it off.
        </p>
        <ul className="space-y-1">
          {NEVER_OVERRIDDEN_BLOCKERS.map((b) => (
            <li key={b} className="text-[12.5px] flex items-start gap-2">
              <span aria-hidden className="inline-block flex-shrink-0 rounded-full mt-[6px]"
                style={{ width: 6, height: 6, background: '#C0392B' }}
              />
              <span style={{ color: '#3A4A3E' }}>{BLOCKER_TEXT[b] ?? b}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[12px] leading-relaxed" style={{ color: '#6A7A6E' }}>
          Testing mode also changes nothing about a <strong>live case</strong>. A role on a case
          that is not designated test data always needs genuine professional eligibility,
          whatever the switch says.
        </p>
      </SectionCard>

      {/* ── The cast ────────────────────────────────────────────────────── */}
      <SectionCard
        title="Test cast"
        subtitle="Four controlled identities, carrying no fabricated professional evidence"
      >
        <p className="text-[13px] leading-relaxed mb-3" style={{ color: '#4A5A4E' }}>
          Each cast member is created with <strong>no category, no registration, no DBS
          status, no indemnity and no scope approval</strong>. Nothing professional is invented.
          Every resulting gap sits inside the published override scope, so testing mode can set
          it aside honestly — and their professional category reads
          {' '}<em>Not established</em> on every screen, which is true.
        </p>

        <ul className="space-y-1.5 mb-4">
          {TEST_CAST.map((m) => {
            const present = people.some((p) => p.fullName === m.displayName)
            return (
              <li key={m.slot} className="text-[12.5px] flex flex-wrap items-center gap-2">
                <span style={{ color: '#2A3A2E', minWidth: 230 }}>{m.displayName}</span>
                <Pill tone={m.clinical ? 'neutral' : 'warn'}>
                  {m.clinical ? m.role : `${m.role} — non-clinical`}
                </Pill>
                <span className="font-mono text-[11.5px]" style={{ color: '#8A8A8A' }}>
                  {m.email}
                </span>
                {present
                  ? <Pill tone="good">Present</Pill>
                  : <Pill tone="unknown">Not created</Pill>}
              </li>
            )
          })}
        </ul>

        <CastControls
          castPresent={castPresent.length}
          castTotal={TEST_CAST.length}
          testingModeOn={testing.status === 'on'}
          isProduction={isProd}
          aliasesConfirmed={castAliasesConfirmed()}
        />

        <p className="mt-3 text-[11.5px] leading-relaxed" style={{ color: '#8A8A8A' }}>
          Clearing the cast <strong>ends roles; it never deletes history</strong>. The identities
          and every past assignment remain, because assignment history is the record of who was
          responsible when.
        </p>
      </SectionCard>

      {/* ── Audit ───────────────────────────────────────────────────────── */}
      <SectionCard title="Recent governance activity" subtitle="Structural facts only">
        {audit.length === 0 ? (
          <p className="text-[13.5px]" style={{ color: '#5A6A5E' }}>Nothing recorded yet.</p>
        ) : (
          <ul className="space-y-1.5">
            {audit.map((a) => (
              <li key={a.id} className="text-[12.5px] flex flex-wrap items-baseline gap-x-2"
                style={{ color: '#4A5A4E' }}
              >
                <span className="font-mono text-[11.5px]" style={{ color: '#7A8A7E' }}>
                  {when(a.createdAt) ?? '—'}
                </span>
                <Pill>{a.action}</Pill>
                <span>
                  {a.actorName ?? (a.actorId
                    ? <span className="font-mono text-[11px]">{a.actorId.slice(0, 8)}</span>
                    : <span style={{ color: '#8A6B22' }}>actor not recorded</span>)}
                </span>
                {a.action === 'testing_mode.changed' && a.metadata && (
                  <span className="text-[11.5px]" style={{ color: '#6A7A6E' }}>
                    {String(a.metadata.enabled_before)} → {String(a.metadata.enabled_after)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  )
}
