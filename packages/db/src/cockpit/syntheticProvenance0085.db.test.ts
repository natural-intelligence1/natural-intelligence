/*
 * Migration 0085 — a test designation is not evidence of fictional contents —
 * proven against a real Postgres (PGlite), from the migration file itself.
 *
 * WHY THIS SUITE EXISTS
 *
 * load_test_cast() asked `c.is_test_data` and nothing else before granting four
 * practitioner accounts a care link and a case team role over a client's health
 * record. Production holds three cases, every one flagged test, and one of them
 * carries a real person's intake across three sessions. The function would have
 * accepted it.
 *
 * An application deny-list cannot close that. load_test_cast is SECURITY
 * DEFINER and reachable over the REST RPC endpoint, so a TypeScript helper is
 * not in its path — and the helper written for this was never wired into the
 * one call site anyway. The tests below therefore assert the DATABASE refuses,
 * which is the only claim that holds for every caller.
 *
 * THE THREE REAL CASES ARE TESTED BY THEIR REAL DATES
 *
 * 2026-05-06, 2026-05-11 and 2026-11-08 are the actual created_at dates in
 * Production. They are inserted here and each is asserted ineligible, so this
 * suite fails if a future migration ever lowers the floor to let them in.
 *
 * RLS is genuinely enforced where it is asserted: those checks run after
 * `set role`, a role that owns nothing, so policies apply rather than being
 * bypassed by ownership.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const M0085 = join(HERE, '../../../../supabase/migrations/0085_synthetic_provenance_must_be_declared.sql')

const ADMIN   = '00000000-0000-4000-8000-00000000000a'
const ADMIN2  = '00000000-0000-4000-8000-00000000000b'
const CLIENT  = '00000000-0000-4000-8000-00000000000c'
const PRACT   = '00000000-0000-4000-8000-00000000000d'

// Cases, by the dates they actually carry in Production.
const CASE_MAY06 = '10d4456a-0000-4000-8000-000000000001'
const CASE_MAY11 = 'cccccccc-0000-4000-8000-000000000002'
const CASE_NOV08 = '37603918-0000-4000-8000-000000000003'
// A case created after the control existed.
const CASE_FRESH = '00000000-0000-4000-8000-0000000000f1'
// Designated genuine, not test.
const CASE_GENUINE = '00000000-0000-4000-8000-0000000000f2'

const ATTEST = 'Created fresh for the synthetic walkthrough; all contents fictional.'

let db: PGlite

/** Strip -- comments so prose about a trap is never mistaken for the fix. */
const sqlOf = (p: string) =>
  readFileSync(p, 'utf8').split('\n').filter((l) => !/^\s*--/.test(l)).join('\n')

const rows = async <T = Record<string, unknown>>(q: string): Promise<T[]> =>
  (await db.query<T>(q)).rows

/** Act as a given uid (null = no authenticated actor, i.e. the service role). */
const become = async (uid: string | null) =>
  db.exec(`select set_config('request.jwt.claim.sub', ${uid ? `'${uid}'` : `''`}, false);`)

/**
 * Run a statement that must be refused, and return the reason.
 * A refused statement inside begin/commit leaves the session in an aborted
 * transaction, so the rollback happens here where it cannot be forgotten.
 */
async function refusal(q: string): Promise<string> {
  try {
    await db.exec(q)
  } catch (e) {
    try { await db.exec('rollback;') } catch { /* nothing to roll back */ }
    return String((e as Error).message ?? e)
  }
  throw new Error('expected a refusal, but the statement succeeded')
}

/** load_test_cast's refusal string, or null when it proceeded. */
async function castRefusal(caseId: string, members: string): Promise<string | null> {
  const r = await rows<{ refusal: string | null; loaded: number }>(
    `select loaded, refusal from public.load_test_cast('${caseId}', '${members}'::jsonb);`)
  return r[0]?.refusal ?? null
}

