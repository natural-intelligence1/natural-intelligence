'use server'

// ─── Admin Cockpit write actions ─────────────────────────────────────────────
//
// THE DATABASE DECIDES. THESE ACTIONS ONLY CARRY THE REQUEST.
//
// Nothing here checks professional eligibility. Every write goes straight at
// the table and lets 0071/0072 refuse it, and the refusal is translated for a
// human. That is deliberate: a pre-flight check in TypeScript would be a
// second implementation of the rule, and the moment the two disagreed the
// screen would be the one people believed.
//
// Each action independently re-proves that the caller is an authenticated
// administrator. They are POST endpoints, not merely buttons on a page, and
// "the layout checked already" is not a defence an endpoint can rely on.

import { revalidatePath } from 'next/cache'
import {
  createServerSupabaseClient, createAdminClient,
  getTestingMode, authorityActionsBlocked, explainAssignmentError,
  TEST_CAST, mayReceiveTestCast, DENIED_CASE_REFUSAL,
} from '@natural-intelligence/db'
import { isDevOnlyEnvironment } from '@natural-intelligence/db/environment'
import { castAliasesConfirmed } from '@/lib/runtimeEnv'

/**
 * The database operations return a named refusal rather than raising, so the
 * interface can say what happened instead of showing a stack trace. Each one
 * is translated for a human; an unrecognised code is passed through rather
 * than swallowed.
 */
function explainSwitchRefusal(code: string): string {
  switch (code) {
    case 'no_authenticated_actor':
      return 'Refused: this operation derives the acting administrator from the signed-in '
        + 'session, and there is none. A service-role caller cannot change the switch.'
    case 'not_an_administrator':
      return 'Refused: only an administrator may change the switch.'
    case 'activation_hold':
      return 'Refused: the activation hold is still in place. The hold lives in the '
        + 'database, not in this interface, and can only be lifted by an authorised '
        + 'migration — turning the switch OFF is never held.'
    case 'testing_mode_off':
      return 'Refused: testing mode is off, so there is no authority for a cast to hold.'
    case 'case_not_found':
      return 'Refused: that case does not exist.'
    case 'case_not_designated_test':
      return 'Refused: that case is not designated test data. A cast is never loaded onto '
        + 'a live case.'
    case 'case_not_positively_identified_synthetic':
      return 'Refused: that case is designated for testing, but nobody has declared that '
        + 'its contents are fictional — and a designation is not that declaration. '
        + 'Register the case as synthetic first. Cases created before 21 December 2026 '
        + 'can never be registered, because a claim about data that already exists '
        + 'cannot be verified after the fact.'
    default:
      return `Refused: ${code}`
  }
}

/** A missing operation means the migration that creates it is not applied. */
function explainSwitchError(message: string): string {
  if (/could not find the function|does not exist/i.test(message)) {
    return 'The database operation this control depends on is not present. Migration 0075 '
      + 'creates it and has not been applied.'
  }
  return explainAssignmentError(message)
}

export interface ActionResult {
  readonly ok: boolean
  readonly message: string
  /** True when the database refused on authority grounds — the expected,
   *  correct outcome of asking for something not permitted. */
  readonly refused?: boolean
}

/**
 * Prove the caller is an authenticated admin, and hand back BOTH clients.
 *
 * WHY TWO CLIENTS, AND WHY IT MATTERS MORE THAN IT LOOKS
 *
 * `acting` carries the administrator's own JWT, so auth.uid() inside the
 * database is their id. `service` bypasses RLS and has NO uid at all.
 *
 * Writing as the service role was not merely an attribution nicety - it broke
 * the Cockpit's core function. enforce_case_team_role_rules() grants a
 * Founder-authorised test assignment only when
 *
 *     v_actor IS NOT NULL AND <v_actor is an admin>
 *
 * With the service role v_actor is NULL, so that branch could never be true
 * and every test assignment was refused - the exact thing testing mode exists
 * to permit. The same NULL also made audit_case_team_role_change() record an
 * ended role with actor_id = NULL, and made both test-designation guards skip
 * their administrator check entirely (they enforce it only when auth.uid() is
 * non-null).
 *
 * So: every mutation RLS allows an admin to make is made AS the admin. The
 * service role is used only where no admin policy exists, and each such use
 * says why.
 */
async function requireAdmin(): Promise<
  | { ok: true; userId: string; name: string | null;
      acting: ReturnType<typeof createServerSupabaseClient>;
      service: ReturnType<typeof createAdminClient> }
  | { ok: false; message: string }
