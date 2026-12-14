'use server'

// Sprint 3 — admin-only, server-side review-pack generation. This is the ONLY
// pathway that creates review packs: it runs with the service-role client
// after an explicit admin role check, writes the de-identified pack to the
// practitioner-readable table and the source/audit linkage to the admin-only
// review_pack_audit table. Practitioners have no generation route and no
// access to audit or source fields. Degraded (throws a clear error) until
// migration 0051 is applied.

import { revalidatePath } from 'next/cache'
import { createServerSupabaseClient, createAdminClient, strictAuditorFor } from '@natural-intelligence/db'
import { generateAndStoreReviewPack, generateProfessionalPack } from '@natural-intelligence/db/practitioners'
import type { AudienceScope } from '@natural-intelligence/db/practitioners'

async function requireAdmin() {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthenticated')
  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') throw new Error('Admin only')
  // generate_review_pack_entry attributes the pack row itself — but that RPC
  // arrives with 0077, which is UNAPPLIED. Until then nothing records who
  // generated a pack, so the audit_logs row is the only trail there is.
  return { adminId: user.id, audit: strictAuditorFor(supabase, adminClient) }
}

export interface GeneratePackState {
  ok: boolean
  message: string
}

export async function generatePackForCase(
  _prev: GeneratePackState | null,
  formData: FormData,
): Promise<GeneratePackState> {
  let adminId: string
  let audit: ReturnType<typeof strictAuditorFor>
  try {
    ;({ adminId, audit } = await requireAdmin())
  } catch {
    return { ok: false, message: 'Admin access required.' }
  }

  const caseId = String(formData.get('case_id') ?? '').trim()
  if (!caseId) return { ok: false, message: 'Missing case id.' }

  // The Professional Intelligence Pack (14 December). The Sprint 3 builder
  // de-identifies the LEGACY intake summary shape, whose field names do not
  // match a canonical case, so against a real record almost everything falls
  // through its default-deny rule and is dropped. generateProfessionalPack
  // assembles from the canonical record instead and names what it withheld.
  //
  // adminId is no longer passed as the actor. Attribution comes from
  // auth.uid() inside generate_review_pack_entry, called with the SIGNED-IN
  // administrator's own client — a service-role caller naming an actor is not
  // the same as being one. Same rule as 0075 and 0076.
  const scope: AudienceScope = formData.get('audience_scope') === 'non_clinical'
    ? 'non_clinical' : 'clinical'

  try {
    const authed = createServerSupabaseClient()
    const outcome = await generateProfessionalPack(createAdminClient(), caseId, scope, authed)
    revalidatePath('/review-packs')
    if (!outcome.ok) {
      // Each refusal reason is reported as itself. "Generation failed" would
      // make a consent refusal and a missing migration look identical, and
      // only one of those is something an administrator can act on.
      return { ok: false, message: `${outcome.blocked}: ${outcome.reason}` }
    }
    const r = outcome.result

    // Counts only. A pack's CONTENTS are clinical; the audit row records that
    // a pack was made, for whom and of what size — never what was in it.
    await audit({
      action: 'review_pack.generated', resourceType: 'case', resourceId: caseId,
      metadata: {
        pseudonym: r.pseudonym, packVersion: r.packVersion, audienceScope: r.audienceScope,
        sourceItemCount: r.sourceItemCount, withheldCount: r.withheldCount,
        builder: 'professional-pack',
      },
    })

    return {
      ok: true,
      message: `Generated ${r.pseudonym} v${r.packVersion} (${r.audienceScope}) — `
        + `${r.sourceItemCount} source item(s), ${r.withheldCount} withheld, `
        + `${r.missingCount} absent, ${r.conflictCount} conflicting.`,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Generation failed.'
    return { ok: false, message }
  }
}

/**
 * The Sprint 3 generator, kept reachable and unchanged.
 *
 * It is the only thing that writes review_pack_audit's source_intake_id, and
 * its 0051-shaped output is what the existing ReviewPackWorkView renders. It
 * is NOT the default any more: against a canonical case it produces a pack
 * with almost nothing in it, which is the defect the 14 December brief names.
 */
export async function generateLegacyPackForCase(
  _prev: GeneratePackState | null,
  formData: FormData,
): Promise<GeneratePackState> {
  let adminId: string
  let audit: ReturnType<typeof strictAuditorFor>
  try {
    ;({ adminId, audit } = await requireAdmin())
  } catch {
    return { ok: false, message: 'Admin access required.' }
  }
  const caseId = String(formData.get('case_id') ?? '').trim()
  if (!caseId) return { ok: false, message: 'Missing case id.' }
  try {
    const result = await generateAndStoreReviewPack(createAdminClient(), caseId, adminId)

    await audit({
      action: 'review_pack.generated', resourceType: 'case', resourceId: caseId,
      metadata: {
        pseudonym: result.pseudonym, packVersion: result.packVersion,
        suppressedCount: result.suppressedCount, builder: 'sprint3-legacy',
      },
    })

    revalidatePath('/review-packs')
    return {
      ok: true,
      message: `Generated legacy pack ${result.pseudonym} v${result.packVersion} (${result.suppressedCount} fields suppressed).`,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Generation failed.'
    return { ok: false, message }
  }
}
