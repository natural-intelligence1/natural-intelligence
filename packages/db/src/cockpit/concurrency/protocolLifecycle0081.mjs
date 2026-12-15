// ─── Migration 0081 under real database enforcement ──────────────────────────
//
// Reading the four signed-Protocol triggers after 0080 landed showed that
// signed-record protection does NOT rest on RLS alone — deletion and every
// clinical column are frozen by triggers. With one exception: `status` is named
// in none of them, and `member_protocols_status_check` permits
// active / paused / completed / archived. So archival of a signed care plan
// rested on RLS alone, and service_role bypasses RLS.
//
// Two things are proved here, and they are different in kind.
//
//   THE GAP IS REAL. With NI_SKIP_0081=1 the live trigger runs alone and a
//   service-role caller ARCHIVES a signed Protocol, and rewrites its
//   assigned_by. Demonstrated, not asserted.
//
//   THE FIX IS NARROW. With 0081 that caller is refused for the stated reason,
//   while the active Lead may still move the plan through its lifecycle, a
//   care-team practitioner and the client may not, the clinical content stays
//   frozen for everyone including the Lead, and a migration running as the table
//   owner can still do maintenance.
//
//   PGDATABASE=ni_life81 node protocolLifecycle0081.mjs
//   PGDATABASE=ni_life81 NI_SKIP_0081=1 node protocolLifecycle0081.mjs
//
// Local only, synthetic fixtures, target verified before anything is dropped.

import { psql, as, strip, SHIM, PRODUCTION_RLS, FIXTURES, MIGRATIONS, SCAFFOLD,
         ADMIN, CLIENT, PT, OTHERP, CASE_T,
         PGPORT, PGDATABASE, requireDatabase, seed } from './chainSchema.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const WITH_0081 = process.env.NI_SKIP_0081 !== '1'

const SIGNED = '00000000-0000-4000-8000-0000000000a1'
const UNSIGNED = '00000000-0000-4000-8000-0000000000a2'

await requireDatabase('0081 lifecycle harness')

// ── Schema ──────────────────────────────────────────────────────────────────
await psql(`drop schema if exists public cascade; create schema public;
            create extension if not exists pgcrypto;`)
await psql(readFileSync(SCAFFOLD, 'utf8'))
await psql(SHIM)
await psql(PRODUCTION_RLS)

// member_protocols with EVERY column 0081's guard names. The 0080 harness's
// scaffold carried only nine of them, and a plpgsql body is syntax-checked but
// NOT name-resolved at CREATE time — so a guard naming a column the table does
// not have applies cleanly and fails on first write with "record new has no
// field", which would read exactly like an authority refusal. Section 0 below
// asserts the columns exist before a single scenario runs.
await psql(`
  create table if not exists public.protocol_templates (
    id uuid primary key default gen_random_uuid(), name text not null);
  create table if not exists public.member_protocols (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null,
    template_id uuid references public.protocol_templates(id) on delete set null,
    name text,
    case_id   uuid references public.client_cases(id) on delete set null,
    version   integer not null default 1,
    status    text not null default 'active'
      check (status = any (array['active','paused','completed','archived'])),
    started_at date, ends_at date,
    assigned_by uuid,
    rootfinder_session_id uuid,
    notes text,
    supersedes uuid,
    signed_at timestamptz, signed_by uuid,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now());
`)

// The live signing trigger (0079, including its fix) and the live immutability
// trigger (0059) exactly as Production holds them BEFORE 0081.
await psql(`
  create or replace function public.enforce_protocol_signature_authority()
  returns trigger language plpgsql security definer set search_path = public, pg_temp as $fn$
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
    return new;
  end $fn$;
  drop trigger if exists trg_protocol_signature_authority on public.member_protocols;
  create trigger trg_protocol_signature_authority
    before insert or update on public.member_protocols
    for each row execute function public.enforce_protocol_signature_authority();

  -- 0059, verbatim from the live catalogue. Note what is absent: status,
  -- assigned_by and rootfinder_session_id.
  create or replace function public.enforce_signed_protocol_immutability()
  returns trigger language plpgsql security definer set search_path to 'public' as $fn$
  begin
    if old.signed_at is null then return new; end if;
    if new.name           is distinct from old.name
       or new.template_id is distinct from old.template_id
       or new.member_id   is distinct from old.member_id
       or new.case_id     is distinct from old.case_id
       or new.version     is distinct from old.version
       or new.signed_by   is distinct from old.signed_by
       or new.signed_at   is distinct from old.signed_at
       or new.started_at  is distinct from old.started_at
       or new.ends_at     is distinct from old.ends_at
       or new.notes       is distinct from old.notes
       or new.supersedes  is distinct from old.supersedes
    then
      raise exception
        'Protocol % is signed (v%). A signed version cannot be edited in place — create a revision instead.',
        old.id, old.version using errcode = 'check_violation';
    end if;
    return new;
  end $fn$;
  drop trigger if exists trg_signed_protocol_immutability on public.member_protocols;
  create trigger trg_signed_protocol_immutability
    before update on public.member_protocols
    for each row execute function public.enforce_signed_protocol_immutability();
`)