> {
  const acting = createServerSupabaseClient()
  const { data: { user }, error } = await acting.auth.getUser()
  if (error || !user) return { ok: false, message: 'Not signed in.' }

  const service = createAdminClient()
  const { data: profile } = await service
    .from('profiles').select('role, full_name').eq('id', user.id).maybeSingle()
  if (profile?.role !== 'admin') {
    return { ok: false, message: 'This action is available to administrators only.' }
  }
  return { ok: true, userId: user.id, name: profile.full_name ?? null, acting, service }
}

// ─── Assignment ──────────────────────────────────────────────────────────────

export async function assignCaseRole(formData: FormData): Promise<ActionResult> {
  const who = await requireAdmin()
  if (!who.ok) return { ok: false, message: who.message }

  const caseId = String(formData.get('caseId') ?? '')
  const practitionerId = String(formData.get('practitionerId') ?? '')
  const teamRole = String(formData.get('teamRole') ?? '')
  const supervisorRaw = String(formData.get('supervisorId') ?? '')
  const supervisorId = supervisorRaw.trim() === '' ? null : supervisorRaw

  if (!caseId || !practitionerId || !teamRole) {
    return { ok: false, message: 'A case, a person and a role are all required.' }
  }

    // The switch is only READ here, so the service role is fine for it.
  const testingClient = who.service

  // Withheld while the switch state is unknown: whether this assignment is
  // permitted depends on override authority, which is what cannot be read.
  const testing = await getTestingMode(testingClient)
  if (authorityActionsBlocked(testing)) {
    return {
      ok: false,
      message: 'Withheld: the testing-mode switch could not be read, so it is not known '
        + 'whether this assignment would rely on override authority.',
    }
  }

  // assigned_by is NOT NULL, and it is what the audit trigger attributes an
  // INSERT to. The acting administrator is named here, never a system id.
  const { error } = await who.acting.from('case_team_roles').insert({
    case_id: caseId,
    practitioner_id: practitionerId,
    team_role: teamRole,
    supervisor_id: supervisorId,
    assigned_by: who.userId,
  })

  if (error) {
    return { ok: false, refused: true, message: explainAssignmentError(error.message) }
  }

  revalidatePath(`/cases/${caseId}`)
  revalidatePath(`/people/${practitionerId}`)
  revalidatePath('/people')
  return { ok: true, message: 'Assigned. The database accepted this role.' }
}

export async function endCaseRole(formData: FormData): Promise<ActionResult> {
  const who = await requireAdmin()
  if (!who.ok) return { ok: false, message: who.message }

  const roleId = String(formData.get('roleId') ?? '')
  const caseId = String(formData.get('caseId') ?? '')
  const reason = String(formData.get('endReason') ?? '').trim()

  if (!roleId) return { ok: false, message: 'Which role to end was not supplied.' }
  if (!reason) {
    // A reason is required by the Cockpit even where the column allows NULL:
    // an unexplained end is the kind of history that is useless a year later.
    return { ok: false, message: 'Give a reason. An ended role with no reason explains nothing later.' }
  }

    // The row is ENDED, never deleted. History is the record of who was
  // responsible when, and it outlives the assignment.
  const { data: ended, error } = await who.acting
    .from('case_team_roles')
    .update({ ended_at: new Date().toISOString(), end_reason: reason })
    .eq('id', roleId)
    .is('ended_at', null)
    .select('id, case_id, practitioner_id, team_role')
    .maybeSingle()

  if (error) return { ok: false, refused: true, message: explainAssignmentError(error.message) }
  if (!ended) return { ok: false, message: 'That role was already ended, or no longer exists.' }

  // NO SUPPLEMENTARY AUDIT ROW.
  //
  // An earlier version wrote a second `cockpit.case_role.ended_by` row because
  // the database's end-audit attributes to auth.uid(), which was NULL for a
  // service-role update. That was a patch over the wrong layer: it produced
  // two rows for one event, the authoritative one of which was unattributed,
  // and it could be skipped by any caller that forgot it.
  //
  // The update above is now made by the administrator themselves, so
  // audit_case_team_role_change() sees a real auth.uid() and writes ONE
  // correctly attributed `case_team_role.ended` row, inside the same
  // transaction as the update. Attribution is atomic because it is the
  // database's, not the application's.

  revalidatePath(`/cases/${caseId || ended.case_id}`)
  revalidatePath(`/people/${ended.practitioner_id}`)
  return { ok: true, message: 'Role ended. The assignment history is kept.' }
}

// ─── The master switch ───────────────────────────────────────────────────────

