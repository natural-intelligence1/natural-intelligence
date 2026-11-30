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
  TEST_CAST,
} from '@natural-intelligence/db'
import { isDevOnlyEnvironment } from '@natural-intelligence/db/environment'
import { castAliasesConfirmed } from '@/lib/runtimeEnv'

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

  // SERVICE ROLE, DELIBERATELY. testing_mode carries a SELECT policy for
  // admins and no write policy at all, so an authenticated admin cannot
  // update it. Attribution does not suffer: enforce_testing_mode_attribution()
  // REFUSES a change that does not name changed_by, and
  // audit_testing_mode_change() records changed_by rather than auth.uid() —
  // so this path is correctly attributed without a uid. Widening RLS here
  // would need its own authorised migration and is not needed.
  const admin = who.service

  if (desired && !isDevOnlyEnvironment()) {
    return {
      ok: false,
      message: 'Enabling testing mode is not available in Production. The switch exists and '
        + 'is enforced by the database, but this interface will not turn it on here. '
        + 'Turning it OFF remains available.',
    }
  }

  // changed_by is mandatory: enforce_testing_mode_attribution() refuses a
  // change that does not name the administrator making it.
  const { error } = await admin
    .from('testing_mode')
    .update({ enabled: desired, changed_by: who.userId })
    .eq('id', true)

  if (error) return { ok: false, message: explainAssignmentError(error.message) }

  // No audit write here. trg_testing_mode_audit already records the change,
  // with both the before and after values, and it cannot be bypassed.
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
  // Service role for the same reason as setTestingMode, and attributed the
  // same way, through changed_by.
  const admin = who.service

  const { error } = await admin
    .from('testing_mode')
    .update({ new_cases_default_test: desired, changed_by: who.userId })
    .eq('id', true)

  if (error) return { ok: false, message: explainAssignmentError(error.message) }

  revalidatePath('/testing-mode')
  return {
    ok: true,
    message: desired
      ? 'New cases will be designated test data.'
      : 'New cases will be treated as live data. This is the launch setting.',
  }
}

// ─── The test cast ───────────────────────────────────────────────────────────

export async function loadTestCast(): Promise<ActionResult> {
  const who = await requireAdmin()
  if (!who.ok) return { ok: false, message: who.message }

  if (!isDevOnlyEnvironment()) {
    return {
      ok: false,
      message: 'The test cast is not loaded in Production from this interface.',
    }
  }
  // Until the four controlled aliases are confirmed as configured and
  // reachable, loading would create identities nobody can sign in as — and
  // removing them afterwards is not something this interface should be doing.
  if (!castAliasesConfirmed()) {
    return {
      ok: false,
      message: 'Withheld: the four controlled aliases have not been confirmed as configured '
        + 'and reachable. Loading would create identities that cannot be signed in to.',
    }
  }

  // SERVICE ROLE, and only where it is unavoidable: creating auth accounts is
  // a service-role operation, and `practitioners` carries a service_role-only
  // policy. The one mutation an administrator IS permitted to make — the
  // profile test designation — is made as them, below.
  const admin = who.service
  const testing = await getTestingMode(admin)
  if (testing.status !== 'on') {
    return {
      ok: false,
      message: testing.status === 'unknown'
        ? 'Withheld: the testing-mode switch could not be read.'
        : 'Turn testing mode on first. Without it the cast would be created with no authority '
          + 'to do anything, which is a misleading half-state.',
    }
  }

  const created: string[] = []
  const failed: string[] = []

  for (const member of TEST_CAST) {
    // Create the account. The password is generated, never logged, never
    // returned, and never written to the repository: these identities are
    // reached by password reset on their own alias.
    const { data: made, error: authError } = await admin.auth.admin.createUser({
      email: member.email,
      email_confirm: true,
      password: crypto.randomUUID() + crypto.randomUUID(),
      user_metadata: { display_name: member.displayName, ni_test_cast_slot: member.slot },
    })

    if (authError || !made.user) {
      failed.push(`${member.slot}: ${authError?.message ?? 'account not created'}`)
      continue
    }

    const userId = made.user.id

    // Designate the identity as test data. This is what makes the override
    // reachable at all, and it is a fact about the account, not a credential.
    //
    // AS THE ADMIN, not the service role. guard_profile_test_designation()
    // enforces its administrator check ONLY when auth.uid() is non-null, and
    // audits the change with that uid. Through the service role the check is
    // skipped and the audit row names nobody.
    const { error: desigError } = await who.acting.from('profiles')
      .update({ full_name: member.displayName, is_test_data: true })
      .eq('id', userId)
    if (desigError) {
      failed.push(`${member.slot}: designation refused - ${desigError.message}`)
      continue
    }

    // The practitioner record carries NO fabricated professional evidence:
    // no category, no registration, no DBS, no indemnity, no scope approval.
    // Every resulting gap is inside the published override scope, so testing
    // mode can set it aside honestly and the screens read "Not established".
    // SERVICE ROLE: practitioners carries a service_role-only policy, so an
    // admin cannot insert here. No attribution is lost - this is a creation,
    // and the cast load is audited as a whole below.
    const { error: pracError } = await admin.from('practitioners').insert({
      id: userId,
      display_name: member.displayName,
      status: 'active',
      is_active: true,
      is_test_data: true,
    })

    if (pracError) { failed.push(`${member.slot}: ${pracError.message}`); continue }
    created.push(member.slot)
  }

  await admin.rpc('record_admin_audit' as never, {
    p_actor: who.userId,
    p_actor_role: 'admin',
    p_action: 'cockpit.test_cast.loaded',
    p_resource_type: 'practitioners',
    p_resource_id: null,
    p_metadata: { outcome: failed.length ? 'partial' : 'applied', created, failed },
  } as never)

  revalidatePath('/people')
  revalidatePath('/testing-mode')
  return {
    ok: failed.length === 0,
    message: failed.length === 0
      ? `Test cast loaded: ${created.join(', ')}. No professional evidence was fabricated — every category reads "Not established".`
      : `Loaded ${created.length} of ${TEST_CAST.length}. Problems: ${failed.join('; ')}`,
  }
}

