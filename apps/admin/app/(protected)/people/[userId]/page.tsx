import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import {
  createServerSupabaseClient, createAdminClient,
  getPerson, getRoleEligibility, getEffectiveEligibility, getOverrideScope,
  getTestingMode, authorityActionsBlocked, classifyAuthority, listCases,
  COCKPIT_ROLES, TEAM_SLOTS, TESTING_MODE_UNKNOWN_REASON,
  type CockpitRole, type PersonCaseRole, type AuthorityState,
} from '@natural-intelligence/db'
import {
  Pill, AuthorityBadge, BlockerList, Field, SectionCard, WithheldNotice,
} from '@/app/components/cockpit/Primitives'
import { AssignToCaseForm } from './AssignToCaseForm'

// ─── Person detail — what this identity may actually do ──────────────────────
//
// The page answers two different questions and never lets them blur:
//
//   1. WHAT IS TRUE OF THIS PERSON    professional eligibility, per role,
//                                     with the evidence and the gaps.
//   2. WHAT MAY THEY DO ON A CASE     effective authority, which depends on
//                                     the case, the designations and the
//                                     master switch.
//
// Question 2 is answered by 0071's effective_eligibility() — the same function
// the assignment trigger and the signing RPC consult. Nothing on this page
// recomputes an eligibility rule; if the spine cannot be reached the page says
// so and claims nothing.

export const dynamic = 'force-dynamic'

const ROLE_LABEL: Record<CockpitRole, string> = {
  lead: 'Lead Practitioner',
  care_team: 'Care Team / Specialist',
  student: 'Student / Case Taker',
  contributor: 'Coach (non-clinical)',
}

