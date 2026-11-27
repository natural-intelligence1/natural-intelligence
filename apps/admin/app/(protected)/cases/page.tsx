import Link from 'next/link'
import { redirect } from 'next/navigation'
import {
  createServerSupabaseClient, createAdminClient, listCases, getTestingMode,
} from '@natural-intelligence/db'
import { Pill, SectionCard } from '@/app/components/cockpit/Primitives'

// ─── Cases — the selector ────────────────────────────────────────────────────
// Deliberately minimal. WP3 needs a way to reach a case team panel, not a case
// management surface; the clinical case workspace belongs to the client case
// workspace, not to the Cockpit.
//
// Test cases sort first, because during pre-launch testing they are the only
// ones a role may be added to.

export const dynamic = 'force-dynamic'

export default async function CasesPage() {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const admin = createAdminClient()
  const { data: viewer } = await admin
    .from('profiles').select('role').eq('id', user.id).single()
  if (viewer?.role !== 'admin') redirect('https://natural-intelligence.uk')

  const [cases, testing] = await Promise.all([listCases(admin), getTestingMode(admin)])
  const testCount = cases.filter((c) => c.isTest).length

  return (
    <div className="p-6 lg:p-8 max-w-[1100px] mx-auto">
      <header className="mb-6">
        <p className="text-[11px] font-medium tracking-[0.14em] uppercase mb-1"
          style={{ color: '#7A8A7E' }}
        >
          Admin Cockpit
        </p>
        <h1 className="text-2xl font-semibold mb-2" style={{ color: '#1F2F23' }}>Cases</h1>
        <p className="text-[14px] leading-relaxed max-w-3xl" style={{ color: '#4A5A4E' }}>
          A way in to each case team. {cases.length} case{cases.length === 1 ? '' : 's'},
          of which {testCount} {testCount === 1 ? 'is' : 'are'} designated test data.
          {testing.status === 'on'
            ? ' Testing mode is on, so a designated test case may carry roles that live evidence would not yet support.'
            : testing.status === 'unknown'
              ? ' Testing-mode status is unknown — see the banner above.'
              : ' Testing mode is off, so every role below rests on genuine professional eligibility.'}
        </p>
      </header>

      <SectionCard title="All cases" subtitle="Test cases first">
        {cases.length === 0 ? (
          <p className="text-[13.5px]" style={{ color: '#5A6A5E' }}>No cases exist yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]" style={{ borderCollapse: 'collapse', minWidth: 680 }}>
              <thead>
                <tr className="text-left">
                  {['Case', 'Client', 'Status', 'Designation', 'Active roles', ''].map((h) => (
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
                {cases.map((c) => (
                  <tr key={c.id}>
                    <td className="px-3 py-2.5 align-top font-mono text-[12px]"
                      style={{ borderBottom: '1px solid #EFE8DA' }}
                    >
                      <Link href={`/cases/${c.id}`} className="hover:underline" style={{ color: '#2E4636' }}>
                        {c.id.slice(0, 8)}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                      {c.clientName ?? <span style={{ color: '#8A6B22' }}>No name recorded</span>}
                    </td>
                    <td className="px-3 py-2.5 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                      <Pill>{c.status}</Pill>
                    </td>
                    <td className="px-3 py-2.5 align-top" style={{ borderBottom: '1px solid #EFE8DA' }}>
                      {c.isTest ? <Pill tone="test">Test</Pill> : <Pill tone="neutral">Live</Pill>}
                    </td>
                    <td className="px-3 py-2.5 align-top" style={{ borderBottom: '1px solid #EFE8DA', color: '#5A6A5E' }}>
                      {c.activeRoleCount}
                    </td>
                    <td className="px-3 py-2.5 align-top text-right" style={{ borderBottom: '1px solid #EFE8DA' }}>
                      <Link href={`/cases/${c.id}`} className="text-[12.5px] hover:underline"
                        style={{ color: '#2E4636' }}
                      >
                        Team →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  )
}
