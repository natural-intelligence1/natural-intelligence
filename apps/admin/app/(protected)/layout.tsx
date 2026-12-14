import { redirect } from 'next/navigation'
import {
  createServerSupabaseClient, createAdminClient, getTestingMode,
  readAssuranceFacts, assuranceVerdict, genuineDataPermitted, isAdminMfaEnforced,
} from '@natural-intelligence/db'
import SidebarNav from '@/app/components/SidebarNav'
import { TestingModeBanner } from '@/app/components/TestingModeBanner'
import { AssuranceBanner } from '@/app/components/AssuranceBanner'

// This layout wraps all protected routes (dashboard, practitioners, etc.)
// It is NOT applied to /login — that route sits outside this group.
export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()

  // Middleware already redirects unauthenticated requests to /login,
  // but we double-check here as a server-side safety net.
  if (!user) redirect('/login')

  // TODO(hardening): Add rate limiting on this layout (or middleware) to prevent
  // brute-force enumeration of admin routes. Recommend: Upstash Ratelimit with
  // a sliding window of 60 requests per minute per IP.

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'admin') redirect('https://natural-intelligence.uk')

  // Read on every protected render, from the authoritative row. Not cached,
  // not stored client-side: the banner must never be able to disagree with the
  // switch that actually grants authority.
  const testingMode = await getTestingMode(adminClient)

  // Second factor. Asked on the AUTHENTICATED client, because the question is
  // about this session, not about the account in the abstract — the service
  // role has no assurance level to report.
  //
  // The gate will not arm below two verified factors: NI has one administrator,
  // and arming it on one device means a lost phone locks the only
  // administrator out of a system holding health records, with the service role
  // as the only way back in. See adminAssurance.ts.
  //
  // TWO QUESTIONS, NOT ONE. assuranceVerdict decides whether this
  // administrator may use the admin application; genuineDataPermitted decides
  // whether genuine health records may be touched, and it refuses in every
  // state but one. Letting the first answer stand for both would make the
  // recovery allowance a permanent fail-open on real records.
  const assuranceFacts = await readAssuranceFacts(supabase.auth)
  const enforced = isAdminMfaEnforced()
  const verdict = assuranceVerdict(assuranceFacts, enforced)
  const genuine = genuineDataPermitted(assuranceFacts, enforced)
  if (!verdict.allow) redirect('/step-up')

  return (
    <div className="flex min-h-screen bg-surface-base">
      <SidebarNav />
      <main className="flex-1 overflow-auto bg-surface-base">
        <AssuranceBanner verdict={verdict} genuine={genuine} />
        <TestingModeBanner state={testingMode} />
        {children}
      </main>
    </div>
  )
}
