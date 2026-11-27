import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import {
  createServerSupabaseClient, createAdminClient,
  getCaseTeam, getTestingMode, authorityActionsBlocked, getOverrideScope,
  getEffectiveEligibility, classifyAuthority, listPeople, getAuditTrail,
  TEAM_SLOTS, COCKPIT_AUDIT_ACTIONS, TESTING_MODE_UNKNOWN_REASON,
  type CockpitRole, type CaseTeamMember, type AuthorityState,
} from '@natural-intelligence/db'
import {
  Pill, AuthorityBadge, Field, SectionCard, WithheldNotice,
} from '@/app/components/cockpit/Primitives'
import { SlotPanel } from './SlotPanel'

// ─── Case team panel ─────────────────────────────────────────────────────────
//
// FIVE SLOTS, THREE DATABASE ROLES.
//
// The database stores three clinical role values — lead, care_team, student —
// plus the non-clinical contributor 0072 added. The Founder works with five
// distinct jobs: a Case Taker and a Supervised Practitioner are different
// responsibilities that happen to share the `student` value, and a Specialist
// is a scoped care_team contribution.
//
// Both are shown. Each slot names the underlying role it writes, so nothing is
// invented and nobody has to guess which database value a slot corresponds to.
//
// REPLACING IS ENDING PLUS ASSIGNING, IN THAT ORDER, AND BOTH ARE VISIBLE.
// There is no silent swap: the outgoing assignment is ended with a reason and
// stays in the history below.

export const dynamic = 'force-dynamic'

