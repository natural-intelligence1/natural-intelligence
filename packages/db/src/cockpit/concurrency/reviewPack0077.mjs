// ─── Migration 0077 under real database enforcement ──────────────────────────
//
// 0052 removed the practitioner's direct read of intake, BioHub and laboratory
// records on the condition that a de-identified pack replace it. The pack table
// (0051) checks consent when a pack is GENERATED and never again, so a
// historical pack is a permanent key to a record the client may since have
// asked NI to stop sharing. 0077 moves that check to the READ.
//
// Every scenario here withdraws exactly one clause and asserts the read closes.
// A policy only ever asked about a fully authorised reader has not been tested.
//
//   PGDATABASE=ni_packs node reviewPack0077.mjs
//
// Local only, synthetic fixtures, target verified before anything is dropped.
//
// The 0051 pack tables and the ORIGINAL 0051 policy are reproduced below
// verbatim, because 0051 predates what this harness applies and without the
// copy there would be nothing for 0077 to change. Running with NI_SKIP_0077=1
// exercises the 0051 behaviour alone, which is how the withdrawal gap was
// demonstrated rather than asserted.

import { psql, as, strip, SHIM, PRODUCTION_RLS, FIXTURES, MIGRATIONS, SCAFFOLD,
         ADMIN, CLIENT, PT, OTHERP, OUTSIDER, CASE_T,
         PGHOST, PGPORT, PGUSER, PGDATABASE } from './chainSchema.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const WITH_0077 = process.env.NI_SKIP_0077 !== '1'

const COACH        = '00000000-0000-4000-8000-0000000000e9'
const OTHER_CASE   = '00000000-0000-4000-8000-0000000000c9'
const OTHER_CLIENT = '00000000-0000-4000-8000-0000000000cc'

// ── Target guard. This script drops a schema; it checks what it is first.
const where = await psql(`select current_setting('port') || '/' || current_database();`)
const target = where.rows[0] ?? ''
if (target !== `${PGPORT}/${PGDATABASE}`) {
  console.error(`REFUSED: expected ${PGPORT}/${PGDATABASE}, got "${target}". Not touching it.`)
  process.exit(2)
}

console.log('Migration 0077 — a pack is not a permanent key to a record')
console.log(`target: ${PGUSER}@${PGHOST}:${PGPORT}/${PGDATABASE}  (loopback, disposable)`)
console.log(`0077: ${WITH_0077 ? 'APPLIED' : 'SKIPPED — exercising 0051 alone'}\n`)

// Verbatim from migration 0051, section 4.
const PACK_TABLES = `
  -- The scaffold drops the auth schema; 0077 has a foreign key into it.
  create schema if not exists auth;
  create table if not exists auth.users (id uuid primary key);
  create table if not exists public.practitioner_review_packs (
    id uuid primary key default gen_random_uuid(),
    case_id uuid not null references public.client_cases(id) on delete cascade,
    pseudonym text not null,
    pack jsonb not null,
    pack_version integer not null default 1,
    generated_at timestamptz not null default now(),
    constraint practitioner_review_packs_case_id_pack_version_key unique (case_id, pack_version)
  );
  create table if not exists public.review_pack_audit (
    pack_id uuid primary key references public.practitioner_review_packs(id) on delete cascade,
    source_intake_id uuid,
    suppressed_fields text[] default '{}',
    transformed_fields text[] default '{}',
    generated_by text not null default 'system',
    created_at timestamptz not null default now()
  );
  create table if not exists public.client_rights_requests (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null,
    request_type text not null,
    details text, consent_type text,
    status text not null default 'new',
    resolution_note text, handled_by uuid,
    created_at timestamptz not null default now(),
    updated_at timestamptz, acknowledged_at timestamptz, resolved_at timestamptz
  );
  -- case_practitioner_work is the Sprint 3 assignment table. The scaffold does
  -- not build it (it predates case_team_roles), so the columns the pack policy
  -- reads are created here.
  create table if not exists public.case_practitioner_work (
    id uuid primary key default gen_random_uuid(),
    case_id uuid not null references public.client_cases(id) on delete cascade,
    practitioner_id uuid not null,
    work_type text not null default 'initial_review',
    status text not null default 'assigned',
    assigned_at timestamptz not null default now(),
    created_at timestamptz not null default now()
  );
`