function when(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function RoleHistoryTable({ rows, empty }: { rows: readonly PersonCaseRole[]; empty: string }) {
  if (rows.length === 0) {
    return <p className="text-[13px]" style={{ color: '#7A8A7E' }}>{empty}</p>
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px]" style={{ borderCollapse: 'collapse', minWidth: 620 }}>
        <thead>
          <tr className="text-left">
            {['Case', 'Role', 'Supervisor', 'From', 'To', 'Reason'].map((h) => (
              <th key={h} scope="col" className="px-3 py-2 font-medium text-[11px] uppercase tracking-wide"
                style={{ color: '#7A8A7E', borderBottom: '1px solid #E0D4BE' }}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.caseId}-${r.role}-${r.startedAt}`}>
              <td className="px-3 py-2 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                <Link href={`/cases/${r.caseId}`} className="hover:underline" style={{ color: '#2E4636' }}>
                  {r.caseId.slice(0, 8)}
                </Link>
                {r.caseIsTest && <span className="ml-1.5"><Pill tone="test">Test</Pill></span>}
              </td>
              <td className="px-3 py-2 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                <Pill>{r.role}</Pill>
              </td>
              <td className="px-3 py-2 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                {/* A supervised role with no named supervisor is a real finding,
                    so it is stated rather than left blank. */}
                {r.supervisorId
                  ? (r.supervisorName ?? <span style={{ color: '#8A6B22' }}>Name not recorded</span>)
                  : <span style={{ color: '#7A8A7E' }}>—</span>}
              </td>
              <td className="px-3 py-2 align-top" style={{ borderBottom: '1px solid #EFE8DA', color: '#5A6A5E' }}>
                {when(r.startedAt) ?? '—'}
              </td>
              <td className="px-3 py-2 align-top" style={{ borderBottom: '1px solid #EFE8DA', color: '#5A6A5E' }}>
                {when(r.endedAt) ?? '—'}
              </td>
              <td className="px-3 py-2 align-top text-[12px]" style={{ borderBottom: '1px solid #EFE8DA', color: '#5A6A5E' }}>
                {r.endReason ?? '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default async function PersonPage({
  params, searchParams,
}: {
  params: { userId: string }
  searchParams?: { case?: string }
}) {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const admin = createAdminClient()
  const { data: viewer } = await admin
    .from('profiles').select('role').eq('id', user.id).single()
  if (viewer?.role !== 'admin') redirect('https://natural-intelligence.uk')

  const person = await getPerson(admin, params.userId)
  if (!person) notFound()

  const [testing, scope, cases] = await Promise.all([
    getTestingMode(admin), getOverrideScope(admin), listCases(admin),
  ])
  const actionsWithheld = authorityActionsBlocked(testing)

  // ── Question 1: actual professional eligibility, per role ────────────────
  const roleVerdicts = person.practitioner
    ? await Promise.all(COCKPIT_ROLES.map((r) => getRoleEligibility(admin, person.id, r)))
    : []

  // ── Question 2: effective authority inside a chosen case ─────────────────
  // The case must be chosen explicitly. There is no "most likely case" guess:
  // effective authority is meaningless without naming the case it concerns.
  const selectedCaseId = searchParams?.case ?? null
  const selectedCase = selectedCaseId ? cases.find((c) => c.id === selectedCaseId) ?? null : null

  let effective: { role: CockpitRole; state: AuthorityState; overrideUsed: boolean }[] = []
  if (person.practitioner && selectedCase) {
    const assignedRoles = new Set(person.activeRoles.map((r) => r.role))
    effective = await Promise.all(COCKPIT_ROLES.map(async (role) => {
      const v = await getEffectiveEligibility(admin, person.id, selectedCase.id, role)
      const state = classifyAuthority(v, scope, {
        isTestIdentity: person.isTestData || person.practitioner?.isTestData === true,
        caseIsTest: selectedCase.isTest,
        assigned: assignedRoles.has(role),
      })
      return { role, state, overrideUsed: v.overrideUsed }
    }))
  }

  const prac = person.practitioner

  return (
    <div className="p-6 lg:p-8 max-w-[1100px] mx-auto">
      <nav className="mb-4 text-[12.5px]" style={{ color: '#7A8A7E' }}>
        <Link href="/people" className="hover:underline">People</Link>
        <span className="mx-1.5">/</span>
        <span>{person.fullName ?? 'Unnamed identity'}</span>
      </nav>

      <header className="mb-6">
        <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
          <h1 className="text-2xl font-semibold" style={{ color: '#1F2F23' }}>
            {person.fullName ?? <span style={{ color: '#8A6B22' }}>No name recorded</span>}
          </h1>
          <Pill>{person.accountRole}</Pill>
          {person.isTestData && <Pill tone="test">Test identity</Pill>}
          {prac && (
            <Pill tone={prac.isActive ? 'good' : 'warn'}>
              {prac.isActive ? 'Practitioner — active' : `Practitioner — ${prac.status}`}
            </Pill>
          )}
          {!prac && <Pill>No practitioner record</Pill>}
        </div>
        <p className="text-[12px] font-mono" style={{ color: '#9A9A9A' }}>{person.id}</p>
      </header>

      {actionsWithheld && (
        <div className="mb-5">
          <WithheldNotice reason={TESTING_MODE_UNKNOWN_REASON} />
        </div>
      )}

      {/* ── The practitioner record ─────────────────────────────────────── */}
      {prac ? (
        <SectionCard
          title="Practitioner record"
          subtitle="What the record says. Blank fields are shown as not established, never filled in."
        >
          <dl className="grid sm:grid-cols-2 gap-x-8">
            <Field label="Display name" value={prac.displayName} />
            <Field
              label="Professional category"
              value={prac.category}
              hint={prac.category ? undefined : 'Overridable under testing mode (practitioner_class_not_set)'}
            />
            <Field label="Practitioner tier" value={prac.tier} />
            <Field label="Trust level" value={prac.trustLevel} />
            <Field label="Registration body" value={prac.registrationBody} />
            <Field label="Registration status" value={prac.registrationStatus} />
            <Field label="Indemnity required" value={
              prac.indemnityRequired === null ? null : prac.indemnityRequired ? 'Yes' : 'No'
            } />
            <Field label="Indemnity expiry" value={when(prac.insuranceExpiry)} />
            <Field
              label="DBS status"
              value={prac.dbsStatus}
              hint="An adverse DBS finding is never set aside by testing mode"
            />
            <Field label="DBS checked" value={when(prac.dbsCheckedAt)} />
            <Field label="Credentials verification" value={prac.credentialsVerificationStatus} />
            <Field label="Scope status" value={prac.scopeStatus} />
            <Field label="Test designation" value={prac.isTestData ? 'Designated test data' : 'Live data'} />
            <Field label="Record status" value={prac.status} />
          </dl>
        </SectionCard>
      ) : (
        <SectionCard title="Practitioner record" subtitle="None">
          <p className="text-[13.5px]" style={{ color: '#5A6A5E' }}>
            This identity has no practitioner record, so it holds no professional eligibility
            of any kind and cannot be assigned to a case team. That is a complete answer, not
            a missing one.
          </p>
        </SectionCard>
      )}

      {/* ── Question 1 ──────────────────────────────────────────────────── */}
      {prac && (
        <SectionCard
          title="Professional eligibility"
          subtitle="Per role, as the eligibility spine reports it. Independent of any case."
        >
          <div className="space-y-4">
            {roleVerdicts.map((v) => (
              <div key={v.role} className="rounded-lg px-4 py-3" style={{ background: '#FAF8F3' }}>
                <div className="flex flex-wrap items-center gap-2.5 mb-2">
                  <span className="text-[13.5px] font-medium" style={{ color: '#2A3A2E' }}>
                    {ROLE_LABEL[v.role]}
                  </span>
                  {!v.available
                    ? <Pill tone="unknown">Could not be established</Pill>
                    : v.eligible
                      ? <Pill tone="good">Eligible</Pill>
                      : <Pill tone="warn">Not eligible</Pill>}
                </div>
                <BlockerList
                  blockers={v.blockers}
                  scope={scope.available ? scope.blockers : undefined}
                />
                {v.evidence && (
                  <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[11.5px]"
                    style={{ color: '#6A7A6E' }}
                  >
                    {v.evidence.requiredCover !== null && (
                      <span>
                        Cover required {v.evidence.requiredCover.toLocaleString('en-GB')}
                        {v.evidence.actualCover !== null
                          ? ` · held ${v.evidence.actualCover.toLocaleString('en-GB')}`
                          : ' · held not established'}
                      </span>
                    )}
                    {v.evidence.credentialState && <span>Credentials {v.evidence.credentialState}</span>}
                    {v.evidence.scopeState && <span>Scope {v.evidence.scopeState}</span>}
                    {v.evidence.agreementState && <span>Agreement {v.evidence.agreementState}</span>}
                  </div>
                )}
                {v.role === 'contributor' && (
                  <p className="mt-2 text-[11.5px]" style={{ color: '#7A8A7E' }}>
                    The Coach role is non-clinical. It carries read and contribution rights only,
                    and can never take a case, verify an answer or sign anything.
                  </p>
                )}
              </div>
            ))}
            {!scope.available && (
              <p className="text-[12px]" style={{ color: '#7A2318' }}>
                The override scope could not be read, so no blocker above is marked as
                overridable or not. The list itself is unaffected.
              </p>
            )}
          </div>
        </SectionCard>
      )}

      {/* ── Question 2 ──────────────────────────────────────────────────── */}
      {prac && (
        <SectionCard
          title="Effective authority in a case"
          subtitle="Chosen case, asked of the same function the database enforces with."
          actions={
            <form method="get" className="flex items-center gap-2">
              <label htmlFor="case" className="text-[12px]" style={{ color: '#6A7A6E' }}>
                Case
              </label>
              <select
                id="case" name="case" defaultValue={selectedCaseId ?? ''}
                className="text-[12.5px] px-2 py-1.5 rounded border"
                style={{ borderColor: '#DED5C6', background: '#FFFDF9', minHeight: 34 }}
              >
                <option value="">Select a case…</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.isTest ? '[TEST] ' : ''}{c.clientName ?? 'Unnamed'} · {c.id.slice(0, 8)}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="text-[12.5px] px-3 py-1.5 rounded border"
                style={{ borderColor: '#DED5C6', background: '#FFFDF9', minHeight: 34 }}
              >
                Show
              </button>
            </form>
          }
        >
          {!selectedCase ? (
            <p className="text-[13.5px]" style={{ color: '#5A6A5E' }}>
              Choose a case. Effective authority is a fact about a person <em>and</em> a case
              together — there is no case-free answer to show here, so none is invented.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 mb-3 text-[12.5px]"
                style={{ color: '#5A6A5E' }}
              >
                <span>
                  Case <Link href={`/cases/${selectedCase.id}`} className="hover:underline"
                    style={{ color: '#2E4636' }}
                  >{selectedCase.id.slice(0, 8)}</Link>
                  {selectedCase.clientName ? ` · ${selectedCase.clientName}` : ''}
                </span>
                {selectedCase.isTest
                  ? <Pill tone="test">Designated test case</Pill>
                  : <Pill tone="warn">Live case — no override applies</Pill>}
              </div>

              <ul className="space-y-2">
                {effective.map((e) => (
                  <li key={e.role} className="flex flex-wrap items-center gap-2.5">
                    <span className="text-[13px] min-w-[190px]" style={{ color: '#2A3A2E' }}>
                      {ROLE_LABEL[e.role]}
                    </span>
                    <AuthorityBadge state={e.state} />
                    {e.overrideUsed && e.state === 'OVERRIDE_ACTIVE' && (
                      <span className="text-[11px]" style={{ color: '#8A6B22' }}>
                        missing evidence set aside by the master switch
                      </span>
                    )}
                  </li>
                ))}
              </ul>

              {!selectedCase.isTest && (
                <p className="mt-3 text-[12px]" style={{ color: '#6A7A6E' }}>
                  This is a live case. Testing mode never applies to it, whatever the master
                  switch says, so every verdict above is genuine professional eligibility.
                </p>
              )}
            </>
          )}
        </SectionCard>
      )}

      {/* ── Assignment ──────────────────────────────────────────────────── */}
      {prac && (
        <SectionCard
          title="Assign to a case"
          subtitle="The database decides. This form only carries the request and reports the answer."
        >
          {actionsWithheld ? (
            <WithheldNotice reason={
              'Assignment is withheld while the testing-mode switch cannot be read. '
              + 'Creating a role depends on whether override authority is active, and that '
              + 'is exactly what is currently unknown.'
            } />
          ) : (
            <AssignToCaseForm
              practitionerId={person.id}
              practitionerName={person.fullName ?? prac.displayName}
              cases={cases.map((c) => ({
                id: c.id,
                label: `${c.isTest ? '[TEST] ' : ''}${c.clientName ?? 'Unnamed'} · ${c.id.slice(0, 8)}`,
                isTest: c.isTest,
              }))}
              slots={TEAM_SLOTS.map((s) => ({
                slot: s.slot, label: s.label, role: s.role, clinical: s.clinical,
              }))}
              testingModeOn={testing.status === 'on'}
            />
          )}
        </SectionCard>
      )}

      {/* ── History ─────────────────────────────────────────────────────── */}
      <SectionCard title="Active case roles" subtitle="Roles currently held">
        <RoleHistoryTable rows={person.activeRoles} empty="No active case roles." />
      </SectionCard>

      <SectionCard
        title="Role history"
        subtitle="Ended roles. Kept permanently — clearing a test cast never erases this."
      >
        <RoleHistoryTable rows={person.historicRoles} empty="No ended roles recorded." />
      </SectionCard>
    </div>
  )
}
