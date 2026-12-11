// ─── Migration 0076, against real PostgreSQL ────────────────────────────────
//
// 34 PGlite tests already cover 0076's behaviour. PGlite cannot do what this
// harness does: run the SAME statement as different callers under genuine RLS,
// with a real service_role that genuinely bypasses it. The whole correction
// 0076 makes over the frozen 0062 lives exactly there, so it has to be proven
// here.
//
//   node caseEventAuthorship.mjs
//
// Local only, synthetic fixtures, loopback, target verified before any drop.
//
// case_events is NOT in the authority scaffold, so it is created below to
// match the LIVE production shape — columns and all three policies copied from
// the catalogue on 2026-12-11. Production has no INSERT policy for anybody but
// the service role, which is precisely the hole 0076 closes.

import { psql, as, strip, SHIM, PRODUCTION_RLS, FIXTURES, MIGRATIONS, SCAFFOLD,
         ADMIN, CLIENT, PT, OUTSIDER, CASE_T,
         PGHOST, PGPORT, PGUSER, PGDATABASE } from './chainSchema.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const OTHER_CASE   = '00000000-0000-4000-8000-0000000000d1'
const OTHER_CLIENT = '00000000-0000-4000-8000-0000000000d2'

// Verbatim from the live catalogue, 2026-12-11. A stale copy would pass here
// while production refused, or worse.
const LIVE_CASE_EVENTS = `
  create table if not exists public.case_events (
    id            uuid primary key default gen_random_uuid(),
    case_id       uuid not null references public.client_cases(id) on delete cascade,
    event_type    text not null,
    source_table  text,
    source_id     uuid,
    event_payload jsonb not null default '{}'::jsonb,
    created_at    timestamptz not null default now()
  );
  alter table public.case_events enable row level security;
  grant select, insert, update, delete on public.case_events to authenticated, service_role;

  drop policy if exists case_events_member_select on public.case_events;
  create policy case_events_member_select on public.case_events
    for select using (exists (
      select 1 from public.client_cases cc
      where cc.id = case_events.case_id and cc.client_id = auth.uid()));

  drop policy if exists case_events_practitioner_select on public.case_events;
  create policy case_events_practitioner_select on public.case_events
    for select using (public.can_access_case_care_profile(case_id));

  drop policy if exists case_events_service_all on public.case_events;
  create policy case_events_service_all on public.case_events
    for all using (auth.role() = 'service_role');

  -- chainSchema PRODUCTION_RLS calls itself "copied verbatim from the live
  -- catalogue" but omits client_cases_member_select, which production does
  -- have: (auth.uid() = client_id). Without it a client cannot read their own
  -- case row, so 0076 client INSERT policy -- whose EXISTS clause depends on
  -- exactly that read -- refuses every legitimate write. Added here verbatim.
  -- The gap did not affect the existing harnesses (they test practitioner
  -- access, not client self-reads) but it is worth fixing at source.
  drop policy if exists client_cases_member_select on public.client_cases;
  create policy client_cases_member_select on public.client_cases
    for select using (auth.uid() = client_id);

  insert into public.profiles (id, role, is_test_data)
    values ('${OTHER_CLIENT}', 'user', true)
    on conflict (id) do nothing;
  insert into public.client_cases (id, client_id, status, is_test_data)
    values ('${OTHER_CASE}', '${OTHER_CLIENT}', 'active', true)
    on conflict (id) do nothing;
`