const PACK_POLICIES = `
  alter table public.practitioner_review_packs enable row level security;
  alter table public.review_pack_audit enable row level security;
  alter table public.client_rights_requests enable row level security;

  drop policy if exists "Practitioners read packs for their work" on public.practitioner_review_packs;
  create policy "Practitioners read packs for their work"
    on public.practitioner_review_packs for select to authenticated
    using (exists (
      select 1 from public.case_practitioner_work cpw
      where cpw.case_id = practitioner_review_packs.case_id
        and cpw.practitioner_id = auth.uid()
        and cpw.status in ('assigned','in_review','escalated')));
  drop policy if exists "Admin full access to review packs" on public.practitioner_review_packs;
  create policy "Admin full access to review packs"
    on public.practitioner_review_packs for all using (public.is_admin());
  drop policy if exists "Admin full access to review pack audit" on public.review_pack_audit;
  create policy "Admin full access to review pack audit"
    on public.review_pack_audit for all using (public.is_admin());
  drop policy if exists "Admin rights requests" on public.client_rights_requests;
  create policy "Admin rights requests"
    on public.client_rights_requests for all using (public.is_admin());

  alter table public.case_practitioner_work enable row level security;
  drop policy if exists "Admin work" on public.case_practitioner_work;
  create policy "Admin work" on public.case_practitioner_work for all using (public.is_admin());
  drop policy if exists "Practitioner reads own work" on public.case_practitioner_work;
  create policy "Practitioner reads own work" on public.case_practitioner_work
    for select to authenticated using (practitioner_id = auth.uid());

  -- Production grants these through Supabase's own role setup. Without them
  -- the fixture inserts fail with "permission denied", which is not what any
  -- of these scenarios is about.
  grant select, insert, update, delete on
    public.practitioner_review_packs, public.review_pack_audit,
    public.client_rights_requests, public.case_practitioner_work
    to authenticated, service_role;
  grant select on auth.users to authenticated, service_role;

`

const build = await psql([
  'drop schema if exists public cascade; drop schema if exists auth cascade; create schema public;',
  readFileSync(SCAFFOLD, 'utf8'),
  SHIM,
  strip(join(MIGRATIONS, '0071_effective_test_authority.sql')),
  strip(join(MIGRATIONS, '0072_non_clinical_contributor.sql')),
  PACK_TABLES,
  PRODUCTION_RLS,
  PACK_POLICIES,
  FIXTURES,
  `insert into public.profiles (id, role) values ('${OTHER_CLIENT}','member'), ('${COACH}','practitioner')
     on conflict (id) do nothing;
   insert into public.practitioners (id, status, is_active) values ('${COACH}','active',true)
     on conflict (id) do nothing;
   update public.practitioners set dbs_status = 'clear' where id = '${COACH}';
   insert into public.practitioner_scope (practitioner_id, approved_scope, permitted_roles, status)
     values ('${COACH}','group education and non-clinical support','{contributor}','approved');
   insert into public.client_cases (id, client_id, status)
     values ('${OTHER_CASE}','${OTHER_CLIENT}','active') on conflict (id) do nothing;
   insert into auth.users (id) values ('${ADMIN}'),('${CLIENT}'),('${PT}'),('${OTHERP}'),('${OUTSIDER}'),('${COACH}')
     on conflict (id) do nothing;`,
  WITH_0077 ? strip(join(MIGRATIONS, '0077_pack_authority_follows_consent.sql')) : '',
  // ⚠ Mirror PRODUCTION's grants, which are not the migration's. Must run
  // AFTER 0077, or the function it grants on does not exist yet — an earlier
  // placement did exactly that, the guard skipped silently, and the harness
  // scored "permission denied" as the refusal.
  WITH_0077 ? `grant execute on function public.generate_review_pack_entry(uuid, uuid, text[], text[]) to service_role;` : '',
].join('\n'))
if (build.failed) { console.error('schema build failed:\n' + build.err); process.exit(1) }
console.log('schema ready.\n')

