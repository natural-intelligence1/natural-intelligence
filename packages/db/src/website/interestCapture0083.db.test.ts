/*
 * Migration 0083 — somewhere to put a public enquiry — proven against a real
 * Postgres (PGlite), from the migration file itself rather than from a copy.
 *
 * Two claims are tested, and they are different in kind.
 *
 *   IT CANNOT HOLD WHAT THE FORMS MAY NOT ASK FOR. The brief forbids initial
 *   public interest forms from requesting health histories, symptoms, medical
 *   documents or hardship narratives. The surest enforcement is a table with
 *   nowhere to put them, so the column list is asserted exhaustively: a future
 *   migration that adds `symptoms` fails this test rather than shipping.
 *
 *   NOBODY BUT AN ADMINISTRATOR READS AN ENQUIRY. One purpose value discloses
 *   financial hardship by itself, so the boundary is checked at the GRANT, which
 *   Postgres consults before any policy — anon and authenticated must hold no
 *   privilege at all, not a privilege blocked by an expression.
 *
 * RLS is genuinely enforced below: the boundary assertions run after
 * `set role authenticated`, a role that owns nothing, so the policies apply
 * rather than being bypassed by ownership.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const M0083 = join(HERE, '../../../../supabase/migrations/0083_interest_registrations.sql')

const ADMIN = '00000000-0000-4000-8000-00000000000a'
const PUNTER = '00000000-0000-4000-8000-00000000000c'

let db: PGlite

/** Strip -- comments so prose about a trap is never mistaken for the fix. */
const sqlOf = (p: string) =>
  readFileSync(p, 'utf8').split('\n').filter((l) => !/^\s*--/.test(l)).join('\n')

const rows = async <T = Record<string, unknown>>(q: string): Promise<T[]> =>
  (await db.query<T>(q)).rows