// Grants, then the live policies, then 0080's — a missing table grant is refused
// BEFORE any policy is consulted, which reads exactly like the gap being proved.
for (const r of ['authenticated', 'service_role']) {
  await psql(`grant select, insert, update, delete on public.member_protocols to ${r};`)
}
await psql(`
  alter table public.member_protocols enable row level security;
  create policy "Members manage own protocols" on public.member_protocols
    for all to authenticated using (member_id = auth.uid()) with check (member_id = auth.uid());
  create policy "Practitioners read case protocols" on public.member_protocols
    for select to authenticated using (case_id is not null);
`)
await psql(strip(join(MIGRATIONS, '0080_lead_may_write_the_protocol.sql')))

await seed(FIXTURES, 'shared fixtures')
await seed(`
  -- The Lead must genuinely pass eligibility or every positive control below
  -- would pass for the wrong reason.
  update public.test_eligibility set eligible = true, blockers = '{}'
    where practitioner_id = '${PT}';
  insert into public.case_team_roles (case_id, practitioner_id, team_role, assigned_by)
    values ('${CASE_T}','${PT}','lead','${ADMIN}');
`, 'lead authority')
await seed(`
  insert into public.member_protocols
    (id, member_id, case_id, version, status, name, notes, assigned_by, signed_at, signed_by)
  values ('${SIGNED}','${CLIENT}','${CASE_T}',1,'active','Signed plan','clinical notes','${PT}', now(), '${PT}'),
         ('${UNSIGNED}','${CLIENT}','${CASE_T}',2,'active','Draft plan', null, '${PT}', null, null);
`, 'lifecycle fixtures')

if (WITH_0081) {
  await psql(strip(join(MIGRATIONS, '0081_a_signed_protocol_is_not_an_application_record.sql')))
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
  if (!r.failed) return `no refusal at all — the statement succeeded`
  return (needle === undefined || r.err.includes(needle)) ? true
    : `refused, but not for the stated reason — got: ${r.err.slice(0, 200)}`
}
const colOf = async (id, col) => {
  const r = await psql(`select coalesce(${col}::text,'<null>') from public.member_protocols where id = '${id}';`)
  return (r.rows.find((x) => String(x).trim().length) ?? '').trim()
}
const reset = () => psql(`update public.member_protocols
                            set status = 'active', assigned_by = '${PT}'
                          where id = '${SIGNED}';`)

console.log(`\n  0081 signed-Protocol lifecycle — ${WITH_0081 ? 'WITH 0081' : 'WITHOUT 0081 (live triggers only)'}`)
console.log(`  database ${PGDATABASE} on 127.0.0.1:${PGPORT}\n`)

// ── 0. positive control on the fixture itself ───────────────────────────────
// Every negative below must fail for an authority reason. It cannot do that if
// the column the guard names is missing, so prove the columns first.
await check('0. every column 0081 names exists on the table',
  'all thirteen frozen columns and status are present locally',
  async () => {
    const want = ['name','template_id','member_id','case_id','version','signed_by','signed_at',
                  'started_at','ends_at','notes','supersedes','assigned_by',
                  'rootfinder_session_id','status']
    const r = await psql(`select column_name from information_schema.columns
                          where table_schema='public' and table_name='member_protocols';`)
    const have = r.rows.map((x) => String(x).trim())
    const missing = want.filter((c) => !have.includes(c))
    return missing.length === 0 ? true : `missing: ${missing.join(', ')}`
  })

await check('0b. the signed fixture really is signed',
  'signed_at is set, so the guard takes its signed branch',
  async () => (await colOf(SIGNED, 'signed_at')) !== '<null>' ? true : 'signed_at is null')