// ── Fixtures: a consent, a work item, a team role, and two packs ────────────
const scope = WITH_0077 ? `, audience_scope` : ''
const scopeC = WITH_0077 ? `, 'clinical'` : ''
const scopeN = WITH_0077 ? `, 'non_clinical'` : ''

const seedR = await psql(as('service', `
  insert into public.consent_records (profile_id, consent_type, consented)
    values ('${CLIENT}','deidentified_synopsis_sharing',true);
  insert into public.case_practitioner_work (case_id, practitioner_id, status)
    values ('${CASE_T}','${PT}','assigned');
  insert into public.case_team_roles (case_id, practitioner_id, team_role, assigned_by)
    values ('${CASE_T}','${COACH}','contributor','${ADMIN}');
  insert into public.practitioner_review_packs (case_id, pseudonym, pack, pack_version${scope})
    values ('${CASE_T}','NI-AAAAAA','{"v":1}'::jsonb, 1${scopeC});
  insert into public.practitioner_review_packs (case_id, pseudonym, pack, pack_version${scope})
    values ('${CASE_T}','NI-AAAAAA','{"v":2}'::jsonb, 2${scopeC});
  insert into public.practitioner_review_packs (case_id, pseudonym, pack, pack_version${scope})
    values ('${OTHER_CASE}','NI-BBBBBB','{"v":1}'::jsonb, 1${scopeC});
`))
if (seedR.failed) { console.error('fixtures failed:\n' + seedR.err); process.exit(1) }

// A Coach's own pack exists only once 0077 gives the table a scope to put it in.
if (WITH_0077) {
  const coachPack = await psql(as('service', `
    insert into public.practitioner_review_packs (case_id, pseudonym, pack, pack_version, audience_scope)
      values ('${CASE_T}','NI-AAAAAA','{"coach":true}'::jsonb, 1, 'non_clinical');`))
  if (coachPack.failed) { console.error('coach pack failed:\n' + coachPack.err); process.exit(1) }
}
console.log('fixtures seeded.\n')

// ── Scenario runner ─────────────────────────────────────────────────────────
let pass = 0, fail = 0
const results = []

const countFor = async (who, caseId = CASE_T) => {
  const r = await psql(as(who, `select count(*) from public.practitioner_review_packs where case_id = '${caseId}';`))
  if (r.failed) return { n: -1, err: r.err }
  return { n: Number(r.rows[0] ?? -1) }
}

async function check(name, expectation, fn) {
  const got = await fn()
  const ok = got.ok
  results.push({ name, expectation, detail: got.detail, ok })
  if (ok) { pass++; console.log(`  PASS  ${name}\n        ${got.detail}`) }
  else    { fail++; console.log(`  FAIL  ${name}\n        expected ${expectation}\n        got      ${got.detail}`) }
}

console.log('── Who may receive ────────────────────────────────────────────────')

await check('a practitioner with ACTIVE work reads the case packs', '2 clinical versions', async () => {
  const { n } = await countFor(PT)
  return { ok: n === 2, detail: `${n} pack(s) visible` }
})

await check('an unrelated practitioner reads nothing', '0', async () => {
  const { n } = await countFor(OTHERP)
  return { ok: n === 0, detail: `${n} pack(s) visible` }
})

await check('an ordinary client reads nothing — not even their own', '0', async () => {
  const { n } = await countFor(OUTSIDER)
  return { ok: n === 0, detail: `${n} pack(s) visible` }
})

await check('the client themselves reads no pack', '0', async () => {
  const { n } = await countFor(CLIENT)
  return { ok: n === 0, detail: `${n} pack(s) visible` }
})