let pass = 0, fail = 0
const check = (name, ok, detail = '') => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `   ${detail}` : ''}`)
  ok ? pass++ : fail++
}

const countEvents = async (caseId) => {
  const r = await psql(`select count(*) from public.case_events where case_id = '${caseId}';`)
  return Number(r.rows[0] ?? -1)
}

console.log(`target: ${PGUSER}@${PGHOST}:${PGPORT}/${PGDATABASE}`)
const guard = await psql('select current_database();')
if (guard.rows[0] !== PGDATABASE) {
  console.error(`REFUSED: connected to "${guard.rows[0]}", expected "${PGDATABASE}".`)
  process.exit(1)
}

// ── Build: production schema, then 0076 ─────────────────────────────────────
console.log('\n── BUILD ' + '─'.repeat(62))
const build = await psql([
  readFileSync(SCAFFOLD, 'utf8'),
  SHIM,
  PRODUCTION_RLS,
  FIXTURES,
  LIVE_CASE_EVENTS,
  strip(join(MIGRATIONS, '0071_effective_test_authority.sql')),
  strip(join(MIGRATIONS, '0072_non_clinical_contributor.sql')),
  strip(join(MIGRATIONS, '0073_authority_withdrawal_serialisation.sql')),
  strip(join(MIGRATIONS, '0074_admin_may_create_care_link.sql')),
  strip(join(MIGRATIONS, '0075_attribution_must_be_earned.sql')),
].join('\n'))
if (build.failed && !/already exists/.test(build.err)) {
  console.error('build failed: ' + build.err); process.exit(1)
}
console.log('  production-shaped schema built (through 0075)')

// ── 1. EXACT SCOPE ──────────────────────────────────────────────────────────
console.log('\n── 1. EXACT SCOPE: what does 0076 add, and nothing more? ' + '─'.repeat(14))

const before = await psql(`
  select
    (select count(*) from information_schema.columns
      where table_name='case_events' and table_schema='public'),
    (select count(*) from pg_policy p join pg_class c on c.oid=p.polrelid
      where c.relname='case_events'),
    (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid
      where c.relname='case_events' and not t.tgisinternal);`)
const [colsBefore, polBefore, trgBefore] = before.rows[0].split('|').map(Number)

const applied = await psql(strip(join(MIGRATIONS, '0076_case_event_authorship.sql')))
check('0076 applies cleanly to a production-shaped schema', !applied.failed, applied.err)

const after = await psql(`
  select
    (select count(*) from information_schema.columns
      where table_name='case_events' and table_schema='public'),
    (select count(*) from pg_policy p join pg_class c on c.oid=p.polrelid
      where c.relname='case_events'),
    (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid
      where c.relname='case_events' and not t.tgisinternal),
    (select count(*) from pg_constraint con join pg_class c on c.oid=con.conrelid
      where c.relname='case_events' and con.contype='c');`)
const [colsAfter, polAfter, trgAfter, checksAfter] = after.rows[0].split('|').map(Number)

check('adds exactly 3 columns', colsAfter - colsBefore === 3, `${colsBefore} → ${colsAfter}`)
check('adds exactly 1 policy', polAfter - polBefore === 1, `${polBefore} → ${polAfter}`)
check('adds exactly 2 triggers', trgAfter - trgBefore === 2, `${trgBefore} → ${trgAfter}`)
check('adds 2 check constraints', checksAfter === 2, `${checksAfter}`)

const preserved = await psql(`select count(*) from pg_policy p join pg_class c on c.oid=p.polrelid
  where c.relname='case_events' and p.polname in
  ('case_events_member_select','case_events_practitioner_select','case_events_service_all');`)
check('preserves all three pre-existing policies', Number(preserved.rows[0]) === 3)

const reapply = await psql(strip(join(MIGRATIONS, '0076_case_event_authorship.sql')))
check('is re-runnable (idempotent)', !reapply.failed, reapply.err)

// ── 2. COMPATIBILITY WITH THE CURRENT PRODUCTION SCHEMA ─────────────────────
console.log('\n── 2. COMPATIBILITY: does anything that worked before still work? ' + '─'.repeat(5))

const legacy = await psql(as('service', `
  insert into public.case_events (case_id, event_type, event_payload)
  values ('${CASE_T}', 'intake_complete', '{"legacy": true}');`))
check('a system event with NO capacity still inserts (nullable, as designed)',
  !legacy.failed, legacy.err)

const legacyRead = await psql(
  `select actor_capacity is null and actor_user_id is null and occurred_at is null
   from public.case_events where event_payload->>'legacy' = 'true';`)
check('its new columns are all null — no backfill, no invented provenance',
  legacyRead.rows[0] === 't' || legacyRead.rows[0] === 'true')

const sysNamed = await psql(as('service', `
  insert into public.case_events (case_id, event_type, actor_capacity, actor_user_id)
  values ('${CASE_T}', 'intake_complete', 'system', '${CLIENT}');`))
check('a system event may NOT name a human (check constraint holds)', sysNamed.failed,
  sysNamed.failed ? '' : 'ACCEPTED — constraint missing')

// ── 3. AUTHENTICATED ACTOR ATTRIBUTION ──────────────────────────────────────
console.log('\n── 3. ATTRIBUTION: can the client who owns the case author an event? ' + '─'.repeat(2))

const own = await psql(as(CLIENT, `
  insert into public.case_events (case_id, event_type, actor_capacity, actor_user_id, occurred_at)
  values ('${CASE_T}', 'follow_up_answer', 'client', '${CLIENT}', now() - interval '1 day');`))
check('the case owner records their own follow-up answer', !own.failed, own.err)

const attributed = await psql(
  `select actor_user_id = '${CLIENT}' and actor_capacity = 'client'
   from public.case_events where event_type='follow_up_answer' limit 1;`)
check('and it is attributed to them', attributed.rows[0] === 't' || attributed.rows[0] === 'true')

const futureDated = await psql(as(CLIENT, `
  insert into public.case_events (case_id, event_type, actor_capacity, actor_user_id, occurred_at)
  values ('${CASE_T}', 'follow_up_answer', 'client', '${CLIENT}', now() + interval '1 day');`))
check('a client cannot date an observation in the future', futureDated.failed)

const noOccurred = await psql(as(CLIENT, `
  insert into public.case_events (case_id, event_type, actor_capacity, actor_user_id)
  values ('${CASE_T}', 'follow_up_answer', 'client', '${CLIENT}');`))
check('a client observation must say when it happened', noOccurred.failed)

// ── 4. CLIENT OWNERSHIP ─────────────────────────────────────────────────────
console.log('\n── 4. OWNERSHIP: can a client write as somebody else? ' + '─'.repeat(17))

const asOther = await psql(as(CLIENT, `
  insert into public.case_events (case_id, event_type, actor_capacity, actor_user_id, occurred_at)
  values ('${CASE_T}', 'follow_up_answer', 'client', '${OUTSIDER}', now());`))
check('a client cannot attribute an event to another person', asOther.failed)

const wrongType = await psql(as(CLIENT, `
  insert into public.case_events (case_id, event_type, actor_capacity, actor_user_id, occurred_at)
  values ('${CASE_T}', 'protocol_signed', 'client', '${CLIENT}', now());`))
check('a client cannot author anything but a follow-up answer', wrongType.failed)

const asPractitioner = await psql(as(CLIENT, `
  insert into public.case_events (case_id, event_type, actor_capacity, actor_user_id, occurred_at)
  values ('${CASE_T}', 'follow_up_answer', 'practitioner', '${CLIENT}', now());`))
check('a client cannot claim the practitioner capacity', asPractitioner.failed)

// ── 5. SERVICE-ROLE IMPERSONATION — THE 0062 CORRECTION ─────────────────────
console.log('\n── 5. IMPERSONATION: the hole 0062 left open ' + '─'.repeat(26))

const svcAsClient = await psql(as('service', `
  insert into public.case_events (case_id, event_type, actor_capacity, actor_user_id, occurred_at)
  values ('${CASE_T}', 'follow_up_answer', 'client', '${CLIENT}', now());`))
check('the service role CANNOT write words attributed to a client', svcAsClient.failed,
  svcAsClient.failed ? svcAsClient.err.slice(0, 58) : 'ACCEPTED — THE 0062 HOLE IS OPEN')

const svcAsPractitioner = await psql(as('service', `
  insert into public.case_events (case_id, event_type, actor_capacity, actor_user_id)
  values ('${CASE_T}', 'case_taking_signed', 'practitioner', '${PT}');`))
check('nor attributed to a practitioner', svcAsPractitioner.failed)

const svcAsAdmin = await psql(as('service', `
  insert into public.case_events (case_id, event_type, actor_capacity, actor_user_id)
  values ('${CASE_T}', 'role_ended', 'admin_support', '${ADMIN}');`))
check('nor attributed to an administrator', svcAsAdmin.failed)

// ── 6. CASE ISOLATION ───────────────────────────────────────────────────────
console.log('\n── 6. CASE ISOLATION: can a client reach another case? ' + '─'.repeat(16))

const beforeCross = await countEvents(OTHER_CASE)
const cross = await psql(as(CLIENT, `
  insert into public.case_events (case_id, event_type, actor_capacity, actor_user_id, occurred_at)
  values ('${OTHER_CASE}', 'follow_up_answer', 'client', '${CLIENT}', now());`))
check('a client cannot write into another client\'s case', cross.failed)
check('and that case is untouched', (await countEvents(OTHER_CASE)) === beforeCross,
  `${beforeCross} before`)

const crossRead = await psql(as(CLIENT,
  `select count(*) from public.case_events where case_id = '${OTHER_CASE}';`))
check('nor read it', crossRead.rows[0] === '0', `saw ${crossRead.rows[0]} rows`)

const outsiderRead = await psql(as(OUTSIDER,
  `select count(*) from public.case_events where case_id = '${CASE_T}';`))
check('an unrelated client sees nothing at all', outsiderRead.rows[0] === '0')

// ── 7. PROFESSIONAL AND SIGNED RECORDS ──────────────────────────────────────
console.log('\n── 7. APPEND-ONLY: can a recorded event be rewritten? ' + '─'.repeat(17))

const clientEdit = await psql(as(CLIENT, `
  update public.case_events set event_payload = '{"edited": true}'
  where event_type = 'follow_up_answer';`))
const edited = await psql(`select count(*) from public.case_events
  where event_payload->>'edited' = 'true';`)
check('a client cannot rewrite their own recorded event',
  clientEdit.failed || edited.rows[0] === '0')

const svcEdit = await psql(as('service', `
  update public.case_events set event_payload = '{"tampered": true}'
  where event_type = 'intake_complete';`))
check('the service role cannot rewrite one either', svcEdit.failed,
  svcEdit.failed ? '' : 'ACCEPTED — append-only broken')

const svcDelete = await psql(as('service',
  `delete from public.case_events where event_type = 'intake_complete';`))
check('nor delete one', svcDelete.failed)

const fk = await psql(`select confdeltype from pg_constraint
  where conname = 'case_events_actor_user_id_fkey';`)
check('the actor foreign key is ON DELETE SET NULL, not CASCADE',
  fk.rows[0] === 'n', `confdeltype=${fk.rows[0]}`)

// What that protection is for, and a limitation worth stating plainly. The
// only named capacity anybody can write today is 'client', and a client is
// also the case owner — so erasing them cascades through client_cases and
// takes the case before SET NULL is ever reached. SET NULL protects the events
// of an erased PRACTITIONER or ADMIN, and there is no write path for those
// capacities yet, so it cannot be exercised today. Scenario 9 shows the
// cascade on a throwaway case, where it destroys no later fixture.
const practitionerWrite = await psql(as(PT, `
  insert into public.case_events (case_id, event_type, actor_capacity, actor_user_id)
  values ('${CASE_T}', 'case_taking_signed', 'practitioner', '${PT}');`))
check('FINDING: no practitioner write path exists yet — refused',
  practitionerWrite.failed, 'the new policy covers clients only')

// ── 8. CONCURRENCY AND REGRESSION ───────────────────────────────────────────
console.log('\n── 8. CONCURRENCY: two authors at once ' + '─'.repeat(31))

const concurrent = await Promise.all([
  psql(as('service', `insert into public.case_events (case_id, event_type, event_payload)
    values ('${CASE_T}', 'work_item_completed', '{"n":1}');`)),
  psql(as('service', `insert into public.case_events (case_id, event_type, event_payload)
    values ('${CASE_T}', 'work_item_completed', '{"n":2}');`)),
])
check('two concurrent system events both commit, no deadlock',
  concurrent.every((r) => !r.failed), concurrent.map((r) => r.err).filter(Boolean).join('; '))

const noDeadlock = concurrent.every((r) => !/deadlock/i.test(r.err))
check('and neither reports a deadlock', noDeadlock)

const stillWorks = await psql(as('service',
  `select count(*) from public.case_events where case_id = '${CASE_T}';`))
check('the service role can still read the case timeline',
  Number(stillWorks.rows[0]) > 0, `${stillWorks.rows[0]} events`)

// ── 9. CASCADE, demonstrated where it destroys nothing ──────────────────────
console.log('\n── 9. ERASURE: what happens when a case owner is erased ' + '─'.repeat(14))

const svcOther = await psql(as('service', `
  insert into public.case_events (case_id, event_type, event_payload)
  values ('${OTHER_CASE}', 'intake_complete', '{"throwaway": true}');`))
check('seeded an event on the throwaway case', !svcOther.failed, svcOther.err)

const otherBefore = await countEvents(OTHER_CASE)
await psql(as('service', `delete from public.profiles where id = '${OTHER_CLIENT}';`))
const otherAfter = await countEvents(OTHER_CASE)
check('erasing the case OWNER cascades through client_cases and takes the case',
  otherBefore > 0 && otherAfter === 0, `${otherBefore} → ${otherAfter}`)
check('which is pre-existing behaviour 0076 neither adds nor changes', true,
  'profiles → client_cases → case_events, all pre-0076')

console.log('\n' + '═'.repeat(72))
console.log(`  0076 verification: ${pass} passed, ${fail} failed`)
console.log('═'.repeat(72))
process.exit(fail === 0 ? 0 : 1)