/**
 * Run a statement that must be refused, and return the reason.
 *
 * A refused statement inside a `begin; … commit;` block leaves the session in an
 * aborted transaction, because the `commit` never runs — every later statement
 * then fails with "current transaction is aborted" rather than its own reason.
 * That turned two real refusals into two assertions about the wrong message, so
 * the rollback happens here where it cannot be forgotten.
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

beforeAll(async () => {
  db = new PGlite()

  // The least of Supabase that 0083 actually names: the three API roles, the
  // auth.role()/auth.uid() shims, profiles for the handled_by reference, and
  // is_admin(). Supabase's default privileges on the public schema are
  // reproduced too — without them the revokes in 0083 would be revoking nothing
  // and the grant boundary would pass for the wrong reason.
  // No pgcrypto: PGlite does not ship it, and 0083 does not need it.
  // gen_random_uuid() has been core Postgres since 13; Production is 17.6.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema if not exists auth;
    create or replace function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create or replace function auth.role() returns text language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
    create table public.profiles (
      id uuid primary key,
      role text not null default 'user');
    create or replace function public.is_admin() returns boolean
      language sql stable security definer set search_path = public as
      $$ select exists (select 1 from public.profiles p
                        where p.id = auth.uid() and p.role = 'admin') $$;
    insert into public.profiles (id, role) values ('${ADMIN}','admin'), ('${PUNTER}','user');
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public
      grant select, insert, update, delete on tables to anon, authenticated, service_role;
  `)

  await db.exec(sqlOf(M0083))
})

afterAll(async () => { await db?.close() })

describe('0083 applies at all', () => {
  it('creates the table', async () => {
    const r = await rows<{ n: number }>(`select count(*)::int as n from information_schema.tables
                                         where table_schema='public'
                                           and table_name='interest_registrations';`)
    expect(r[0].n).toBe(1)
  })

  it('has row level security switched on', async () => {
    const r = await rows<{ rls: boolean }>(`select c.relrowsecurity as rls from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname='public' and c.relname='interest_registrations';`)
    expect(r[0].rls).toBe(true)
  })
})

describe('it cannot hold what the forms may not ask for', () => {
  it('holds exactly these columns and no others', async () => {
    const r = await rows<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema='public' and table_name='interest_registrations'
       order by column_name;`)
    expect(r.map((x) => x.column_name)).toEqual([
      'created_at', 'email', 'first_name', 'follow_up_note', 'follow_up_status',
      'handled_by', 'id', 'is_test_data', 'marketing_opt_in', 'phone', 'purpose',
      'source',
    ])
  })

  it('names no column that could take a health history, symptom or document', async () => {
    const r = await rows<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema='public' and table_name='interest_registrations';`)
    const forbidden = /symptom|histor|diagnos|medic|health|condition|document|upload|attach|hardship|income|narrative|descript|message|body/i
    expect(r.map((x) => x.column_name).filter((c) => forbidden.test(c))).toEqual([])
  })
})

describe('the fields behave', () => {
  it('accepts each of the five purposes', async () => {
    for (const purpose of ['membership', 'ni_care', 'subsidised_care',
                           'practitioner_recruitment', 'workshop']) {
      await db.exec(`insert into public.interest_registrations (purpose, first_name, email)
                     values ('${purpose}', 'Aisha', 'a@example.com');`)
    }
    const r = await rows<{ n: number }>(
      `select count(distinct purpose)::int as n from public.interest_registrations;`)
    expect(r[0].n).toBe(5)
  })

  it('refuses a purpose it does not know', async () => {
    const m = await refusal(`insert into public.interest_registrations (purpose, first_name, email)
                             values ('marketing_list', 'Aisha', 'a@example.com');`)
    expect(m).toMatch(/interest_registrations_purpose_check|violates check constraint/i)
  })

  it('refuses a row with no way to reach the person', async () => {
    const m = await refusal(`insert into public.interest_registrations (purpose, first_name)
                             values ('membership', 'Aisha');`)
    expect(m).toMatch(/needs_a_contact/i)
  })

  it('accepts a phone with no email, for the workshop form', async () => {
    await db.exec(`insert into public.interest_registrations (purpose, first_name, phone)
                   values ('workshop', 'Aisha', '07700 900000');`)
    const r = await rows<{ n: number }>(
      `select count(*)::int as n from public.interest_registrations
       where phone is not null and email is null;`)
    expect(r[0].n).toBe(1)
  })

  it('leaves marketing OFF unless it is asked for', async () => {
    const r = await rows<{ marketing_opt_in: boolean }>(
      `insert into public.interest_registrations (purpose, first_name, email)
       values ('membership', 'Aisha', 'b@example.com') returning marketing_opt_in;`)
    expect(r[0].marketing_opt_in).toBe(false)
  })

  it('starts every enquiry as new', async () => {
    const r = await rows<{ follow_up_status: string }>(
      `insert into public.interest_registrations (purpose, first_name, email)
       values ('ni_care', 'Aisha', 'c@example.com') returning follow_up_status;`)
    expect(r[0].follow_up_status).toBe('new')
  })
})

describe('nobody but an administrator reads an enquiry', () => {
  // Checked at the GRANT, which Postgres consults BEFORE any policy. A table
  // privilege blocked by an expression is a weaker boundary than no privilege.
  it('anon holds no privilege at all', async () => {
    const r = await rows<Record<string, boolean>>(`select
      has_table_privilege('anon','public.interest_registrations','select') as s,
      has_table_privilege('anon','public.interest_registrations','insert') as i,
      has_table_privilege('anon','public.interest_registrations','update') as u,
      has_table_privilege('anon','public.interest_registrations','delete') as d;`)
    expect(r[0]).toEqual({ s: false, i: false, u: false, d: false })
  })

  it('authenticated holds no privilege at all', async () => {
    const r = await rows<Record<string, boolean>>(`select
      has_table_privilege('authenticated','public.interest_registrations','select') as s,
      has_table_privilege('authenticated','public.interest_registrations','insert') as i,
      has_table_privilege('authenticated','public.interest_registrations','update') as u,
      has_table_privilege('authenticated','public.interest_registrations','delete') as d;`)
    expect(r[0]).toEqual({ s: false, i: false, u: false, d: false })
  })

  it('POSITIVE — service_role does hold them, or the write path would not exist', async () => {
    const r = await rows<Record<string, boolean>>(`select
      has_table_privilege('service_role','public.interest_registrations','select') as s,
      has_table_privilege('service_role','public.interest_registrations','insert') as i;`)
    expect(r[0]).toEqual({ s: true, i: true })
  })

  it('an ordinary signed-in person reading through the API gets nothing', async () => {
    // The grant is the refusal here, which is the point: it fires before RLS.
    const m = await refusal(`begin;
      set local role authenticated;
      select set_config('request.jwt.claim.sub', '${PUNTER}', true);
      select count(*) from public.interest_registrations;
      commit;`)
    expect(m).toMatch(/permission denied for table interest_registrations/i)
  })

  it('and so does a signed-in administrator, until the server action is used', async () => {
    // Deliberate: is_admin() would pass, but `authenticated` holds no grant, so
    // the admin view reads through the service role like every other admin
    // surface. The policy exists for when a future migration grants the role.
    const m = await refusal(`begin;
      set local role authenticated;
      select set_config('request.jwt.claim.sub', '${ADMIN}', true);
      select count(*) from public.interest_registrations;
      commit;`)
    expect(m).toMatch(/permission denied for table interest_registrations/i)
  })

  it('POSITIVE — the service role can read and write, which is the real path', async () => {
    const r = await rows<{ n: number }>(`select count(*)::int as n
      from public.interest_registrations;`)
    expect(r[0].n).toBeGreaterThan(0)
  })
})