console.log('\n── Case isolation ─────────────────────────────────────────────────')

await check('a practitioner on one case cannot read another case pack', '0', async () => {
  const { n } = await countFor(PT, OTHER_CASE)
  return { ok: n === 0, detail: `${n} pack(s) visible on the unrelated case` }
})

console.log('\n── Which information each role may access ─────────────────────────')

await check('a non-clinical Coach reads ONLY the non-clinical pack', WITH_0077 ? '1, and it is the coach pack' : '(0051: no scope exists)', async () => {
  const r = await psql(as(COACH, `select coalesce(string_agg(pack::text, ','), '(none)') from public.practitioner_review_packs where case_id = '${CASE_T}';`))
  const seen = r.rows[0] ?? '(error)'
  if (!WITH_0077) {
    // Under 0051 the Coach holds no work item, so they see nothing at all —
    // which is not role scoping, it is the absence of any pack for them.
    return { ok: seen === '(none)', detail: `0051: Coach sees ${seen}` }
  }
  const ok = seen.includes('coach') && !seen.includes('"v"')
  return { ok, detail: `Coach sees ${seen}` }
})

await check('a clinical practitioner is NOT served the non-clinical pack', 'no coach pack', async () => {
  const r = await psql(as(PT, `select coalesce(string_agg(pack::text, ','), '(none)') from public.practitioner_review_packs where case_id = '${CASE_T}';`))
  const seen = r.rows[0] ?? '(error)'
  return { ok: !seen.includes('coach'), detail: `clinical practitioner sees ${seen}` }
})

console.log('\n── Revocation: the question 0077 exists to answer ─────────────────')

await check('consent WITHDRAWN revokes every pack, including historical versions', '0', async () => {
  await psql(as('service', `update public.consent_records set withdrawn_at = now()
    where profile_id = '${CLIENT}' and consent_type = 'deidentified_synopsis_sharing';`))
  const { n } = await countFor(PT)
  await psql(as('service', `update public.consent_records set withdrawn_at = null
    where profile_id = '${CLIENT}' and consent_type = 'deidentified_synopsis_sharing';`))
  return {
    ok: n === 0,
    detail: n === 0
      ? 'both versions became unreadable the moment consent was withdrawn'
      : `${n} pack(s) still readable after withdrawal — a historical pack is a permanent access route`,
  }
})

await check('an open RESTRICTION request blocks the read', '0', async () => {
  await psql(as('service', `insert into public.client_rights_requests (member_id, request_type, status)
    values ('${CLIENT}','restriction','new');`))
  const { n } = await countFor(PT)
  await psql(as('service', `delete from public.client_rights_requests where member_id = '${CLIENT}';`))
  return { ok: n === 0, detail: `${n} pack(s) readable with a restriction on file` }
})

await check('a purpose-specific consent_withdrawal request blocks the read', '0', async () => {
  await psql(as('service', `insert into public.client_rights_requests (member_id, request_type, consent_type, status)
    values ('${CLIENT}','consent_withdrawal','deidentified_synopsis_sharing','acknowledged');`))
  const { n } = await countFor(PT)
  await psql(as('service', `delete from public.client_rights_requests where member_id = '${CLIENT}';`))
  return { ok: n === 0, detail: `${n} pack(s) readable with a purpose withdrawal on file` }
})

await check('a withdrawal naming an UNRELATED purpose does not block', '2', async () => {
  await psql(as('service', `insert into public.client_rights_requests (member_id, request_type, consent_type, status)
    values ('${CLIENT}','consent_withdrawal','marketing','new');`))
  const { n } = await countFor(PT)
  await psql(as('service', `delete from public.client_rights_requests where member_id = '${CLIENT}';`))
  return { ok: n === 2, detail: `${n} pack(s) readable — an unrelated withdrawal must not revoke clinical access` }
})

