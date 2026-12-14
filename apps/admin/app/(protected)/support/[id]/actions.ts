'use server'

import { revalidatePath } from 'next/cache'
import { requireAdminContext } from '@/app/lib/adminAuthority'

export async function saveAdminNotes(requestId: string, notes: string) {
  const { userId, adminClient, audit } = await requireAdminContext()

  await adminClient
    .from('support_requests')
    .update({ admin_notes: notes })
    .eq('id', requestId)

  // The note text is NOT recorded. It is already on the request row, and a
  // support note can quote a person's own words about their health.
  await audit({
    action: 'support_request.notes_saved', resourceType: 'support_request',
    resourceId: requestId, metadata: { length: notes.length },
  })
  revalidatePath(`/support/${requestId}`)
}

export async function updateSupportStatus(requestId: string, status: string) {
  const { userId, adminClient, audit } = await requireAdminContext()

  await adminClient
    .from('support_requests')
    .update({ status, assigned_to: userId })
    .eq('id', requestId)

  await audit({
    action: 'support_request.status_changed', resourceType: 'support_request',
    resourceId: requestId, metadata: { status, assignedToSelf: true },
  })
  revalidatePath('/support')
  revalidatePath(`/support/${requestId}`)
}
