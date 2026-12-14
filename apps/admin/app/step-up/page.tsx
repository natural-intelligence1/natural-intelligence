import { redirect } from 'next/navigation'
import {
  createServerSupabaseClient, readAssuranceFacts, assuranceVerdict, isAdminMfaEnforced,
} from '@natural-intelligence/db'

// Sits OUTSIDE (protected) deliberately. Inside the group, the layout would
// refuse this page too and redirect to itself forever.
//
// It verifies nothing. Factor verification happens in the provider's own flow;
// this page explains the position and sends a satisfied session back. An
// endpoint here that could raise a session's assurance level would be the
// bypass the gate exists to close.

export const dynamic = 'force-dynamic'

export default async function StepUpPage() {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const verdict = assuranceVerdict(await readAssuranceFacts(supabase.auth), isAdminMfaEnforced())
  if (verdict.allow) redirect('/')

  return (
    <main className="mx-auto max-w-xl px-6 py-16">
      <h1 className="text-2xl font-semibold text-ink-strong">Second factor required</h1>
      <p className="mt-4 text-ink-muted">{verdict.message}</p>
      <p className="mt-4 text-sm text-ink-muted">
        This account has {verdict.verifiedFactors} verified factor(s). Verification happens in the
        authentication provider&rsquo;s own flow — this page cannot raise the assurance level of a
        session, by design.
      </p>
      <p className="mt-6 text-sm text-ink-muted">
        Signed in as {user.email}. If you cannot present a second factor, a factor can be removed
        from the provider&rsquo;s dashboard, which is outside this application.
      </p>
    </main>
  )
}