await check('work ENDED revokes the read', '0', async () => {
  await psql(as('service', `update public.case_practitioner_work set status = 'completed' where practitioner_id = '${PT}';`))
  const { n } = await countFor(PT)
  await psql(as('service', `update public.case_practitioner_work set status = 'assigned' where practitioner_id = '${PT}';`))
  return { ok: n === 0, detail: `${n} pack(s) readable after the work item completed` }
})

await check('a Coach role ENDED revokes the Coach read', WITH_0077 ? '0' : '(n/a under 0051)', async () => {
  await psql(as('service', `update public.case_team_roles set ended_at = now() where practitioner_id = '${COACH}';`))
  const { n } = await countFor(COACH)
  await psql(as('service', `update public.case_team_roles set ended_at = null where practitioner_id = '${COACH}';`))
  return { ok: n === 0, detail: `${n} pack(s) readable after the Coach role ended` }
})

await check('NO consent row at all reads nothing — fail-closed, not open', '0', async () => {
  const { n } = await countFor(PT, OTHER_CASE)   // OTHER_CLIENT has no consent row
  const admin = await psql(as('service', `insert into public.case_practitioner_work (case_id, practitioner_id, status)
    values ('${OTHER_CASE}','${PT}','assigned');`))
  if (admin.failed) return { ok: false, detail: `could not seed: ${admin.err.slice(0, 90)}` }
  const after = await countFor(PT, OTHER_CASE)
  await psql(as('service', `delete from public.case_practitioner_work where case_id = '${OTHER_CASE}';`))
  return {
    ok: after.n === 0,
    detail: after.n === 0
      ? 'an active work item on a case with no consent row still reads nothing'
      : `${after.n} pack(s) readable with NO consent row on file (was ${n} before the work item)`,
  }
})

console.log('\n── Attribution must be earned ─────────────────────────────────────')

const packId = (await psql(as('service',
  `select id from public.practitioner_review_packs where case_id = '${CASE_T}' and pack_version = 2 limit 1;`))).rows[0]

await check('the service role cannot attribute a pack to an administrator', 'refused', async () => {
  if (!WITH_0077) return { ok: true, detail: 'skipped: the RPC arrives with 0077' }
  const r = await psql(as('service',
    `select public.generate_review_pack_entry('${packId}'::uuid, null, '{}'::text[], '{}'::text[]);`))
  // "permission denied for function" is a refusal, but NOT the one that holds
  // in Production, where service_role has EXECUTE. Only the raise counts.
  if (/permission denied for function/.test(r.err)) {
    return { ok: false, detail: 'refused by a missing GRANT — Production grants service_role EXECUTE, so this proves nothing' }
  }
  return {
    ok: r.failed && /no authenticated actor/.test(r.err),
    detail: r.failed ? r.err.split('\n')[0].slice(0, 110) : 'ACCEPTED — a service-role caller wrote an audit row',
  }
})

await check('a practitioner cannot attribute a pack to themselves', 'refused', async () => {
  if (!WITH_0077) return { ok: true, detail: 'skipped: the RPC arrives with 0077' }
  const r = await psql(as(PT,
    `select public.generate_review_pack_entry('${packId}'::uuid, null, '{}'::text[], '{}'::text[]);`))
  return {
    ok: r.failed && /not an administrator/.test(r.err),
    detail: r.failed ? r.err.split('\n')[0].slice(0, 110) : 'ACCEPTED — a practitioner wrote an audit row',
  }
})

await check('an administrator writes the audit row, attributed to themselves', 'actor = auth.uid()', async () => {
  if (!WITH_0077) return { ok: true, detail: 'skipped: the RPC arrives with 0077' }
  const r = await psql(as(ADMIN,
    `select public.generate_review_pack_entry('${packId}'::uuid, null, '{a}'::text[], '{b}'::text[]);`))
  if (r.failed) return { ok: false, detail: r.err.slice(0, 110) }
  const who = await psql(as('service',
    `select generated_by_user::text from public.review_pack_audit where pack_id = '${packId}';`))
  return { ok: who.rows[0] === ADMIN, detail: `generated_by_user = ${who.rows[0]}` }
})

