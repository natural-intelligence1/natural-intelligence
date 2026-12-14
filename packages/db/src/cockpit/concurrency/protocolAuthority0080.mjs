// ─── Migration 0080 under real database enforcement ──────────────────────────
//
// 0079 landed the Protocol content model and fixed the signing trigger. It did
// NOT land the authority to write a Protocol: live RLS gives practitioners
// SELECT only on member_protocols and protocol_version_items, so the Lead
// Responsible Practitioner cannot create, revise or sign anything, and the
// signing trigger 0079 repaired guards a door nobody can reach.
//
// Two things are proved here, and they are different in kind.
//
//   THE GAP IS REAL. Running with NI_SKIP_0080=1 builds the live policies alone
//   and shows the Lead REFUSED when drafting. The blocker is demonstrated, not
//   asserted — the same method that proved 0079's forged signature.
//
//   THE OPENING IS NARROW. With 0080 the Lead may draft and revise an UNSIGNED
//   case Protocol and its items, while a care_team practitioner, an unrelated
//   practitioner and a client are each still refused, a signed version stays
//   closed to everyone, and the service role still cannot manufacture a
//   signature.
//
// And one security fix: `Members manage own protocols` is FOR ALL on
// member_id = auth.uid(), so an authenticated client could write their own
// SIGNED clinical Protocol through the API. 0059's immutability trigger does
// not freeze `status` — verified against live Production, where the function
// body does not mention the column. Section 4 of 0080 splits that policy;
// scenario F proves the client is refused after it and PERMITTED before it.
//
//   PGDATABASE=ni_auth80 node protocolAuthority0080.mjs
//   PGDATABASE=ni_auth80 NI_SKIP_0080=1 node protocolAuthority0080.mjs
//
// Local only, synthetic fixtures, target verified before anything is dropped.

import { psql, as, strip, SHIM, PRODUCTION_RLS, FIXTURES, MIGRATIONS, SCAFFOLD,
         ADMIN, CLIENT, PT, OTHERP, OUTSIDER, CASE_T,
         PGPORT, PGDATABASE, requireDatabase, seed } from './chainSchema.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const WITH_0080 = process.env.NI_SKIP_0080 !== '1'

const TEAMMATE  = '00000000-0000-4000-8000-0000000000e8' // care_team, NOT lead
const SIGNED    = '00000000-0000-4000-8000-0000000000b1'
const DRAFT     = '00000000-0000-4000-8000-0000000000b2'
const SELFSERVE = '00000000-0000-4000-8000-0000000000b3' // no case: a programme

// The real column list, read from the table 0079 creates. The first run guessed
// (title, item_kind, order_index) and scenario I failed loudly — but scenario J,
// which asserts a refusal, PASSED while its insert was failing on the same bad
// column name. A refusal for the wrong reason is indistinguishable from the
// guard working, so J now also checks WHY it was refused.
const ITEM = '(protocol_id, name, item_type, display_order, drafted_source)'

await requireDatabase('protocolAuthority0080')

// ── Schema ──────────────────────────────────────────────────────────────────
await psql(`drop schema if exists public cascade; create schema public;
            create extension if not exists pgcrypto;`)
await psql(readFileSync(SCAFFOLD, 'utf8'))
await psql(SHIM)
await psql(PRODUCTION_RLS)

await psql(`
  create table if not exists public.protocol_templates (
    id uuid primary key default gen_random_uuid(), name text not null);
  -- 0079's source_template_item_id carries an FK to this table. Leaving it out
  -- made 0079's CREATE TABLE fail, so protocol_version_items never existed —
  -- and because the first grant named both tables in ONE statement, the whole
  -- grant was voided and every scenario failed with "permission denied for
  -- table member_protocols", which read exactly like the gap being proved.
  create table if not exists public.protocol_items (
    id uuid primary key default gen_random_uuid(),
    template_id uuid not null references public.protocol_templates(id) on delete cascade,
    name text not null);
  create table if not exists public.member_protocols (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null,
    case_id   uuid references public.client_cases(id) on delete set null,
    version   integer not null default 1,
    status    text not null default 'active',
    assigned_by uuid,
    signed_at timestamptz, signed_by uuid,
    created_at timestamptz not null default now());
  create table if not exists public.daily_adherence (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null, protocol_id uuid, item_name text, log_date date);
`)

