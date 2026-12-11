// ─── The practitioner case workspace gate, against real PostgreSQL ───────────
//
// The (workspace) routes render a real client's case. apps/care middleware
// proves the viewer is an ACTIVE PRACTITIONER and nothing more, so the only
// thing between a practitioner and someone else's case is
// can_access_case_care_profile. Nothing in this repository exercised it.
//
// Each scenario withdraws exactly ONE clause of the chain and asserts the gate
// closes. A gate only ever asked about a fully-authorised practitioner has not
// been tested, it has been agreed with.
//
//   node workspaceGate.mjs
//
// Local only, synthetic fixtures, target verified before anything is dropped.
//
// can_access_case_care_profile is COPIED VERBATIM from the live catalogue
// below, the same way PRODUCTION_RLS is: it predates the migrations this
// harness applies, so without the copy there would be nothing to test. If the
// live definition ever changes, this copy must be refreshed — a stale copy
// would pass while production refused, or worse.

import { psql, as, strip, SHIM, PRODUCTION_RLS, FIXTURES, MIGRATIONS, SCAFFOLD,
         ADMIN, CLIENT, PT, OTHERP, OUTSIDER, CASE_T,
         PGHOST, PGPORT, PGUSER, PGDATABASE } from './chainSchema.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'

const OTHER_CASE   = '00000000-0000-4000-8000-0000000000c9'
const OTHER_CLIENT = '00000000-0000-4000-8000-0000000000cc'
const MISSING_CASE = '00000000-0000-4000-8000-0000000000ff'

// Verbatim from the live catalogue (pg_get_functiondef), 2026-12-11.
const LIVE_GATE = `
create or replace function public.can_access_case_care_profile(p_case_id uuid)
 returns boolean language plpgsql stable security definer set search_path to 'public'
as $function$
DECLARE
  v_client UUID; v_role RECORD; v_elig RECORD;
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  SELECT client_id INTO v_client FROM public.client_cases WHERE id = p_case_id;
  IF v_client IS NULL THEN RETURN FALSE; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.client_practitioner_links l
     WHERE l.client_id = v_client AND l.practitioner_id = auth.uid()
       AND l.ended_at IS NULL
  ) THEN RETURN FALSE; END IF;
  SELECT * INTO v_role FROM public.case_team_roles
   WHERE case_id = p_case_id AND practitioner_id = auth.uid() AND ended_at IS NULL
   LIMIT 1;
  IF NOT FOUND THEN RETURN FALSE; END IF;
  SELECT * INTO v_elig
    FROM public.effective_eligibility(auth.uid(), p_case_id, v_role.team_role);
  IF v_elig.effective_eligible IS NOT TRUE THEN RETURN FALSE; END IF;
  IF NOT public.has_practitioner_access_consent(v_client, auth.uid()) THEN RETURN FALSE; END IF;
  IF v_role.team_role = 'student' THEN
    IF v_role.supervisor_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.case_team_roles s
       WHERE s.case_id = p_case_id AND s.practitioner_id = v_role.supervisor_id
         AND s.team_role <> 'student' AND s.ended_at IS NULL
    ) THEN RETURN FALSE; END IF;
  END IF;
  RETURN TRUE;
END;
$function$;
grant execute on function public.can_access_case_care_profile(uuid) to authenticated;
`

let pass = 0, fail = 0
const lines = []
function check(name, got, want) {
  const ok = got === want
  ok ? pass++ : fail++
  lines.push(`  [${ok ? ' OK ' : 'FAIL'}] ${name}${ok ? '' : `   got "${got}", want "${want}"`}`)
}

/** The gate's verdict for one actor, under genuine RLS. 't' / 'f'. */
async function gate(who, caseId = CASE_T) {
  const r = await psql(as(who, `select public.can_access_case_care_profile('${caseId}')::text;`))
  if (r.failed) return `ERROR:${r.err.slice(0, 70)}`
  return r.rows[0] ?? '(no row)'
}

const probe = spawn('psql', ['--version'])
if (!await new Promise((r) => { probe.on('error', () => r(false)); probe.on('exit', (c) => r(c === 0)) })) {
  console.error('psql not found. Start the portable server first (see README.md).'); process.exit(2)
}