await check('the RPC refuses a pack id that does not exist', 'refused', async () => {
  if (!WITH_0077) return { ok: true, detail: 'skipped: the RPC arrives with 0077' }
  const r = await psql(as(ADMIN,
    `select public.generate_review_pack_entry('00000000-0000-4000-8000-00000000dead'::uuid, null, '{}'::text[], '{}'::text[]);`))
  return { ok: r.failed && /does not exist/.test(r.err), detail: r.failed ? r.err.split('\n')[0].slice(0, 100) : 'ACCEPTED' }
})

await check('and holds EXECUTE while doing so — the scenario above is not a missing grant', 'service_role has EXECUTE', async () => {
  if (!WITH_0077) return { ok: true, detail: 'skipped: the RPC arrives with 0077' }
  const r = await psql(`select has_function_privilege('service_role',
    'public.generate_review_pack_entry(uuid, uuid, text[], text[])', 'EXECUTE');`)
  return { ok: r.rows[0] === 't', detail: `has_function_privilege(service_role) = ${r.rows[0]}` }
})

console.log('\n── Versioning and staleness ───────────────────────────────────────')

await check('a clinical and a non-clinical pack coexist at the same version', WITH_0077 ? '2 rows at v1' : '(n/a)', async () => {
  if (!WITH_0077) return { ok: true, detail: 'skipped: audience scope arrives with 0077' }
  const r = await psql(as('service',
    `select count(*) from public.practitioner_review_packs where case_id = '${CASE_T}' and pack_version = 1;`))
  return { ok: Number(r.rows[0]) === 2, detail: `${r.rows[0]} row(s) at v1 — one per audience` }
})

await check('two clinical packs cannot share a version', 'refused', async () => {
  const r = await psql(as('service', `insert into public.practitioner_review_packs
    (case_id, pseudonym, pack, pack_version${scope}) values ('${CASE_T}','NI-AAAAAA','{"dup":1}'::jsonb, 2${scopeC});`))
  return { ok: r.failed && /duplicate key|unique/i.test(r.err), detail: r.failed ? 'refused by the unique key' : 'ACCEPTED — a version was overwritten' }
})

await check('the pack carries a staleness marker', WITH_0077 ? 'columns present' : '(n/a)', async () => {
  if (!WITH_0077) return { ok: true, detail: 'skipped: staleness arrives with 0077' }
  const r = await psql(as('service', `update public.practitioner_review_packs
      set source_latest_at = '2026-12-01T00:00:00Z', source_item_count = 7
      where case_id = '${CASE_T}' and pack_version = 2 and audience_scope = 'clinical'
      returning source_item_count;`))
  return { ok: r.rows.includes('7'), detail: r.failed ? r.err.slice(0, 90) : `source_item_count = ${r.rows[0]}` }
})

console.log('\n── The admin surface still works ──────────────────────────────────')

await check('an administrator still reads every pack regardless of consent', 'all', async () => {
  await psql(as('service', `update public.consent_records set withdrawn_at = now()
    where profile_id = '${CLIENT}' and consent_type = 'deidentified_synopsis_sharing';`))
  const { n } = await countFor(ADMIN)
  await psql(as('service', `update public.consent_records set withdrawn_at = null
    where profile_id = '${CLIENT}' and consent_type = 'deidentified_synopsis_sharing';`))
  const expected = WITH_0077 ? 3 : 2
  return {
    ok: n === expected,
    detail: `admin sees ${n} pack(s) with consent withdrawn — NI must still be able to answer a subject access request`,
  }
})

// ── Verdict ─────────────────────────────────────────────────────────────────
console.log('\n' + '─'.repeat(70))
console.log(`${pass}/${pass + fail} checks passed${fail ? ` — ${fail} FAILED` : ''}`)
if (fail) {
  console.log('\nFailures:')
  for (const r of results.filter((x) => !x.ok)) console.log(`  • ${r.name}: ${r.detail}`)
}
process.exit(fail ? 1 : 0)