// 0079's signing trigger as it stands in live Production, including the fix.
await psql(`
  create or replace function public.enforce_protocol_signature_authority()
  returns trigger language plpgsql security definer set search_path = public, pg_temp as $fn$
  declare v_eligible boolean;
  begin
    if new.signed_at is null
       or (tg_op = 'UPDATE' and new.signed_at is not distinct from old.signed_at
                            and new.signed_by is not distinct from old.signed_by) then
      return new;
    end if;
    if auth.uid() is null then
      if auth.role() = 'service_role' then
        raise exception 'protocol signing: a service-role caller may not write a signature; a clinical signature requires an authenticated practitioner session'
          using errcode = 'insufficient_privilege'; end if;
      return new;
    end if;
    if new.signed_by is distinct from auth.uid() then
      raise exception 'protocol signing: a protocol may only be signed by the practitioner performing the action'
        using errcode = 'insufficient_privilege'; end if;
    if new.case_id is null then
      raise exception 'protocol signing: protocol is not linked to a case, so no Lead can be established'
        using errcode = 'insufficient_privilege'; end if;
    if not exists (select 1 from public.case_team_roles
       where case_id = new.case_id and practitioner_id = auth.uid()
         and team_role = 'lead' and ended_at is null) then
      raise exception 'protocol signing: caller is not the active Lead Responsible Practitioner for this case'
        using errcode = 'insufficient_privilege'; end if;
    select e.eligible into v_eligible from public.practitioner_eligibility(auth.uid(),'lead') e;
    if v_eligible is not true then
      raise exception 'protocol signing: Lead no longer passes assignment eligibility'
        using errcode = 'insufficient_privilege'; end if;
    return new;
  end $fn$;
  drop trigger if exists trg_protocol_signature_authority on public.member_protocols;
  create trigger trg_protocol_signature_authority
    before insert or update on public.member_protocols
    for each row execute function public.enforce_protocol_signature_authority();
`)

// 0079, from the migration file itself — protocol_version_items and its policies.
await psql(strip(join(MIGRATIONS, '0079_protocol_version_items.sql')))

// Supabase grants the API roles DML on public tables and lets RLS do the
// gating; this harness grants per table, so the new ones need it explicitly.
// WITHOUT THIS the first run failed with "permission denied for table
// member_protocols" — the table grant is checked BEFORE any policy, so every
// scenario was refused for the wrong reason and the gap looked proved when
// nothing had been exercised at all.
for (const t of ['member_protocols', 'protocol_version_items']) {
  for (const r of ['authenticated', 'service_role']) {
    const g = await psql(`grant select, insert, update, delete on public.${t} to ${r};`)
    if (g.failed) { console.error(`  SETUP FAILED: grant on ${t} to ${r}: ${g.err}`); process.exit(1) }
  }
}
// Setup that half-worked is worse than setup that failed loudly: a missing
// grant is refused BEFORE any policy is consulted, so the scenarios below
// would all "refuse" without exercising a single policy.
{
  const probe = await psql(`select has_table_privilege('authenticated','public.protocol_version_items','insert')
                              and has_table_privilege('authenticated','public.member_protocols','insert') as ok;`)
  if (!probe.rows.some((x) => String(x).trim() === 't')) {
    console.error('  SETUP FAILED: the authenticated role lacks DML on the protocol tables'); process.exit(1)
  }
}

// The live member_protocols policies, copied from Production's pg_policies.
// `Members manage own protocols` is the FOR ALL that scenario F is about.
await psql(`
  alter table public.member_protocols enable row level security;
  create policy "Admins view all member protocols"
    on public.member_protocols for all to authenticated
    using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));
  create policy "Members manage own protocols"
    on public.member_protocols for all to authenticated
    using (member_id = auth.uid()) with check (member_id = auth.uid());
  create policy "Practitioners can view assigned member protocols"
    on public.member_protocols for select to authenticated
    using (assigned_by = auth.uid());
`)

await seed(FIXTURES, 'shared fixtures')
await seed(`
  insert into public.profiles (id, role, is_test_data) values ('${TEAMMATE}','practitioner',false)
    on conflict (id) do nothing;
  insert into public.practitioners (id, status, is_active, is_test_data)
    values ('${TEAMMATE}','active',true,false) on conflict (id) do nothing;
  insert into public.test_eligibility (practitioner_id, case_role, eligible, blockers)
    values ('${TEAMMATE}','care_team',true,'{}')
    on conflict (practitioner_id, case_role) do update
      set eligible = excluded.eligible, blockers = excluded.blockers;
  -- The Lead must genuinely pass eligibility or every positive would pass for
  -- the wrong reason.
  update public.test_eligibility set eligible = true, blockers = '{}'
    where practitioner_id = '${PT}';
  insert into public.case_team_roles (case_id, practitioner_id, team_role, assigned_by)
    values ('${CASE_T}','${PT}','lead','${ADMIN}'),
           ('${CASE_T}','${TEAMMATE}','care_team','${ADMIN}');
  insert into public.member_protocols (id, member_id, case_id, version, status, assigned_by, signed_at, signed_by)
    values ('${SIGNED}','${CLIENT}','${CASE_T}',1,'active','${PT}', now(), '${PT}'),
           ('${DRAFT}','${CLIENT}','${CASE_T}',2,'draft','${PT}', null, null),
           ('${SELFSERVE}','${CLIENT}', null, 1,'active', null, null, null);
`, 'authority fixtures')