function when(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export default async function CaseTeamPage({ params }: { params: { caseId: string } }) {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const admin = createAdminClient()
  const { data: viewer } = await admin
    .from('profiles').select('role').eq('id', user.id).single()
  if (viewer?.role !== 'admin') redirect('https://natural-intelligence.uk')

  const team = await getCaseTeam(admin, params.caseId)
  if (!team) notFound()

  const [testing, scope, people, audit] = await Promise.all([
    getTestingMode(admin),
    getOverrideScope(admin),
    listPeople(admin),
    getAuditTrail(admin, { actions: COCKPIT_AUDIT_ACTIONS, limit: 25 }),
  ])
  const actionsWithheld = authorityActionsBlocked(testing)

  // Candidates: practitioners only. Everyone is offered, including people the
  // database will refuse — the refusal is informative, and hiding candidates
  // would be this page deciding authority.
  const candidates = people
    .filter((p) => p.isPractitioner)
    .map((p) => ({
      id: p.id,
      label: `${p.fullName ?? 'Unnamed'}${p.isTestData ? ' [test]' : ''}`
        + `${p.practitionerCategory ? ` · ${p.practitionerCategory}` : ' · category not set'}`,
      isTest: p.isTestData,
    }))

  // Effective authority for each person actually holding a slot. This is the
  // question that matters on this page: not "could someone be assigned" but
  // "does the person sitting in this slot currently have authority".
  const occupantAuthority = new Map<string, AuthorityState>()
  await Promise.all(team.active.map(async (m) => {
    const v = await getEffectiveEligibility(
      admin, m.practitionerId, team.caseId, m.role as CockpitRole,
    )
    const person = people.find((p) => p.id === m.practitionerId)
    occupantAuthority.set(m.id, classifyAuthority(v, scope, {
      isTestIdentity: person?.isTestData === true,
      caseIsTest: team.caseIsTest,
      assigned: true,
    }))
  }))

  // Group the occupants by slot. A `student` row cannot be told apart from
  // another `student` row by the database alone, so the two student slots are
  // filled in order of assignment and the panel says so rather than pretending
  // the distinction is stored.
  const bySlot = new Map<string, CaseTeamMember[]>()
  for (const slot of TEAM_SLOTS) bySlot.set(slot.slot, [])
  const studentRows = team.active.filter((m) => m.role === 'student')
  for (const m of team.active) {
    if (m.role === 'student') continue
    const slot = TEAM_SLOTS.find((s) => s.role === m.role)
    if (slot) bySlot.get(slot.slot)!.push(m)
  }
  if (studentRows[0]) bySlot.get('case_taker')!.push(studentRows[0])
  if (studentRows[1]) bySlot.get('supervised')!.push(studentRows[1])
  for (const extra of studentRows.slice(2)) bySlot.get('supervised')!.push(extra)

  return (
    <div className="p-6 lg:p-8 max-w-[1100px] mx-auto">
      <nav className="mb-4 text-[12.5px]" style={{ color: '#7A8A7E' }}>
        <Link href="/cases" className="hover:underline">Cases</Link>
        <span className="mx-1.5">/</span>
        <span className="font-mono">{team.caseId.slice(0, 8)}</span>
      </nav>

      <header className="mb-6">
        <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
          <h1 className="text-2xl font-semibold" style={{ color: '#1F2F23' }}>Case team</h1>
          <Pill>{team.caseStatus}</Pill>
          {team.caseIsTest
            ? <Pill tone="test">Designated test case</Pill>
            : <Pill tone="neutral">Live case</Pill>}
        </div>
        <p className="text-[13px]" style={{ color: '#5A6A5E' }}>
          Client{' '}
          <Link href={`/people/${team.clientId}`} className="hover:underline" style={{ color: '#2E4636' }}>
            {team.clientName ?? 'No name recorded'}
          </Link>
          {' · '}<span className="font-mono text-[12px]" style={{ color: '#9A9A9A' }}>{team.caseId}</span>
        </p>
      </header>

      {actionsWithheld && (
        <div className="mb-5"><WithheldNotice reason={TESTING_MODE_UNKNOWN_REASON} /></div>
      )}

      {!team.caseIsTest && (
        <div
          role="note"
          className="rounded-lg px-4 py-3 text-[12.5px] leading-relaxed mb-5"
          style={{ background: '#F1ECE2', border: '1px solid #DED5C6', color: '#4A544C' }}
        >
          This is a <strong>live case</strong>. Testing mode never applies to it, whatever the
          master switch says, so every role here requires genuine professional eligibility and
          the database will refuse anything less.
        </div>
      )}

      {/* ── The five slots ──────────────────────────────────────────────── */}
      <SectionCard
        title="Team slots"
        subtitle="Five jobs, mapped onto the roles the database actually stores"
      >
        <div className="space-y-4">
          {TEAM_SLOTS.map((slot) => {
            const occupants = bySlot.get(slot.slot) ?? []
            return (
              <SlotPanel
                key={slot.slot}
                caseId={team.caseId}
                slotLabel={slot.label}
                teamRole={slot.role}
                clinical={slot.clinical}
                occupants={occupants.map((m) => ({
                  roleId: m.id,
                  practitionerId: m.practitionerId,
                  name: m.practitionerName ?? 'No name recorded',
                  supervisorName: m.supervisorName,
                  hasSupervisor: m.supervisorId !== null,
                  startedAt: when(m.startedAt),
                  authority: occupantAuthority.get(m.id) ?? 'UNKNOWN',
                }))}
                candidates={candidates}
                needsSupervisor={slot.role === 'student'}
                caseIsTest={team.caseIsTest}
                testingModeOn={testing.status === 'on'}
                withheld={actionsWithheld}
              />
            )
          })}
        </div>

        <p className="mt-4 text-[11.5px] leading-relaxed" style={{ color: '#8A8A8A' }}>
          The Case Taker and Supervised Practitioner slots both write the database role
          <code className="mx-1">student</code>. The database does not distinguish them, so they
          are filled in order of assignment — the distinction is the Founder&rsquo;s, not the
          record&rsquo;s, and this panel does not pretend otherwise.
        </p>
      </SectionCard>

      {/* ── History ─────────────────────────────────────────────────────── */}
      <SectionCard
        title="Assignment history"
        subtitle="Ended roles, kept permanently"
      >
        {team.history.length === 0 ? (
          <p className="text-[13.5px]" style={{ color: '#5A6A5E' }}>
            No roles have been ended on this case.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]" style={{ borderCollapse: 'collapse', minWidth: 680 }}>
              <thead>
                <tr className="text-left">
                  {['Person', 'Role', 'Supervisor', 'From', 'Ended', 'Reason'].map((h) => (
                    <th key={h} scope="col"
                      className="px-3 py-2 font-medium text-[11px] uppercase tracking-wide"
                      style={{ color: '#7A8A7E', borderBottom: '1px solid #E0D4BE' }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {team.history.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3 py-2 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                      <Link href={`/people/${m.practitionerId}`} className="hover:underline"
                        style={{ color: '#2E4636' }}
                      >
                        {m.practitionerName ?? 'No name recorded'}
                      </Link>
                    </td>
                    <td className="px-3 py-2 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                      <Pill>{m.role}</Pill>
                    </td>
                    <td className="px-3 py-2 align-top" style={{ borderBottom: '1px solid #EFE8DA', color: '#5A6A5E' }}>
                      {m.supervisorId ? (m.supervisorName ?? 'Name not recorded') : '—'}
                    </td>
                    <td className="px-3 py-2 align-top" style={{ borderBottom: '1px solid #EFE8DA', color: '#5A6A5E' }}>
                      {when(m.startedAt) ?? '—'}
                    </td>
                    <td className="px-3 py-2 align-top" style={{ borderBottom: '1px solid #EFE8DA', color: '#5A6A5E' }}>
                      {when(m.endedAt) ?? '—'}
                    </td>
                    <td className="px-3 py-2 align-top text-[12px]" style={{ borderBottom: '1px solid #EFE8DA', color: '#5A6A5E' }}>
                      {m.endReason ?? <span style={{ color: '#8A6B22' }}>No reason recorded</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* ── Audit ───────────────────────────────────────────────────────── */}
      <SectionCard
        title="Audit trail"
        subtitle="Structural facts only — never clinical content"
      >
        {audit.length === 0 ? (
          <p className="text-[13.5px]" style={{ color: '#5A6A5E' }}>
            No Cockpit activity recorded yet.
          </p>
        ) : (
          <ul className="space-y-2">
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
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[11.5px] leading-relaxed" style={{ color: '#8A8A8A' }}>
          <code>testing_mode.changed</code>, <code>case_team_role.assigned</code> and
          {' '}<code>case_team_role.ended</code> are written by database triggers, so they cannot
          be skipped by any caller. Rows reading <em>actor not recorded</em> on an <em>ended</em>
          {' '}action are the known attribution gap in the database trigger; the Cockpit writes a
          matching <code>cockpit.case_role.ended_by</code> row so the acting administrator is
          never lost.
        </p>
      </SectionCard>

      <SectionCard title="Case facts" subtitle="Read-only">
        <dl className="grid sm:grid-cols-2 gap-x-8">
          <Field label="Case id" value={<span className="font-mono text-[12px]">{team.caseId}</span>} />
          <Field label="Status" value={team.caseStatus} />
          <Field label="Designation" value={team.caseIsTest ? 'Designated test data' : 'Live data'} />
          <Field label="Active roles" value={String(team.active.length)} />
        </dl>
      </SectionCard>
    </div>
  )
}