if (!WITH_0081) {
  await check('A. GAP — a service-role caller ARCHIVES a signed Protocol',
    'the live trigger never mentions status, so nothing objects',
    async () => {
      await psql(as('service', `update public.member_protocols set status = 'archived'
                                  where id = '${SIGNED}';`))
      const s = await colOf(SIGNED, 'status')
      await reset()
      return s === 'archived' ? true : `the write did not land; status = ${s}`
    })

  await check('B. GAP — a service-role caller rewrites assigned_by on a signed Protocol',
    'assigned_by is not in the live frozen set either',
    async () => {
      await psql(as('service', `update public.member_protocols set assigned_by = '${OTHERP}'
                                  where id = '${SIGNED}';`))
      const a = await colOf(SIGNED, 'assigned_by')
      await reset()
      return a === OTHERP ? true : `the write did not land; assigned_by = ${a}`
    })
} else {
  await check('A. a service-role caller may NOT archive a signed Protocol',
    'refused for the stated authority reason, not silently',
    () => refused(as('service', `update public.member_protocols set status = 'archived'
                                   where id = '${SIGNED}';`),
                  'a service-role caller may not change the status of a signed Protocol'))

  await check('A2. and the status is genuinely unchanged afterwards',
    'still active',
    async () => (await colOf(SIGNED, 'status')) === 'active' ? true
      : `status is now ${await colOf(SIGNED, 'status')}`)

  await check('B. assigned_by on a signed Protocol is frozen',
    'the reassignment is refused by the immutability branch',
    () => refused(as('service', `update public.member_protocols set assigned_by = '${OTHERP}'
                                   where id = '${SIGNED}';`),
                  'cannot be edited in place'))

  await check('C. POSITIVE — the active Lead MAY pause a signed Protocol',
    'the update lands and the status actually changes',
    async () => {
      const r = await psql(as(PT, `update public.member_protocols set status = 'paused'
                                     where id = '${SIGNED}';`))
      if (r.failed) return `refused: ${r.err.slice(0, 200)}`
      const s = await colOf(SIGNED, 'status')
      await reset()
      return s === 'paused' ? true : `no error, but status is ${s} — an RLS miss, not a write`
    })

  await check('D. an unrelated practitioner may NOT change the status',
    'no row is visible to them, so the write affects nothing',
    async () => {
      await psql(as(OTHERP, `update public.member_protocols set status = 'archived'
                               where id = '${SIGNED}';`))
      const s = await colOf(SIGNED, 'status')
      await reset()
      return s === 'active' ? true : `the write landed; status = ${s}`
    })

  await check('E. the client may NOT change the status of their own signed Protocol',
    '0080 already restricts the member policies to case_id is null',
    async () => {
      await psql(as(CLIENT, `update public.member_protocols set status = 'archived'
                               where id = '${SIGNED}';`))
      const s = await colOf(SIGNED, 'status')
      await reset()
      return s === 'active' ? true : `the write landed; status = ${s}`
    })

  await check('F. the Lead still cannot edit the clinical content of a signed version',
    'the notes change is refused even for the Lead',
    () => refused(as(PT, `update public.member_protocols set notes = 'rewritten'
                            where id = '${SIGNED}';`),
                  'cannot be edited in place'))

  await check('G. a migration running as the table owner MAY still change the status',
    'no uid and no role claim is maintenance, not an application caller',
    async () => {
      const r = await psql(`update public.member_protocols set status = 'completed'
                              where id = '${SIGNED}';`)
      if (r.failed) return `maintenance refused: ${r.err.slice(0, 200)}`
      const s = await colOf(SIGNED, 'status')
      await reset()
      return s === 'completed' ? true : `status is ${s}`
    })

  await check('H. an UNSIGNED Protocol is untouched by any of this',
    'the Lead may still revise it freely',
    async () => {
      const r = await psql(as(PT, `update public.member_protocols set status = 'paused'
                                     where id = '${UNSIGNED}';`))
      if (r.failed) return `refused: ${r.err.slice(0, 200)}`
      const s = await colOf(UNSIGNED, 'status')
      await psql(`update public.member_protocols set status = 'active' where id = '${UNSIGNED}';`)
      return s === 'paused' ? true : `status is ${s}`
    })
}

console.log(`\n  ${fail === 0 ? 'ALL PASSED' : `${fail} FAILED`} — ${pass} passed, ${fail} failed\n`)
process.exit(fail === 0 ? 0 : 1)