/**
 * Turn testing mode on or off.
 *
 * ASYMMETRIC ON PURPOSE.
 *
 *   Turning ON  is unavailable in Production. Refused here, before any write.
 *   Turning OFF is available everywhere, always.
 *
 * The asymmetry is the whole safety property: the dangerous direction is
 * blocked where it matters, and the safe direction can never be blocked by a
 * bug in this file, a stale page, or an environment variable nobody can read.
 */
export async function setTestingMode(formData: FormData): Promise<ActionResult> {
  const who = await requireAdmin()
  if (!who.ok) return { ok: false, message: who.message }

  const desired = String(formData.get('enabled') ?? '') === 'true'

  // Belt-and-braces only. The real hold is testing_mode.activation_allowed,
  // which set_testing_mode() checks and which no application path can lift.
  if (desired && !isDevOnlyEnvironment()) {
    return {
      ok: false,
      message: 'Enabling testing mode is not available in Production. The database also '
        + 'holds it independently, so this refusal is the lesser of the two. '
        + 'Turning it OFF remains available.',
    }
  }

  // THE ONLY PATH. set_testing_mode() derives the actor from auth.uid(), so
  // it is called as the ADMINISTRATOR, never the service role — the service
  // role has no uid, and the trigger now refuses it outright. There is no
  // parameter for the actor, which is what makes attribution unforgeable.
  const { data, error } = await who.acting.rpc('set_testing_mode' as never, {
    p_enabled: desired,
  } as never)

  if (error) return { ok: false, message: explainSwitchError(error.message) }

  const row = (Array.isArray(data) ? data[0] : data) as
    { enabled?: boolean; refusal?: string | null } | null
  if (row?.refusal) return { ok: false, refused: true, message: explainSwitchRefusal(row.refusal) }

  // No audit write here. trg_testing_mode_audit records the change inside the
  // same transaction, from changed_by, which the operation set itself.
  revalidatePath('/testing-mode')
  revalidatePath('/people')
  return {
    ok: true,
    message: desired
      ? 'Testing mode is ON. Designated test identities may now hold roles on designated test cases.'
      : 'Testing mode is OFF. All override authority has been withdrawn.',
  }
}

export async function setNewCaseDefault(formData: FormData): Promise<ActionResult> {
  const who = await requireAdmin()
  if (!who.ok) return { ok: false, message: who.message }

  const desired = String(formData.get('defaultTest') ?? '') === 'true'

  // The same operation. It needs the current switch state, because enabling
  // and the new-case default are one row and one attributed change.
  const current = await getTestingMode(who.service)
  if (current.status === 'unknown') {
    return { ok: false, message: 'Withheld: the testing-mode switch could not be read.' }
  }

  const { data, error } = await who.acting.rpc('set_testing_mode' as never, {
    p_enabled: current.enabled,
    p_new_cases_default_test: desired,
  } as never)

  if (error) return { ok: false, message: explainSwitchError(error.message) }
  const row = (Array.isArray(data) ? data[0] : data) as { refusal?: string | null } | null
  if (row?.refusal) return { ok: false, refused: true, message: explainSwitchRefusal(row.refusal) }

  revalidatePath('/testing-mode')
  return {
    ok: true,
    message: desired
      ? 'New cases will be designated test data.'
      : 'New cases will be treated as live data. This is the launch setting.',
  }
}

// ─── The test cast ───────────────────────────────────────────────────────────
//
// ATOMIC, BECAUSE THE CLIENT CANNOT BE.
//
// This used to be a TypeScript loop issuing one write per member. A failure
// halfway left some identities designated, some practitioner rows created and
// some roles assigned, with no single record of what had actually happened.
// The Supabase client has no transaction, so all-or-nothing is not achievable
// from here — it has to be one database call.
//
// load_test_cast() is that call. It introduces no new testing authority:
// every write inside it still faces enforce_case_team_role_rules(),
// enforce_practitioner_assignable() and guard_profile_test_designation(), and
// any refusal aborts the whole thing.
//
// Creating auth accounts is not SQL and stays here. That part is idempotent
// rather than atomic — an account that already exists is reused — so a
// half-finished run leaves accounts but never a half-assembled team.

/** The one case a cast is loaded onto. Designated test data, or refused. */
async function soleTestCaseId(service: ReturnType<typeof createAdminClient>) {
  const { data } = await service
    .from('client_cases').select('id').eq('is_test_data', true)
    .order('created_at', { ascending: true }).limit(1)
  return data?.[0]?.id ?? null
}