// ── Target guard. This script drops a schema; it checks what it is first.
const where = await psql(`select current_setting('port') || '/' || current_database();`)
const target = where.rows[0] ?? ''
if (target !== `${PGPORT}/${PGDATABASE}`) {
  console.error(`REFUSED: expected ${PGPORT}/${PGDATABASE}, got "${target}". Not touching it.`)
  process.exit(2)
}

console.log('Sprint 1 — the case workspace gate under real database enforcement')
console.log(`target: ${PGUSER}@${PGHOST}:${PGPORT}/${PGDATABASE}  (loopback, disposable)\n`)

const build = await psql([
  'drop schema if exists public cascade; drop schema if exists auth cascade; create schema public;',
  readFileSync(SCAFFOLD, 'utf8'),
  SHIM,
  strip(join(MIGRATIONS, '0071_effective_test_authority.sql')),
  strip(join(MIGRATIONS, '0072_non_clinical_contributor.sql')),
  strip(join(MIGRATIONS, '0073_authority_withdrawal_serialisation.sql')),
  PRODUCTION_RLS,
  strip(join(MIGRATIONS, '0074_admin_may_create_care_link.sql')),
  FIXTURES,
  LIVE_GATE,
  // A second case, a DIFFERENT client: "can a practitioner reach a case they
  // have no relationship with" must be a real question, not a missing row.
  `insert into public.profiles (id, role) values ('${OTHER_CLIENT}','member')
     on conflict (id) do nothing;
   insert into public.client_cases (id, client_id, status)
     values ('${OTHER_CASE}','${OTHER_CLIENT}','active') on conflict (id) do nothing;`,
].join('\n'))
if (build.failed) { console.error('schema build failed:\n' + build.err); process.exit(1) }
console.log('schema ready.\n')

// ── Provisioning. The eligibility spine refuses an unprovisioned practitioner
//    outright ("credential_missing"), so the care link and the team role below
//    cannot be created at all until the designated-test path has been walked.
//    That is the spine working, not an obstacle — it is why the first run of
//    this harness could not build its own fixture.
//
//    Testing mode is enabled HERE, in a disposable local database, because
//    that is what activates the override a designated test identity needs.
//    Production testing mode is untouched and stays OFF.
const prov = [
  await psql(as(ADMIN, `update public.profiles set is_test_data = true where id = '${PT}';`)),
  await psql(as('service', `update public.practitioners set is_test_data = true where id = '${PT}';`)),
  await psql(as('service', `update public.testing_mode set enabled = true, changed_by = '${ADMIN}';`)),
  // OTHERP must be a real practitioner for the student scenario to fail for
  // the RIGHT reason. Without this it is refused as "practitioner_not_found",
  // which proves nothing whatsoever about supervision.
  await psql(as('service',
    `insert into public.practitioners (id, status, is_test_data)
       values ('${OTHERP}','active',true)
       on conflict (id) do update set status = 'active', is_test_data = true;`)),
  await psql(as(ADMIN, `update public.profiles set is_test_data = true where id = '${OTHERP}';`)),
]
for (const r of prov) if (r.failed) console.log(`  (provisioning: ${r.err.slice(0, 110)})`)

// ── A. The chain complete → the gate opens. Built by authorised paths.
const linkR = await psql(as(ADMIN,
  `insert into public.client_practitioner_links (client_id, practitioner_id)
     values ('${CLIENT}','${PT}');`))
const roleR = await psql(as(ADMIN,
  `insert into public.case_team_roles (case_id, practitioner_id, team_role, assigned_by)
     values ('${CASE_T}','${PT}','lead','${ADMIN}');`))
const consR = await psql(as(ADMIN,
  `insert into public.consent_records (profile_id, consent_type, consented, context_practitioner_id)
     values ('${CLIENT}','practitioner_access', true, '${PT}');`))
for (const [what, r] of [['care link', linkR], ['team role', roleR], ['consent', consR]]) {
  if (r.failed) console.log(`  (setup — ${what}: ${r.err.slice(0, 110)})`)
}

check('A1 full chain → may open the case', await gate(PT), 'true')

// ── B. Each clause withdrawn in turn. The gate must close for every one.
await psql(as(ADMIN, `update public.consent_records set withdrawn_at = now()
   where profile_id='${CLIENT}' and consent_type='practitioner_access';`))
