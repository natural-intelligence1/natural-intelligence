/*
 * Incoming enquiries — the administrative side of migration 0083.
 *
 * Someone registers interest on the public site and it has to arrive somewhere
 * a person will actually look. This is that place.
 *
 * Two things about this table are not like the others.
 *
 * One purpose value, `subsidised_care`, discloses financial hardship by the
 * mere fact of having been chosen. There is no narrative field to elaborate in
 * — deliberately, so that nobody has to explain their circumstances in a form —
 * and nothing here may be passed to an analytics or advertising provider. It is
 * marked on the row so whoever picks it up knows to be careful, not so it can
 * be filtered and counted.
 *
 * And `marketing_opt_in` is shown explicitly rather than assumed. Registering
 * interest is not consent to be marketed at; NI may write to someone about the
 * thing they registered for either way, and may only market to them if the
 * column says so.
 */

import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createServerSupabaseClient, createAdminClient } from '@natural-intelligence/db'
import { Badge } from '@natural-intelligence/ui'

type BadgeVariant = 'default' | 'info' | 'success' | 'danger' | 'warning'

const statusBadge: Record<string, BadgeVariant> = {
  new:       'warning',
  contacted: 'info',
  converted: 'success',
  closed:    'default',
}

const PURPOSE_LABEL: Record<string, string> = {
  membership:               'Membership',
  ni_care:                  'NI Care',
  subsidised_care:          'Subsidised care',
  practitioner_recruitment: 'Practitioner',
  workshop:                 'Workshop',
}

const STATUSES = ['new', 'contacted', 'converted', 'closed'] as const

interface Enquiry {
  id: string
  purpose: string
  first_name: string
  email: string | null
  phone: string | null
  source: string | null
  marketing_opt_in: boolean
  follow_up_status: string
  is_test_data: boolean
  created_at: string
}

function fmt(d: string) {
  return new Date(d).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  })
}

export const metadata = { title: 'Enquiries' }

export default async function EnquiriesPage({
  searchParams,
}: {
  searchParams: { status?: string }
}) {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'admin') {
    redirect('/dashboard')
  }

  const status = STATUSES.includes(searchParams.status as typeof STATUSES[number])
    ? searchParams.status
    : undefined

  // The generated types predate 0083, so this table is reached loosely.
  const table = (adminClient as unknown as {
    from: (t: string) => {
      select: (c: string) => {
        eq: (c: string, v: string) => unknown
        order: (c: string, o: { ascending: boolean }) => unknown
      }
    }
  }).from('interest_registrations')

  let query = table.select('*') as {
    eq: (c: string, v: string) => unknown
    order: (c: string, o: { ascending: boolean }) => unknown
  }
  if (status) query = query.eq('follow_up_status', status) as typeof query

  const { data, error } = (await query.order('created_at', { ascending: false })) as {
    data: Enquiry[] | null
    error: { message: string } | null
  }

  const enquiries = data ?? []

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-text-primary">Enquiries</h1>
        <p className="mt-2 text-text-secondary">
          Interest registered through the public website. Contact details only —
          this table holds no health information by design.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link
          href="/enquiries"
          className={`rounded-lg border px-3 py-1.5 text-sm ${
            !status
              ? 'border-border-strong bg-surface-muted text-text-primary'
              : 'border-border-default text-text-secondary hover:bg-surface-muted'
          }`}
        >
          All
        </Link>
        {STATUSES.map((s) => (
          <Link
            key={s}
            href={`/enquiries?status=${s}`}
            className={`rounded-lg border px-3 py-1.5 text-sm capitalize ${
              status === s
                ? 'border-border-strong bg-surface-muted text-text-primary'
                : 'border-border-default text-text-secondary hover:bg-surface-muted'
            }`}
          >
            {s}
          </Link>
        ))}
      </div>

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Could not load enquiries: {error.message}
        </p>
      )}

      {!error && enquiries.length === 0 && (
        <div className="rounded-xl border border-border-default bg-surface-raised p-8 text-center">
          <p className="text-text-secondary">
            {status ? `No ${status} enquiries.` : 'No enquiries yet.'}
          </p>
        </div>
      )}

      {enquiries.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border-default">
          <table className="w-full text-sm">
            <thead className="bg-surface-muted text-left text-text-secondary">
              <tr>
                <th className="px-4 py-3 font-medium">Interested in</th>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">How to reply</th>
                <th className="px-4 py-3 font-medium">Marketing</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Received</th>
              </tr>
            </thead>
            <tbody>
              {enquiries.map((e) => {
                const sensitive = e.purpose === 'subsidised_care'
                return (
                  <tr
                    key={e.id}
                    className={`border-t border-border-default ${
                      sensitive ? 'bg-surface-raised' : ''
                    }`}
                  >
                    <td className="px-4 py-3">
                      <span className="text-text-primary">
                        {PURPOSE_LABEL[e.purpose] ?? e.purpose}
                      </span>
                      {sensitive && (
                        <span className="mt-1 block text-xs text-text-muted">
                          Handle privately — this choice discloses hardship
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-text-primary">
                      {e.first_name}
                      {/* Synthetic rows must never be mistaken for a person
                          waiting for a reply. */}
                      {e.is_test_data && (
                        <span className="ml-2 align-middle">
                          <Badge variant="default">Test</Badge>
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-text-secondary">
                      {e.email && <span className="block">{e.email}</span>}
                      {e.phone && <span className="block">{e.phone}</span>}
                    </td>
                    <td className="px-4 py-3">
                      {e.marketing_opt_in ? (
                        <Badge variant="info">Opted in</Badge>
                      ) : (
                        <span className="text-text-muted">No</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusBadge[e.follow_up_status] ?? 'default'}>
                        {e.follow_up_status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-text-secondary">{fmt(e.created_at)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
