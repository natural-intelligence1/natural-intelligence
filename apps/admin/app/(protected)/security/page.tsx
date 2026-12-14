import {
  createServerSupabaseClient, readAssuranceFacts, assuranceVerdict,
  genuineDataPermitted, isAdminMfaEnforced, FACTORS_REQUIRED_FOR_RECOVERY,
} from '@natural-intelligence/db'
import { EnrolFactor } from './EnrolFactor'

export const dynamic = 'force-dynamic'

// The enrolment and recovery journey, in one place, stating the actual position
// rather than an intention. Two verified factors on two devices IS the recovery
// procedure: losing one leaves the other, and nothing in this application can
// remove a factor — that happens in Supabase's own dashboard, which is outside
// the application and under the Founder's control.

export default async function SecurityPage() {
  const supabase = createServerSupabaseClient()
  const facts = await readAssuranceFacts(supabase.auth)
  const enforced = isAdminMfaEnforced()
  const verdict = assuranceVerdict(facts, enforced)
  const genuine = genuineDataPermitted(facts, enforced)

  const { data } = await supabase.auth.mfa.listFactors()
  const all = (data?.all ?? []) as { id: string; friendly_name?: string | null; status: string }[]
  const verified = all.filter((f) => f.status === 'verified')

  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <h1 className="text-2xl font-semibold text-ink-strong">Administrator authentication</h1>

      <section className="mt-6 space-y-2 text-sm">
        <Row label="Enforcement (ADMIN_MFA_ENFORCED)" value={enforced ? 'ON' : 'OFF'} />
        <Row
          label="Verified factors"
          value={`${verified.length} of ${FACTORS_REQUIRED_FOR_RECOVERY} needed for recovery`}
        />
        <Row label="This session" value={facts.currentLevel ?? 'unknown'} />
        <Row
          label="Genuine health records"
          value={genuine.permitted ? 'PERMITTED' : `REFUSED — ${genuine.refusal}`}
        />
      </section>

      <p className="mt-4 rounded-md border border-ink-faint bg-surface-sunken p-3 text-sm text-ink-muted">
        {verdict.message}
      </p>
      {!genuine.permitted && (
        <p className="mt-2 rounded-md border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">
          {genuine.message}
        </p>
      )}

      <h2 className="mt-8 text-lg font-semibold text-ink-strong">Enrolled factors</h2>
      {all.length === 0 ? (
        <p className="mt-2 text-sm text-ink-muted">None. Nothing is protecting this account beyond its password.</p>
      ) : (
        <ul className="mt-2 space-y-1 text-sm">
          {all.map((f) => (
            <li key={f.id} className="flex items-center justify-between rounded border border-ink-faint px-3 py-2">
              <span>{f.friendly_name ?? f.id}</span>
              <span className={f.status === 'verified' ? 'text-green-700' : 'text-amber-700'}>{f.status}</span>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-8 text-lg font-semibold text-ink-strong">Add a factor</h2>
      <p className="mt-1 text-sm text-ink-muted">
        Enrol <strong>two</strong>, on two different devices. One factor is authentication; two is
        authentication plus a way back in. With a single administrator the second is what makes
        enforcing the first safe.
      </p>
      <div className="mt-3">
        <EnrolFactor existingNames={all.map((f) => f.friendly_name ?? f.id)} />
      </div>

      <h2 className="mt-8 text-lg font-semibold text-ink-strong">If you lose a device</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink-muted">
        <li>Sign in and present the factor on your remaining device.</li>
        <li>Enrol a replacement here, on a new device.</li>
        <li>
          Remove the lost one in the Supabase dashboard, under Authentication → Users → your user →
          MFA. Nothing in this application removes a factor, deliberately: a &ldquo;remove my second
          factor&rdquo; button reachable from a session that only cleared one factor would be the
          bypass this gate exists to close.
        </li>
      </ol>
      <p className="mt-3 text-sm text-ink-muted">
        If <em>both</em> devices are lost, recovery is the Supabase dashboard, which authenticates
        separately from this application. That is the out-of-band route, and it is deliberately not
        reachable from here.
      </p>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-ink-faint pb-1">
      <span className="text-ink-muted">{label}</span>
      <span className="font-mono text-ink-strong">{value}</span>
    </div>
  )
}
