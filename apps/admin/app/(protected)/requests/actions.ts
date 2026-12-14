'use server'

// Sprint 3 — admin actions for the client rights request queue.
import { revalidatePath } from 'next/cache'
import { createServerSupabaseClient, createAdminClient, strictAuditorFor } from '@natural-intelligence/db'
import {
  updateRightsRequestStatus,
  type RightsRequestStatus,
} from '@natural-intelligence/db'

async function requireAdmin() {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthenticated')
  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') throw new Error('Admin only')
  // handledBy already went on the request row; the audit row is the trail of
  // WHO MOVED IT AND WHEN, which the request row alone does not keep.
  return { adminId: user.id, adminClient, audit: strictAuditorFor(supabase, adminClient) }
}

export async function moveRequest(formData: FormData): Promise<void> {
  const { adminId, adminClient, audit } = await requireAdmin()
  const requestId = String(formData.get('request_id') ?? '')
  const from = String(formData.get('from') ?? '') as RightsRequestStatus
  const to = String(formData.get('to') ?? '') as RightsRequestStatus
  const note = String(formData.get('note') ?? '').slice(0, 1000)
  if (!requestId) throw new Error('Missing request id')

  await updateRightsRequestStatus(adminClient, {
    requestId, from, to, handledBy: adminId, resolutionNote: note || undefined,
  })

  // The note is NOT recorded here. It is already on the request row, and a
  // client's own words about their data rights are not audit metadata.
  await audit({
    action: 'rights_request.status_changed', resourceType: 'rights_request',
    resourceId: requestId, metadata: { from, to, hasNote: Boolean(note) },
  })

  revalidatePath('/requests')
}