if (WITH_0080) {
  await psql(strip(join(MIGRATIONS, '0080_lead_may_write_the_protocol.sql')))
}

// ── Scenarios ───────────────────────────────────────────────────────────────
let pass = 0, fail = 0
async function check(name, expectation, fn) {
  try {
    const got = await fn()
    if (got === true) { console.log(`  PASS  ${name}`); pass++ }
    else { console.log(`  FAIL  ${name}\n          expected: ${expectation}\n          got:      ${got}`); fail++ }
  } catch (e) {
    console.log(`  FAIL  ${name}\n          threw: ${String(e.message).split('\n')[0]}`); fail++
  }
}
const refused = async (sql, needle) => {
  const r = await psql(sql)
  if (!r.failed) return `no refusal at all — statement succeeded (rows: ${JSON.stringify(r.rows).slice(0,120)})`
  return (needle === undefined || r.err.includes(needle)) ? true
    : `refused, but not for the stated reason — got: ${r.err.slice(0, 200)}`
}
// An RLS refusal on UPDATE is silent: the row simply is not visible, so the
// statement succeeds affecting 0 rows. Asserting "no error" would pass for a
// write that did nothing. Count the state instead.
const stateOf = async (id, col = 'status') => {
  const r = await psql(`select ${col} from public.member_protocols where id = '${id}';`)
  return (r.rows.find((x) => String(x).trim().length) ?? '').trim()
}
const countItems = async (who, protocolId) => {
  const r = await psql(as(who, `select count(*) from public.protocol_version_items
                                 where protocol_id = '${protocolId}';`))
  return (r.rows.find((x) => /^\d+$/.test(String(x).trim())) ?? '-1').trim()
}

console.log(`\n  0080 authority — ${WITH_0080 ? 'WITH 0080' : 'WITHOUT 0080 (live policies only)'}`)
console.log(`  database ${PGDATABASE} on 127.0.0.1:${PGPORT}\n`)