export async function loadTestCast(): Promise<ActionResult> {
  const who = await requireAdmin()
  if (!who.ok) return { ok: false, message: who.message }

  if (!isDevOnlyEnvironment()) {
    return { ok: false, message: 'The test cast is not loaded in Production from this interface.' }
  }
  if (!castAliasesConfirmed()) {
    return {
      ok: false,
      message: 'Withheld: the four controlled aliases have not been confirmed as configured '
        + 'and reachable. Loading would create identities that cannot be signed in to.',
    }
  }

  // SERVICE ROLE for account creation only: auth.admin is a service-role API
  // and there is no authenticated equivalent.
  const service = who.service

  const caseId = await soleTestCaseId(service)
  if (!caseId) {
    return { ok: false, message: 'No designated test case exists to load a cast onto.' }
  }

  // PRE-FLIGHT, NOT THE CONTROL. Migration 0085 is the control: load_test_cast
  // refuses any case not positively identified as synthetic, and that refusal
  // binds every caller including a direct RPC. This check reaches the same
  // answer sooner — before four auth accounts are created for a cast that would
  // then be refused — and names the reason in words an administrator can act on.
  if (!mayReceiveTestCast(caseId)) {
    return { ok: false, refused: true, message: DENIED_CASE_REFUSAL }
  }

  const members: {
    user_id: string; display_name: string; team_role: string; supervisor_id?: string
  }[] = []
  const failed: string[] = []

  for (const member of TEST_CAST) {
    // Idempotent: reuse the account if it is already there. The password is
    // generated, never logged, never returned and never written down — these
    // identities are reached by password reset on their own alias.
    const { data: made, error: authError } = await service.auth.admin.createUser({
      email: member.email,
      email_confirm: true,
      password: crypto.randomUUID() + crypto.randomUUID(),
      user_metadata: { display_name: member.displayName, ni_test_cast_slot: member.slot },
    })

    let userId = made?.user?.id ?? null
    if (!userId && authError) {
      const { data: existing } = await service
        .from('profiles').select('id').eq('full_name', member.displayName).maybeSingle()
      userId = existing?.id ?? null
    }
    if (!userId) {
      failed.push(`${member.slot}: ${authError?.message ?? 'account not created'}`)
      continue
    }

    members.push({
      user_id: userId,
      display_name: member.displayName,
      team_role: member.role,
    })
  }

  if (failed.length > 0) {
    return {
      ok: false,
      message: `No assignment was attempted. Account provisioning failed for: ${failed.join('; ')}. `
        + 'Nothing was designated or assigned, because the team is assembled in one '
        + 'all-or-nothing database operation and it was never reached.',
    }
  }

  // ALL OR NOTHING. One call, one transaction, as the administrator.
  const { data, error } = await who.acting.rpc('load_test_cast' as never, {
    p_case_id: caseId, p_members: members,
  } as never)

  if (error) return { ok: false, refused: true, message: explainSwitchError(error.message) }

  const row = (Array.isArray(data) ? data[0] : data) as
    { loaded?: number; skipped?: number; refusal?: string | null } | null
  if (row?.refusal) return { ok: false, refused: true, message: explainSwitchRefusal(row.refusal) }

  revalidatePath('/people')
  revalidatePath('/testing-mode')
  revalidatePath(`/cases/${caseId}`)
  return {
    ok: true,
    message: `Test cast loaded: ${row?.loaded ?? 0} assigned, ${row?.skipped ?? 0} already in place. `
      + 'No professional evidence was fabricated — every category reads "Not established".',
  }
}

/**
 * Clear the test cast.
 *
 * ENDS ROLES AND CARE LINKS, NEVER DELETES.
 *
 * Available with testing mode OFF, deliberately: withdrawing authority must
 * never depend on the thing being withdrawn. Only designated test
 * practitioners are touched, so an unrelated assignment is never disturbed.
 */
export async function clearTestCast(): Promise<ActionResult> {
  const who = await requireAdmin()
  if (!who.ok) return { ok: false, message: who.message }

  const { data, error } = await who.acting.rpc('clear_test_cast' as never, {
    p_case_id: null,
  } as never)

  if (error) return { ok: false, message: explainSwitchError(error.message) }

  const row = (Array.isArray(data) ? data[0] : data) as
    { roles_ended?: number; links_ended?: number; refusal?: string | null } | null
  if (row?.refusal) return { ok: false, refused: true, message: explainSwitchRefusal(row.refusal) }

  revalidatePath('/people')
  revalidatePath('/testing-mode')
  return {
    ok: true,
    message: `Ended ${row?.roles_ended ?? 0} active test role(s) and ${row?.links_ended ?? 0} `
      + 'care link(s). The identities and the full assignment history are kept.',
  }
}