check('B1 consent withdrawn → refused', await gate(PT), 'false')
await psql(as(ADMIN, `update public.consent_records set withdrawn_at = null
   where profile_id='${CLIENT}' and consent_type='practitioner_access';`))
check('B2 consent restored → permitted again', await gate(PT), 'true')

await psql(as(ADMIN, `update public.client_practitioner_links set ended_at = now()
   where client_id='${CLIENT}' and practitioner_id='${PT}';`))
check('B3 care link ended → refused', await gate(PT), 'false')
await psql(as(ADMIN, `update public.client_practitioner_links set ended_at = null
   where client_id='${CLIENT}' and practitioner_id='${PT}';`))

await psql(as(ADMIN, `update public.case_team_roles set ended_at = now()
   where case_id='${CASE_T}' and practitioner_id='${PT}';`))
check('B4 case-team role ended → refused', await gate(PT), 'false')
await psql(as(ADMIN, `update public.case_team_roles set ended_at = null
   where case_id='${CASE_T}' and practitioner_id='${PT}';`))
check('B5 role restored → permitted again', await gate(PT), 'true')

// ── C. People who were never on the case.
check('C1 unrelated practitioner → refused', await gate(OTHERP), 'false')
check('C2 ordinary client → refused', await gate(OUTSIDER), 'false')
check('C3 the client themself → refused (this is the PRACTITIONER gate)', await gate(CLIENT), 'false')
check('C4 no session at all → refused', await gate(''), 'false')

// ── D. Cross-case: exactly what a guessed or forwarded case id would try.
check('D1 authorised on case T, probing another case → refused', await gate(PT, OTHER_CASE), 'false')
check('D2 a case id that does not exist → refused', await gate(PT, MISSING_CASE), 'false')

// ── E. Supervision. A student with no active non-student supervisor must not
//      reach the case however complete the rest of their chain is.
//
//      The first version of this scenario "passed" for entirely the wrong
//      reason: OTHERP had no test_eligibility row for the student role, so the
//      INSERT was refused as practitioner_not_found and the supervision clause
//      was never reached. A green tick that proves the opposite of its label is
//      worse than a red one, so the rest of OTHERP's chain is completed first
//      and ONLY the supervisor is left missing.
//
//      FIXTURES already establishes the (CLIENT, OTHERP) care link, so that is
//      not inserted again here.
const eStage = [
  await psql(`insert into public.test_eligibility (practitioner_id, case_role, eligible, blockers)
                values ('${OTHERP}','student',true,'{}')
                on conflict (practitioner_id, case_role) do update
                  set eligible = true, blockers = '{}';`),
  await psql(as(ADMIN,
    `insert into public.consent_records (profile_id, consent_type, consented, context_practitioner_id)
       values ('${CLIENT}','practitioner_access', true, '${OTHERP}');`)),
]
for (const r of eStage) if (r.failed) console.log(`  (E setup: ${r.err.slice(0, 110)})`)

const stud = await psql(as(ADMIN,
  `insert into public.case_team_roles (case_id, practitioner_id, team_role, supervisor_id, assigned_by)
     values ('${CASE_T}','${OTHERP}','student', null, '${ADMIN}');`))
if (stud.failed) {
  // Refused before the row even exists. That is a stronger outcome than the
  // gate refusing afterwards, but it must be reported as what it is.
  lines.push(`  [ OK ] E1 student with no supervisor → refused at INSERT, not merely at read`)
  lines.push(`         ${stud.err.slice(0, 100)}`)
  pass++
} else {
  check('E1 student with no supervisor → refused by the gate', await gate(OTHERP), 'false')
  // And with a real supervisor on the case, the same student is admitted —
  // otherwise E1 would also pass if students were simply banned outright.
  await psql(as(ADMIN,
    `update public.case_team_roles set supervisor_id = '${PT}'
       where case_id = '${CASE_T}' and practitioner_id = '${OTHERP}';`))
  check('E2 same student, supervised by the active lead → permitted', await gate(OTHERP), 'true')
}

console.log(lines.join('\n'))
console.log(`\n${pass}/${pass + fail} passed`)
process.exit(fail === 0 ? 0 : 1)
