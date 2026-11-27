import Link from 'next/link'
import { redirect } from 'next/navigation'
import {
  createServerSupabaseClient, createAdminClient,
  listPeople, filterPeople, searchPeople, getActualEligibility, getTestingMode,
  type PeopleFilter, type PersonRow,
} from '@natural-intelligence/db'

// ─── People — the Admin Cockpit's identity overview ──────────────────────────
// Who exists on the platform, what they are, and whether they can actually do
// anything. It reads; it never decides. Every eligibility verdict comes from
// the database spine.
//
// TRUTHFUL ABSENCE IS THE DESIGN RULE HERE.
//
// A NULL professional category means NOT YET ESTABLISHED and is shown as
// "Not set" — never blank, never guessed, never filled in from the account
// role. Right now every practitioner on the platform has one, and a screen
// that quietly hid that would hide the single most important fact about the
// current state of the data.

export const dynamic = 'force-dynamic'

const FILTERS: readonly { key: PeopleFilter; label: string }[] = [
  { key: 'all',            label: 'Everyone' },
  { key: 'clients',        label: 'Clients' },
  { key: 'practitioners',  label: 'Practitioners' },
  { key: 'students',       label: 'Students' },
  { key: 'coaches',        label: 'Coaches' },
  { key: 'administrators', label: 'Administrators' },
  { key: 'test',           label: 'Test identities' },
  { key: 'eligible',       label: 'Eligible' },
  { key: 'not_eligible',   label: 'Not eligible' },
]

function Pill({ children, tone = 'neutral' }: {
  children: React.ReactNode
  tone?: 'neutral' | 'good' | 'warn' | 'test'
}) {
  const tones = {
    neutral: { bg: 'var(--surface-muted, #F1ECE2)', fg: '#4A544C', bd: '#DED5C6' },
    good:    { bg: '#E8F1E6', fg: '#2E4636', bd: '#BFD6BB' },
    warn:    { bg: '#FBEEE0', fg: '#7A4E12', bd: '#E6C79A' },
    test:    { bg: '#FDF6E6', fg: '#6B4E12', bd: '#D9A93E' },
  }[tone]
  return (
    <span
      className="inline-block text-[11px] leading-none px-2 py-1 rounded-full whitespace-nowrap"
      style={{ background: tones.bg, color: tones.fg, border: `1px solid ${tones.bd}` }}
    >
      {children}
    </span>
  )
}