if (!WITH_0080) {
  // The whole point of this branch: show the gap exists.
  await check('A. GAP — the Lead cannot draft a Protocol under the live policies',
    'RLS refuses the insert, which is why 0080 is needed',
    () => refused(as(PT, `insert into public.member_protocols (member_id, case_id, version, assigned_by)
                            values ('${CLIENT}','${CASE_T}',3,'${PT}');`),
                  'row-level security'))

  await check('F. GAP — a client CAN write their own signed clinical Protocol',
    'the FOR ALL member policy permits it; this is the hole 0080 section 4 closes',
    async () => {
      await psql(as(CLIENT, `update public.member_protocols set status = 'archived'
                               where id = '${SIGNED}';`))
      const s = await stateOf(SIGNED)
      await psql(`update public.member_protocols set status = 'active' where id = '${SIGNED}';`)
      return s === 'archived' ? true : `client write did not land; status = ${s}`
    })
} else {
  await check('A. the Lead may draft a new case Protocol version',
    'insert succeeds for the active, eligible Lead',
    async () => {
      const r = await psql(as(PT, `insert into public.member_protocols
                                     (member_id, case_id, version, status, assigned_by)
                                   values ('${CLIENT}','${CASE_T}',3,'draft','${PT}');`))
      return r.failed ? `refused: ${r.err.slice(0,160)}` : true
    })

  await check('B. the Lead may revise an UNSIGNED case Protocol',
    'the update lands and the status actually changes',
    async () => {
      await psql(as(PT, `update public.member_protocols set status = 'review'
                           where id = '${DRAFT}';`))
      const s = await stateOf(DRAFT)
      return s === 'review' ? true : `status is ${s}, so the write did not land`
    })

  await check('C. the Lead may NOT revise a SIGNED version',
    'using (signed_at is null) hides the row; the write affects nothing',
    async () => {
      await psql(as(PT, `update public.member_protocols set status = 'archived'
                           where id = '${SIGNED}';`))
      const s = await stateOf(SIGNED)
      return s === 'active' ? true : `a signed Protocol was changed to ${s}`
    })

  await check('D. a care_team practitioner may NOT draft a Protocol',
    'drafting authority is the Lead\'s alone',
    () => refused(as(TEAMMATE, `insert into public.member_protocols (member_id, case_id, version, assigned_by)
                                  values ('${CLIENT}','${CASE_T}',9,'${TEAMMATE}');`),
                  'row-level security'))

  await check('E. an unrelated practitioner may NOT draft a Protocol',
    'no case_team_roles row, so is_active_case_lead is false',
    () => refused(as(OTHERP, `insert into public.member_protocols (member_id, case_id, version, assigned_by)
                                values ('${CLIENT}','${CASE_T}',9,'${OTHERP}');`),
                  'row-level security'))

  await check('F. a client may NOT write their own signed clinical Protocol',
    'section 4 narrows the member write policies to case_id is null',
    async () => {
      await psql(as(CLIENT, `update public.member_protocols set status = 'archived'
                               where id = '${SIGNED}';`))
      const s = await stateOf(SIGNED)
      return s === 'active' ? true : `the client changed a signed Protocol to ${s}`
    })

  await check('G. a client may STILL manage their own self-serve programme',
    'case_id is null, so nothing legitimate was taken away',
    async () => {
      await psql(as(CLIENT, `update public.member_protocols set status = 'paused'
                               where id = '${SELFSERVE}';`))
      const s = await stateOf(SELFSERVE)
      return s === 'paused' ? true : `self-serve write blocked; status = ${s}`
    })

  await check('H. a client may STILL read their clinical Protocol',
    'reading is untouched: a client must see the care plan written for them',
    async () => {
      const r = await psql(as(CLIENT, `select count(*) from public.member_protocols
                                        where id = '${SIGNED}';`))
      const n = (r.rows.find((x) => /^\d+$/.test(String(x).trim())) ?? '0').trim()
      return n === '1' ? true : `client read ${n} rows of their own care plan`
    })

  await check('I. the Lead may compose items of an UNSIGNED version',
    'insert, update and delete all succeed on a draft',
    async () => {
      const ins = await psql(as(PT, `insert into public.protocol_version_items
                                       ${ITEM}
                                     values ('${DRAFT}','Nettle infusion','nutrition',1,'practitioner');`))
      if (ins.failed) return `insert refused: ${ins.err.slice(0,160)}`
      const upd = await psql(as(PT, `update public.protocol_version_items set name = 'Nettle infusion, am'
                                       where protocol_id = '${DRAFT}';`))
      if (upd.failed) return `update refused: ${upd.err.slice(0,160)}`
      const n = await countItems(PT, DRAFT)
      if (n !== '1') return `expected 1 item, found ${n}`
      const del = await psql(as(PT, `delete from public.protocol_version_items
                                       where protocol_id = '${DRAFT}';`))
      if (del.failed) return `delete refused: ${del.err.slice(0,160)}`
      return (await countItems(PT, DRAFT)) === '0' ? true : 'delete did not remove the item'
    })

  await check('J. the Lead may NOT add items to a SIGNED version',
    'both the policy and 0079\'s immutability trigger stand in the way',
    async () => {
      const r = await psql(as(PT, `insert into public.protocol_version_items
                                     ${ITEM}
                                   values ('${SIGNED}','Slipped in after signature','nutrition',1,'practitioner');`))
      if (!r.failed) return 'an item was added to a signed version'
      if (!/row-level security|signed/i.test(r.err)) {
        return `refused, but not by the policy or the immutability trigger: ${r.err.slice(0,160)}`
      }
      const n = await countItems('service', SIGNED)
      return n === '0' ? true : `signed version now holds ${n} item(s)`
    })

  await check('K. the service role STILL cannot manufacture a signature',
    '0080 does not touch the 0079 trigger',
    () => refused(as('service', `update public.member_protocols
                                   set signed_at = now(), signed_by = '${PT}'
                                 where id = '${DRAFT}';`),
                  'service-role caller may not write a signature'))

  await check('L. an unauthenticated caller gets false, not an error',
    'an RLS policy asks a question; a false answer is the refusal',
    async () => {
      const r = await psql(`select public.is_active_case_lead('${CASE_T}');`)
      if (r.failed) return `threw instead of answering: ${r.err.slice(0,160)}`
      return r.rows.some((x) => String(x).trim() === 'f') ? true
        : `expected false, got ${JSON.stringify(r.rows).slice(0,80)}`
    })

  await check('M. anon holds no EXECUTE on the new helper',
    '0078 revoked anon across definer functions; 0080 does not reopen it',
    async () => {
      const r = await psql(`select has_function_privilege('anon','public.is_active_case_lead(uuid)','execute');`)
      return r.rows.some((x) => String(x).trim() === 'f') ? true
        : `anon can execute it: ${JSON.stringify(r.rows).slice(0,80)}`
    })
}

console.log(`\n  ${pass} passed, ${fail} failed\n`)
process.exit(fail === 0 ? 0 : 1)