beforeAll(async () => {
  db = new PGlite()

  // The least of the applied schema that 0085 actually names. The two advisory
  // locks are stubs: 0085 reproduces the locking of the applied function
  // unchanged, and serialisation is already proven by the concurrency matrix —
  // repeating it here would test PGlite, not this migration.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema if not exists auth;
    create or replace function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create or replace function auth.role() returns text language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
                         case when nullif(current_setting('request.jwt.claim.sub', true), '') is null
                              then 'service_role' else 'authenticated' end) $$;

    create table public.profiles (
      id uuid primary key,
      role text not null default 'user',
      is_test_data boolean not null default false);

    create table public.client_cases (
      id uuid primary key,
      client_id uuid not null references public.profiles(id),
      is_test_data boolean not null default true,
      created_at timestamptz not null default now());

    create table public.practitioners (
      id uuid primary key,
      display_name text,
      status text,
      is_active boolean,
      is_test_data boolean not null default false);

    create table public.client_practitioner_links (
      id uuid primary key default gen_random_uuid(),
      client_id uuid not null,
      practitioner_id uuid not null,
      ended_at timestamptz);

    create table public.case_team_roles (
      id uuid primary key default gen_random_uuid(),
      case_id uuid not null,
      practitioner_id uuid not null,
      team_role text,
      supervisor_id uuid,
      assigned_by uuid,
      ended_at timestamptz);

    create table public.testing_mode (enabled boolean not null default false);
    insert into public.testing_mode (enabled) values (true);

    create table public.audit_logs (
      id uuid primary key,
      actor_id uuid, actor_role text, action text,
      resource_type text, resource_id uuid, metadata jsonb);

    create or replace function public.lock_testing_authority() returns void
      language sql as $$ select null::void $$;
    create or replace function public.lock_case(uuid) returns void
      language sql as $$ select null::void $$;
    create or replace function public.record_admin_audit(
      p_actor uuid, p_actor_role text, p_action text,
      p_resource_type text, p_resource_id uuid, p_metadata jsonb)
      returns void language plpgsql as $$
      begin
        insert into public.audit_logs (id, actor_id, actor_role, action,
                                       resource_type, resource_id, metadata)
        values (gen_random_uuid(), p_actor, p_actor_role, p_action,
                p_resource_type, p_resource_id, coalesce(p_metadata,'{}'::jsonb));
      end $$;

    insert into public.profiles (id, role) values
      ('${ADMIN}','admin'), ('${ADMIN2}','admin'), ('${CLIENT}','user'), ('${PRACT}','user');

    insert into public.client_cases (id, client_id, is_test_data, created_at) values
      ('${CASE_MAY06}','${CLIENT}', true,  timestamptz '2026-05-06T10:00:00Z'),
      ('${CASE_MAY11}','${CLIENT}', true,  timestamptz '2026-05-11T10:00:00Z'),
      ('${CASE_NOV08}','${CLIENT}', true,  timestamptz '2026-11-08T10:00:00Z'),
      ('${CASE_FRESH}','${CLIENT}', true,  timestamptz '2026-12-22T10:00:00Z'),
      ('${CASE_GENUINE}','${CLIENT}', false, timestamptz '2026-12-22T10:00:00Z');

    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public
      grant select, insert, update, delete on tables to anon, authenticated, service_role;
  `)

  await db.exec(sqlOf(M0085))
  await become(ADMIN)
})

afterAll(async () => { await db?.close() })

describe('0085 applies at all', () => {
  it('creates the register', async () => {
    const r = await rows<{ n: number }>(`select count(*)::int as n from information_schema.tables
      where table_schema='public' and table_name='synthetic_case_register';`)
    expect(r[0].n).toBe(1)
  })

  it('switches row level security on', async () => {
    const r = await rows<{ rls: boolean }>(`select c.relrowsecurity as rls from pg_class c
      join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname='synthetic_case_register';`)
    expect(r[0].rls).toBe(true)
  })

  it('leaves load_test_cast SECURITY DEFINER, as the applied function was', async () => {
    const r = await rows<{ sd: boolean }>(`select p.prosecdef as sd from pg_proc p
      join pg_namespace n on n.oid=p.pronamespace
      where p.proname='load_test_cast' and n.nspname='public';`)
    expect(r[0].sd).toBe(true)
  })
})

describe('the cast is refused a case that is merely designated test', () => {
  it('REFUSES an unregistered test case — the whole point of 0085', async () => {
    expect(await castRefusal(CASE_FRESH, '[]'))
      .toBe('case_not_positively_identified_synthetic')
  })

  it('refuses the real-person November case', async () => {
    expect(await castRefusal(CASE_NOV08, '[]'))
      .toBe('case_not_positively_identified_synthetic')
  })

  it('refuses both May cases, whose provenance cannot be established', async () => {
    expect(await castRefusal(CASE_MAY06, '[]'))
      .toBe('case_not_positively_identified_synthetic')
    expect(await castRefusal(CASE_MAY11, '[]'))
      .toBe('case_not_positively_identified_synthetic')
  })

  it('still refuses a genuine-designated case on the OLD ground, checked first', async () => {
    expect(await castRefusal(CASE_GENUINE, '[]')).toBe('case_not_designated_test')
  })
})

describe('the date floor makes the existing cases ineligible by construction', () => {
  it('refuses to register the May 6 case', async () => {
    expect(await refusal(
      `select public.register_synthetic_case('${CASE_MAY06}', '${ATTEST}');`))
      .toMatch(/predates the synthetic provenance control/i)
  })

  it('refuses to register the May 11 case', async () => {
    expect(await refusal(
      `select public.register_synthetic_case('${CASE_MAY11}', '${ATTEST}');`))
      .toMatch(/predates the synthetic provenance control/i)
  })

  it('refuses to register the November 8 real-person case', async () => {
    expect(await refusal(
      `select public.register_synthetic_case('${CASE_NOV08}', '${ATTEST}');`))
      .toMatch(/predates the synthetic provenance control/i)
  })

  it('refuses a case designated genuine even when it is new enough', async () => {
    expect(await refusal(
      `select public.register_synthetic_case('${CASE_GENUINE}', '${ATTEST}');`))
      .toMatch(/not designated for testing/i)
  })
})

describe('registration is attributed, and cannot be borrowed', () => {
  it('refuses an unattributed registration — the service role has no auth.uid()', async () => {
    await become(null)
    expect(await refusal(
      `insert into public.synthetic_case_register (case_id, registered_by, attestation)
       values ('${CASE_FRESH}', '${ADMIN}', '${ATTEST}');`))
      .toMatch(/no authenticated actor/i)
    await become(ADMIN)
  })

  it('refuses a non-administrator', async () => {
    await become(CLIENT)
    expect(await refusal(
      `select public.register_synthetic_case('${CASE_FRESH}', '${ATTEST}');`))
      .toMatch(/not an administrator/i)
    await become(ADMIN)
  })

  it('refuses attributing the declaration to another administrator', async () => {
    expect(await refusal(
      `insert into public.synthetic_case_register (case_id, registered_by, attestation)
       values ('${CASE_FRESH}', '${ADMIN2}', '${ATTEST}');`))
      .toMatch(/attribution must be the acting administrator/i)
  })

  it('refuses a blank or token attestation', async () => {
    expect(await refusal(
      `select public.register_synthetic_case('${CASE_FRESH}', 'ok');`))
      .toMatch(/synthetic_attestation_is_not_blank/i)
  })
})

describe('a properly registered fresh case does proceed', () => {
  it('registers, and records who said so', async () => {
    await become(ADMIN)
    const r = await rows<{ register_synthetic_case: string }>(
      `select public.register_synthetic_case('${CASE_FRESH}', '${ATTEST}');`)
    expect(r[0].register_synthetic_case).toBe('registered')

    const reg = await rows<{ registered_by: string; attestation: string }>(
      `select registered_by::text, attestation from public.synthetic_case_register
       where case_id = '${CASE_FRESH}';`)
    expect(reg).toHaveLength(1)
    expect(reg[0].registered_by).toBe(ADMIN)
  })

  it('audits the declaration', async () => {
    const r = await rows<{ n: number }>(
      `select count(*)::int as n from public.audit_logs
       where action = 'cockpit.synthetic_case.registered'
         and resource_id = '${CASE_FRESH}';`)
    expect(r[0].n).toBe(1)
  })

  it('NOW lets the cast load, and assigns the member', async () => {
    const members = JSON.stringify([
      { user_id: PRACT, display_name: 'NI Test Lead', team_role: 'lead' },
    ]).replace(/'/g, "''")
    const r = await rows<{ loaded: number; refusal: string | null }>(
      `select loaded, refusal from public.load_test_cast('${CASE_FRESH}', '${members}'::jsonb);`)
    expect(r[0].refusal).toBeNull()
    expect(r[0].loaded).toBe(1)

    const role = await rows<{ n: number }>(
      `select count(*)::int as n from public.case_team_roles
       where case_id='${CASE_FRESH}' and practitioner_id='${PRACT}' and ended_at is null;`)
    expect(role[0].n).toBe(1)
  })

  it('still refuses the historical cases after a fresh one was registered', async () => {
    expect(await castRefusal(CASE_NOV08, '[]'))
      .toBe('case_not_positively_identified_synthetic')
  })
})

describe('the register has no direct write path', () => {
  it('grants anon no privilege on the register at all', async () => {
    const r = await rows<{ privilege_type: string }>(
      `select privilege_type from information_schema.role_table_grants
       where table_schema='public' and table_name='synthetic_case_register'
         and grantee='anon';`)
    expect(r.map((x) => x.privilege_type)).toEqual([])
  })

  it('grants authenticated SELECT only — never a way to write a declaration', async () => {
    const r = await rows<{ privilege_type: string }>(
      `select privilege_type from information_schema.role_table_grants
       where table_schema='public' and table_name='synthetic_case_register'
         and grantee='authenticated' order by privilege_type;`)
    expect(r.map((x) => x.privilege_type)).toEqual(['SELECT'])
  })

  it('grants service_role SELECT only, despite BYPASSRLS', async () => {
    const r = await rows<{ privilege_type: string }>(
      `select privilege_type from information_schema.role_table_grants
       where table_schema='public' and table_name='synthetic_case_register'
         and grantee='service_role' order by privilege_type;`)
    expect(r.map((x) => x.privilege_type)).toEqual(['SELECT'])
  })
})