export default async function PeoplePage({
  searchParams,
}: {
  searchParams?: { filter?: string; q?: string }
}) {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const admin = createAdminClient()
  const { data: profile } = await admin
    .from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') redirect('https://natural-intelligence.uk')

  const [people, testing] = await Promise.all([listPeople(admin), getTestingMode(admin)])

  // Actual eligibility, asked of the database once per practitioner. The
  // role-free question ("eligible for anything at all?") is what the overview
  // needs; the per-role detail lives on the person page.
  const practitioners = people.filter((p) => p.isPractitioner)
  const verdicts = await Promise.all(
    practitioners.map(async (p) => [p.id, await getActualEligibility(admin, p.id, 'lead')] as const),
  )
  const eligibleIds = new Set(
    (await Promise.all(practitioners.map(async (p) => {
      for (const role of ['lead', 'care_team', 'student', 'contributor'] as const) {
        const v = await getActualEligibility(admin, p.id, role)
        if (v.eligible) return p.id
      }
      return null
    }))).filter((x): x is string => x !== null),
  )
  const leadVerdict = new Map(verdicts)

  const filter = (FILTERS.find((f) => f.key === searchParams?.filter)?.key ?? 'all') as PeopleFilter
  const q = searchParams?.q ?? ''
  const shown = filterPeople(searchPeople(people, q), filter, eligibleIds)

  const counts = {
    total: people.length,
    test: people.filter((p) => p.isTestData).length,
    practitioners: practitioners.length,
    eligible: eligibleIds.size,
    categoryNotSet: practitioners.filter((p) => p.practitionerCategory === null).length,
  }

  return (
    <div className="p-6 lg:p-8 max-w-[1400px] mx-auto">
      <header className="mb-6">
        <p className="text-[11px] font-medium tracking-[0.14em] uppercase text-text-muted mb-1">
          Admin Cockpit
        </p>
        <h1 className="text-2xl font-semibold text-text-primary mb-2">People</h1>
        <p className="text-[14px] leading-relaxed text-text-secondary max-w-3xl">
          Every identity on the platform, with what the eligibility spine actually says about
          them. Nothing here is inferred: a professional category that has not been established
          is shown as not set.
        </p>
      </header>

      {/* The numbers that matter before any filtering. */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
        {[
          ['Identities', String(counts.total)],
          ['Test-designated', String(counts.test)],
          ['Practitioners', String(counts.practitioners)],
          ['Eligible for any role', String(counts.eligible)],
          ['Category not set', String(counts.categoryNotSet)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-border-default bg-surface-raised px-4 py-3">
            <p className="text-[11px] uppercase tracking-wide text-text-muted mb-1">{label}</p>
            <p className="text-[22px] font-semibold text-text-primary leading-none">{value}</p>
          </div>
        ))}
      </div>

      {/* Search + filters. GET form so a filtered view is a shareable URL and
          the page stays a server component. */}
      <form method="get" className="mb-4 flex flex-wrap gap-2 items-center">
        <input
          type="search" name="q" defaultValue={q}
          placeholder="Search name, account role or category"
          className="px-3 py-2 rounded-lg border border-border-default bg-surface-raised text-[14px] text-text-primary min-w-[260px]"
          style={{ minHeight: 40 }}
        />
        {filter !== 'all' && <input type="hidden" name="filter" value={filter} />}
        <button
          type="submit"
          className="px-4 py-2 rounded-lg text-[14px] font-medium border border-border-default bg-surface-raised text-text-primary"
          style={{ minHeight: 40 }}
        >
          Search
        </button>
      </form>

      <nav className="flex flex-wrap gap-2 mb-5" aria-label="Filter people">
        {FILTERS.map((f) => {
          const active = f.key === filter
          const params = new URLSearchParams()
          if (f.key !== 'all') params.set('filter', f.key)
          if (q) params.set('q', q)
          return (
            <Link
              key={f.key}
              href={`/people${params.toString() ? `?${params}` : ''}`}
              aria-current={active ? 'page' : undefined}
              className="text-[13px] px-3 py-1.5 rounded-full border transition-colors"
              style={
                active
                  ? { background: '#2E4636', color: '#F4ECDD', borderColor: '#2E4636' }
                  : { background: 'transparent', color: '#4A544C', borderColor: '#DED5C6' }
              }
            >
              {f.label}
            </Link>
          )
        })}
      </nav>

      {shown.length === 0 ? (
        <div className="rounded-xl border border-border-default bg-surface-raised p-10 text-center">
          <p className="text-[15px] text-text-primary mb-1">No one matches this view.</p>
          <p className="text-[13px] text-text-secondary">
            Try a different filter, or clear the search.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-border-default bg-surface-raised overflow-x-auto">
          <table className="w-full text-[13.5px]" style={{ minWidth: 900, borderCollapse: 'collapse' }}>
            <caption className="sr-only">
              Platform identities with account role, test designation, practitioner status,
              professional category, actual eligibility and active case roles.
            </caption>
            <thead>
              <tr className="text-left">
                {['Name', 'Account', 'Test', 'Practitioner', 'Category', 'Eligibility', 'Active case roles', ''].map((h) => (
                  <th
                    key={h} scope="col"
                    className="px-4 py-3 font-medium text-[12px] uppercase tracking-wide text-text-muted"
                    style={{ borderBottom: '1px solid var(--border-default, #E0D4BE)' }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((p: PersonRow) => {
                const v = leadVerdict.get(p.id)
                const anyEligible = eligibleIds.has(p.id)
                return (
                  <tr key={p.id}>
                    <td className="px-4 py-3 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                      <Link href={`/people/${p.id}`} className="font-medium text-text-primary hover:underline">
                        {p.fullName ?? <span className="text-text-muted italic">No name recorded</span>}
                      </Link>
                    </td>
                    <td className="px-4 py-3 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                      <Pill>{p.accountRole}</Pill>
                    </td>
                    <td className="px-4 py-3 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                      {p.isTestData ? <Pill tone="test">Test</Pill> : <span className="text-text-muted">—</span>}
                    </td>
                    <td className="px-4 py-3 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                      {p.isPractitioner
                        ? <Pill tone={p.practitionerActive ? 'good' : 'warn'}>{p.practitionerStatus ?? 'unknown'}</Pill>
                        : <span className="text-text-muted">—</span>}
                    </td>
                    <td className="px-4 py-3 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                      {!p.isPractitioner
                        ? <span className="text-text-muted">—</span>
                        : p.practitionerCategory === null
                          ? <span className="text-[13px]" style={{ color: '#8A6B22' }}>Not set</span>
                          : <span className="text-text-secondary">{p.practitionerCategory}</span>}
                    </td>
                    <td className="px-4 py-3 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                      {!p.isPractitioner ? (
                        <span className="text-text-muted">—</span>
                      ) : anyEligible ? (
                        <Pill tone="good">Eligible</Pill>
                      ) : (
                        <span>
                          <Pill tone="warn">Not eligible</Pill>
                          {v && v.blockers.length > 0 && (
                            <span className="block mt-1 text-[11.5px] text-text-muted">
                              {v.blockers.join(', ')}
                            </span>
                          )}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                      {p.activeRoles.length === 0
                        ? <span className="text-text-muted">None</span>
                        : (
                          <span className="flex flex-wrap gap-1">
                            {p.activeRoles.map((r) => (
                              <Link key={`${r.caseId}-${r.role}`} href={`/cases/${r.caseId}`}>
                                <Pill tone="neutral">{r.role}</Pill>
                              </Link>
                            ))}
                          </span>
                        )}
                    </td>
                    <td className="px-4 py-3 align-top text-right" style={{ borderBottom: '1px solid #EFE8DA' }}>
                      <Link href={`/people/${p.id}`} className="text-[13px] text-text-brand hover:underline whitespace-nowrap">
                        View →
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-5 text-[12.5px] text-text-muted max-w-3xl leading-relaxed">
        Eligibility is the verdict of the professional spine, not an opinion of this screen.
        Testing mode is currently{' '}
        <strong
          style={{
            color: testing.status === 'on' ? '#6B4E12'
              : testing.status === 'unknown' ? '#7A2318' : undefined,
          }}
        >
          {testing.status === 'on' ? 'ON' : testing.status === 'off' ? 'OFF' : 'UNKNOWN'}
        </strong>
        {testing.status === 'on'
          ? ' — designated test identities may hold roles on designated test cases despite missing evidence.'
          : testing.status === 'off'
            ? ' — no override authority exists, so these verdicts are the whole story.'
            : ' — the switch could not be read, so it is not known whether any verdict below'
              + ' has been reached with an override. Treat them as provisional until the'
              + ' banner above clears.'}
      </p>
    </div>
  )
}