/**
 * Clear the test cast.
 *
 * ENDS ROLES, NEVER DELETES HISTORY.
 *
 * The identities and their past assignments stay. Clearing means "these test
 * practitioners no longer hold any active role", not "this never happened" —
 * assignment history is the record of who was responsible when, and a tidy-up
 * button must not be able to erase it.
 */
export async function clearTestCast(): Promise<ActionResult> {
  const who = await requireAdmin()
  if (!who.ok) return { ok: false, message: who.message }

  // SERVICE ROLE for the read only: `practitioners` carries a
  // service_role-only policy, so listing the test identities needs it. The
  // mutation below is made as the administrator.
  const admin = who.service

  const { data: testPeople } = await admin
    .from('practitioners').select('id').eq('is_test_data', true)
  const ids = (testPeople ?? []).map((p) => p.id)
  if (ids.length === 0) return { ok: true, message: 'No test practitioners to clear.' }

  // AS THE ADMIN. Each ended row is audited by the database trigger with the
  // acting administrator's uid, in the same transaction — so clearing a cast
  // leaves a properly attributed trail rather than a batch of anonymous ends.
  const { data: ended, error } = await who.acting
    .from('case_team_roles')
    .update({ ended_at: new Date().toISOString(), end_reason: 'test cast cleared' })
    .in('practitioner_id', ids)
    .is('ended_at', null)
    .select('id, practitioner_id, case_id, team_role')

  if (error) return { ok: false, message: explainAssignmentError(error.message) }

  await admin.rpc('record_admin_audit' as never, {
    p_actor: who.userId,
    p_actor_role: 'admin',
    p_action: 'cockpit.test_cast.cleared',
    p_resource_type: 'case_team_roles',
    p_resource_id: null,
    p_metadata: {
      outcome: 'applied',
      roles_ended: (ended ?? []).length,
      note: 'roles ended; identities and assignment history retained',
    },
  } as never)

  revalidatePath('/people')
  revalidatePath('/testing-mode')
  return {
    ok: true,
    message: `Ended ${(ended ?? []).length} active test role(s). The identities and the full `
      + 'assignment history are kept.',
  }
}
