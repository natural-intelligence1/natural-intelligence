// ─── Migration 0079 under real database enforcement ──────────────────────────
//
// Two things are proved here, and they are different in kind.
//
//   THE PORTED PART. A signed Protocol version's clinical items cannot be
//   changed by anyone, service role included, and a draft still can. That is
//   frozen 0061's good half, recovered.
//
//   THE PART THE FREEZE LEFT OPEN. 0059 wrote `if auth.uid() is null then
//   return new`, so any service-role context can write signed_at/signed_by
//   without passing self-attribution, Lead or eligibility. Running with
//   NI_SKIP_0079=1 reproduces 0059 alone and FORGES a signature, which is how
//   the hole is demonstrated rather than asserted.
//
//   PGDATABASE=ni_protocol node protocolVersion0079.mjs
//   PGDATABASE=ni_protocol NI_SKIP_0079=1 node protocolVersion0079.mjs
//
// Local only, synthetic fixtures, target verified before anything is dropped.

import { psql, as, strip, SHIM, PRODUCTION_RLS, FIXTURES, MIGRATIONS, SCAFFOLD,
         ADMIN, CLIENT, PT, OTHERP, OUTSIDER, CASE_T,
         PGPORT, PGDATABASE, requireDatabase, seed, mustAffect } from './chainSchema.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const WITH_0079 = process.env.NI_SKIP_0079 !== '1'

const COACH    = '00000000-0000-4000-8000-0000000000e9' // 0072 non-clinical contributor
const PROTOCOL = '00000000-0000-4000-8000-0000000000b1'
const DRAFT     = '00000000-0000-4000-8000-0000000000b2'

await requireDatabase('protocolVersion0079')

// ── Schema ──────────────────────────────────────────────────────────────────
await psql(`drop schema if exists public cascade; create schema public;
            create extension if not exists pgcrypto;`)
await psql(readFileSync(SCAFFOLD, 'utf8'))
await psql(SHIM)
await psql(PRODUCTION_RLS)

// 0072 widens the case_team_roles team_role CHECK to admit 'contributor'. Its
// own credentialing path (DBS, scope, permitted_roles) is covered by
// contributorRole0072.db.test.ts and is not re-proved here; this harness is
// about who may read and write Protocol items. The shim keeps the Coach
// assignable so that question can actually be asked.
await psql(strip(join(MIGRATIONS, '0072_non_clinical_contributor.sql')))
await psql(`create or replace function public.contributor_eligibility(p_practitioner_id uuid)
  returns table (eligible boolean, blockers text[]) language sql stable as $ce$
    select true, '{}'::text[] $ce$;`)

// The Protocol tables 0079 builds on. 0061/0059 predate this harness, so the
// shape they assume is reproduced here — minimally, and only what 0079 touches.
await psql(`
  create table if not exists public.protocol_templates (
    id uuid primary key default gen_random_uuid(), name text not null);
  create table if not exists public.protocol_items (
    id uuid primary key default gen_random_uuid(),
    template_id uuid not null references public.protocol_templates(id) on delete cascade,
    name text not null);
  create table if not exists public.member_protocols (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null,
    case_id   uuid references public.client_cases(id) on delete set null,
    version   integer not null default 1,
    assigned_by uuid,
    signed_at timestamptz, signed_by uuid,
    created_at timestamptz not null default now());
  create table if not exists public.daily_adherence (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null, protocol_id uuid, item_name text, log_date date);
`)

// 0059's signing trigger, verbatim in the part that matters: the null-actor
// early return. This is the baseline 0079 replaces.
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
      return new;                                  -- <<< the 0059 bypass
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

await seed(FIXTURES, 'shared fixtures')
await seed(`
  insert into public.profiles (id, role, is_test_data) values ('${COACH}','practitioner',false)
    on conflict (id) do nothing;
  insert into public.practitioners (id, status, is_active, is_test_data)
    values ('${COACH}','active',true,false) on conflict (id) do nothing;
  -- The scaffold answers eligibility from test_eligibility keyed by
  -- (practitioner_id, case_role); with no contributor row the assignment
  -- trigger refuses with practitioner_not_found, which is correct behaviour
  -- and was the first fixture failure here.
  insert into public.test_eligibility (practitioner_id, case_role, eligible, blockers)
    values ('${COACH}','contributor',true,'{}')
    on conflict (practitioner_id, case_role) do update
      set eligible = excluded.eligible, blockers = excluded.blockers;
  -- The Lead must actually pass eligibility, or every signing test would pass
  -- for the wrong reason.
  update public.test_eligibility set eligible = true, blockers = '{}'
    where practitioner_id = '${PT}';
  insert into public.case_team_roles (case_id, practitioner_id, team_role, assigned_by)
    values ('${CASE_T}','${PT}','lead','${ADMIN}'), ('${CASE_T}','${COACH}','contributor','${ADMIN}');
  insert into public.member_protocols (id, member_id, case_id, version, assigned_by)
    values ('${PROTOCOL}','${CLIENT}','${CASE_T}',1,'${PT}'),
           ('${DRAFT}','${CLIENT}','${CASE_T}',2,'${OTHERP}');
`, 'protocol fixtures')

if (WITH_0079) {
  await psql(strip(join(MIGRATIONS, '0079_protocol_version_items.sql')))
} else {
  // Without 0079 there is no items table at all, so the item scenarios are
  // skipped and only the signing hole is exercised.
  await psql(`create table if not exists public.protocol_version_items (
    id uuid primary key default gen_random_uuid(), protocol_id uuid, name text);`)
}

// Supabase grants the API roles table privileges on the public schema as a
// matter of course; a bare local PostgreSQL does not. Without this every read
// returns 0 rows for want of a GRANT, and every "cannot read" scenario passes
// for the wrong reason — which is exactly how this harness first reported 6
// passes that proved nothing. RLS is what is under test, not table privileges.
await psql(`grant usage on schema public to anon, authenticated, service_role;
  grant select, insert, update, delete on all tables in schema public
    to anon, authenticated, service_role;
  grant usage, select on all sequences in schema public
    to anon, authenticated, service_role;`)

// Proof that the grant did what it claims: the Lead must be able to see the
// parent protocol row at all, or nothing below means anything.
const canSeeParent = await psql(as(PT,
  `select count(*) from public.member_protocols where id = '${PROTOCOL}';`))
if (!canSeeParent.rows.some((r) => String(r).trim() === '1')) {
  console.error('REFUSED: the Lead cannot read member_protocols, so every RLS ' +
                'scenario below would report 0 rows regardless of policy.')
  process.exit(2)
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
// psql() RESOLVES with { rows, err, failed } and never rejects. Reading a
// non-existent .error field meant every refusal test was unprovable and the
// negatives passed on empty strings.
const refused = async (sql, needle) => {
  const r = await psql(sql)
  if (!r.failed) return `no refusal at all — statement succeeded (rows: ${JSON.stringify(r.rows).slice(0,120)})`
  return r.err.includes(needle) ? true
    : `refused, but not for the stated reason — got: ${r.err.slice(0, 200)}`
}

// Items are seeded while BOTH protocols are still unsigned. Seeding after the
// signing scenarios was refused by the immutability trigger — correctly, which
// is the first thing this harness proved about the ported half.
if (WITH_0079) {
  await seed(`insert into public.protocol_version_items (protocol_id, name, item_type, dose)
                values ('${PROTOCOL}','Magnesium glycinate','supplement','200mg');`, 'protocol item')
}

console.log(`\nmigration 0079 — protocol version items  [${WITH_0079 ? 'WITH 0079' : 'WITHOUT 0079 (0059 baseline)'}]\n`)

// ═══ The signing hole ═══
await check('a service-role caller cannot forge a signature',
  'refused: a clinical signature requires an authenticated practitioner session',
  async () => {
    const r = await psql(as('service',
      `update public.member_protocols set signed_at = now(), signed_by = '${OTHERP}'
         where id = '${PROTOCOL}';`))
    const signed = await psql(`select signed_by from public.member_protocols where id = '${PROTOCOL}';`)
    const forged = (signed.rows[0] ?? '').includes(OTHERP)
    if (WITH_0079) {
      return r.failed && r.err.includes('service-role caller may not write a signature') && !forged
        ? true : `expected refusal and no signature; forged=${forged} failed=${r.failed} err=${String(r.err).slice(0,160)}`
    }
    // 0059 baseline: this is the hole, and it is expected to be WIDE OPEN.
    return forged ? 'FORGED — 0059 lets a service-role caller sign in a practitioner’s name' : 'expected the forgery to succeed on the 0059 baseline'
  })

await psql(`update public.member_protocols set signed_at = null, signed_by = null where id = '${PROTOCOL}';`)

await check('a migration with no JWT may still write a signature (maintenance)',
  'permitted: no role claim at all is the table owner, not an application',
  async () => {
    await psql(`select set_config('request.jwt.claim.sub','',true);
                select set_config('request.jwt.claim.role','',true);
                update public.member_protocols set signed_at = now(), signed_by = '${PT}'
                  where id = '${PROTOCOL}';`)
    const r = await psql(`select signed_by from public.member_protocols where id = '${PROTOCOL}';`)
    return (r.rows[0] ?? '').includes(PT) ? true : `maintenance write did not land: ${r.rows[0]}`
  })

await psql(`update public.member_protocols set signed_at = null, signed_by = null where id = '${PROTOCOL}';`)

await check('the active Lead may sign, and only in their own name',
  'permitted for PT as themselves',
  async () => {
    await psql(as(PT, `update public.member_protocols set signed_at = now(), signed_by = '${PT}'
                         where id = '${PROTOCOL}';`))
    const r = await psql(`select signed_by from public.member_protocols where id = '${PROTOCOL}';`)
    return (r.rows[0] ?? '').includes(PT) ? true : `Lead could not sign: ${r.rows[0]}`
  })

await check('a practitioner cannot sign in somebody else’s name',
  'refused: self-attribution',
  () => refused(as(PT, `update public.member_protocols set signed_at = now(), signed_by = '${OTHERP}'
                          where id = '${DRAFT}';`), 'only be signed by the practitioner performing the action'))

await check('a non-Lead cannot sign',
  'refused: not the active Lead',
  () => refused(as(OTHERP, `update public.member_protocols set signed_at = now(), signed_by = '${OTHERP}'
                              where id = '${DRAFT}';`), 'not the active Lead Responsible Practitioner'))

if (WITH_0079) {
  // ═══ Signed items are the clinical record ═══
  await check('items of a SIGNED protocol cannot be updated, service role included',
    'refused: signed clinical record',
    () => refused(as('service', `update public.protocol_version_items set dose = '400mg'
                                   where protocol_id = '${PROTOCOL}';`), 'is signed'))

  await check('items of a SIGNED protocol cannot be deleted',
    'refused: signed clinical record',
    () => refused(as('service', `delete from public.protocol_version_items
                                   where protocol_id = '${PROTOCOL}';`), 'is signed'))

  await check('items of an UNSIGNED draft remain editable',
    'permitted',
    async () => {
      await psql(`insert into public.protocol_version_items (protocol_id, name, item_type, dose)
                    values ('${DRAFT}','Vitamin D3','supplement','1000iu');`)
      const r = await psql(`update public.protocol_version_items set dose = '2000iu'
                              where protocol_id = '${DRAFT}' returning dose;`)
      return (r.rows[0] ?? '').includes('2000iu') ? true : `draft edit refused: ${r.rows[0]}`
    })

  await check('an item cannot be moved between Protocol versions',
    'refused: re-parenting moves clinical content',
    () => refused(`update public.protocol_version_items set protocol_id = '${PROTOCOL}'
                     where protocol_id = '${DRAFT}';`, 'cannot be moved between Protocol versions'))

  // ═══ Who may read the clinical items ═══
  const canRead = async (who) => {
    const r = await psql(as(who, `select count(*) from public.protocol_version_items
                                    where protocol_id = '${PROTOCOL}';`))
    return (r.rows.find((x) => /^\d+$/.test(String(x).trim())) ?? '0').trim()
  }

  await check('the non-clinical Coach cannot read clinical Protocol items',
    '0 rows — 0061 admitted any un-ended role; 0072 added contributor after it',
    async () => (await canRead(COACH)) === '0' ? true : `Coach read ${await canRead(COACH)} row(s)`)

  await check('the clinical Lead can read them',
    '1 row',
    async () => (await canRead(PT)) === '1' ? true : `Lead read ${await canRead(PT)} row(s)`)

  await check('an unrelated client cannot read them',
    '0 rows',
    async () => (await canRead(OUTSIDER)) === '0' ? true : `outsider read ${await canRead(OUTSIDER)} row(s)`)

  await check('the client reads their own SIGNED protocol items',
    '1 row',
    async () => (await canRead(CLIENT)) === '1' ? true : `client read ${await canRead(CLIENT)} row(s)`)

  await check('the drafter reads their own UNSIGNED draft',
    '1 row for OTHERP on the draft they assigned',
    async () => {
      const r = await psql(as(OTHERP, `select count(*) from public.protocol_version_items
                                         where protocol_id = '${DRAFT}';`))
      const n = (r.rows.find((x) => /^\d+$/.test(String(x).trim())) ?? '0').trim()
      return n === '1' ? true : `drafter read ${n} row(s)`
    })

  await check('the drafter loses that read once the version is signed and they hold no clinical role',
    '0 rows — 0061 kept assigned_by for ever, which is the lingering access 0077 removed from packs',
    async () => {
      await psql(`update public.member_protocols set signed_at = now(), signed_by = '${PT}'
                    where id = '${DRAFT}';`)
      const r = await psql(as(OTHERP, `select count(*) from public.protocol_version_items
                                         where protocol_id = '${DRAFT}';`))
      const n = (r.rows.find((x) => /^\d+$/.test(String(x).trim())) ?? '0').trim()
      return n === '0' ? true : `drafter still read ${n} row(s) after signature`
    })

  await check('DailyPath lineage column exists and is nullable',
    'additive: pre-existing rows keep working',
    async () => {
      const r = await psql(`select is_nullable from information_schema.columns
                             where table_name='daily_adherence' and column_name='protocol_version_item_id';`)
      return (r.rows[0] ?? '').trim() === 'YES' ? true : `lineage column: ${r.rows[0]}`
    })
}

console.log(`\n  ${pass} passed, ${fail} failed\n`)
process.exit(fail === 0 ? 0 : 1)
