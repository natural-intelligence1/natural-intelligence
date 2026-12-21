/*
 * Migration 0084, proved against the migration file itself on PGlite.
 *
 * The shim below creates only what 0084 touches, with the same shapes
 * Production has: the three API roles, auth.uid()/auth.role(), the two tables
 * and their pre-0084 policies, and stub functions with the exact signatures the
 * revokes name. If a signature drifts, the revoke fails to parse and the test
 * fails — which is the point of applying the real file rather than a paraphrase.
 *
 * Every refusal is paired with the authorised call that must still work, so a
 * migration that simply locked everyone out could not pass.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const MIGRATION = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../supabase/migrations/0084_anon_holds_no_clinical_execute.sql',
)

let db: PGlite

/** Run as a PostgREST role would, with that role's jwt claim. */
async function asRole(role: 'anon' | 'authenticated', sql: string, uid?: string) {
  await db.exec('begin')
  await db.exec(
    `set local role ${role};
     set local request.jwt.claims = '${JSON.stringify({
       role,
       ...(uid ? { sub: uid } : {}),
     })}';`,
  )
  try {
    const r = await db.query(sql)
    await db.exec('commit')
    return r
  } catch (e) {
    await db.exec('rollback')
    throw e
  }
}

async function refusal(role: 'anon' | 'authenticated', sql: string, uid?: string) {
  try {
    await asRole(role, sql, uid)
    return null
  } catch (e) {
    return (e as Error).message
  }
}

beforeAll(async () => {
  db = new PGlite()

  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;

    create schema if not exists auth;
    create or replace function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(current_setting('request.jwt.claims', true), '{}')::jsonb
    $$;
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(auth.jwt() ->> 'sub', '')::uuid
    $$;
    create or replace function auth.role() returns text language sql stable as $$
      select auth.jwt() ->> 'role'
    $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on all functions in schema auth to anon, authenticated, service_role;

    -- Supabase grants new public objects to the API roles by default. Recreating
    -- that is what makes the revokes in 0084 revoke something real.
    alter default privileges in schema public
      grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public
      grant execute on functions to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;

    create type content_status as enum ('draft', 'published', 'archived');

    create table public.posts (
      id uuid primary key default gen_random_uuid(),
      status content_status not null default 'draft'
    );
    create table public.post_likes (
      id uuid primary key default gen_random_uuid(),
      post_id uuid not null references public.posts(id),
      profile_id uuid not null,
      created_at timestamptz not null default now()
    );
    create table public.practitioner_agreements (
      id uuid primary key default gen_random_uuid(),
      category text not null,
      version int not null,
      title text not null,
      body text not null,
      is_current boolean not null default true,
      created_at timestamptz not null default now()
    );

    alter table public.posts enable row level security;
    alter table public.post_likes enable row level security;
    alter table public.practitioner_agreements enable row level security;

    create policy "Anyone can read published posts" on public.posts
      for select using (status = 'published'::content_status);

    -- The two policies 0084 replaces, exactly as Production holds them.
    create policy "Anyone can view post likes" on public.post_likes
      for select using (true);
    create policy "Public read agreement versions" on public.practitioner_agreements
      for select to anon using (true);

    -- Stubs carrying the exact signatures the revokes name.
    create function public.complete_practitioner_work(
      p_work_id uuid, p_decision text, p_notes text, p_recommendation text
    ) returns uuid language sql security definer as $$ select p_work_id $$;

    create function public.set_clinical_notes_on_sex(p_user_id uuid, p_notes text)
      returns void language plpgsql security definer as $$ begin end $$;

    create function public.lock_case(p_case_id uuid)
      returns void language plpgsql as $$ begin end $$;

    -- An identity helper of the kind 0084 deliberately leaves alone.
    create function public.is_admin() returns boolean
      language sql security definer as $$ select false $$;
  `)

  await db.exec(`
    insert into public.posts (id, status) values
      ('11111111-1111-1111-1111-111111111111', 'published'),
      ('22222222-2222-2222-2222-222222222222', 'draft');
    insert into public.post_likes (post_id, profile_id) values
      ('11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333'),
      ('22222222-2222-2222-2222-222222222222', '44444444-4444-4444-4444-444444444444');
    insert into public.practitioner_agreements (category, version, title, body)
      values ('lead', 1, 'Lead Practitioner Agreement', 'Remuneration: redacted.');
  `)
})

afterAll(async () => { await db?.close() })

describe('before 0084 — the doors this migration closes were open', () => {
  it('anon could execute both clinical functions and read everything', async () => {
    expect(
      await db.query(`select has_function_privilege('anon',
        'public.complete_practitioner_work(uuid,text,text,text)', 'EXECUTE') as x`),
    ).toMatchObject({ rows: [{ x: true }] })

    const agreements = await asRole('anon', 'select body from public.practitioner_agreements')
    expect(agreements.rows).toHaveLength(1)

    const likes = await asRole('anon', 'select profile_id from public.post_likes')
    expect(likes.rows, 'a like on a DRAFT post was visible to anon').toHaveLength(2)
  })
})

describe('after 0084', () => {
  beforeAll(async () => {
    await db.exec(readFileSync(MIGRATION, 'utf8'))
  })

  it('anon holds no EXECUTE on the three callable functions', async () => {
    const r = await db.query(`
      select
        has_function_privilege('anon','public.complete_practitioner_work(uuid,text,text,text)','EXECUTE') as work,
        has_function_privilege('anon','public.set_clinical_notes_on_sex(uuid,text)','EXECUTE') as notes,
        has_function_privilege('anon','public.lock_case(uuid)','EXECUTE') as lock
    `)
    expect(r.rows[0]).toEqual({ work: false, notes: false, lock: false })
  })

  it('a signed-in caller keeps them — this is least privilege, not a lockout', async () => {
    const r = await db.query(`
      select
        has_function_privilege('authenticated','public.complete_practitioner_work(uuid,text,text,text)','EXECUTE') as work,
        has_function_privilege('authenticated','public.set_clinical_notes_on_sex(uuid,text)','EXECUTE') as notes,
        has_function_privilege('service_role','public.complete_practitioner_work(uuid,text,text,text)','EXECUTE') as svc
    `)
    expect(r.rows[0]).toEqual({ work: true, notes: true, svc: true })
  })

  it('leaves the RLS identity helpers executable, or policies would raise', async () => {
    const r = await db.query(
      `select has_function_privilege('anon','public.is_admin()','EXECUTE') as x`,
    )
    expect(r.rows[0]).toEqual({ x: true })
  })

  it('anon can no longer read an agreement body', async () => {
    const msg = await refusal('anon', 'select body from public.practitioner_agreements')
    // Either refused outright, or returns nothing. Both are closed; prove which.
    if (msg === null) {
      const r = await asRole('anon', 'select body from public.practitioner_agreements')
      expect(r.rows, 'anon still saw an agreement body').toHaveLength(0)
    } else {
      expect(msg).toMatch(/permission denied|policy/i)
    }
  })

  it('a signed-in user still can — the practitioner has to read what they sign', async () => {
    const r = await asRole(
      'authenticated',
      'select body from public.practitioner_agreements',
      '55555555-5555-5555-5555-555555555555',
    )
    expect(r.rows).toHaveLength(1)
  })

  it('a like on a published post stays visible', async () => {
    const r = await asRole('anon', 'select post_id from public.post_likes')
    expect(r.rows).toEqual([{ post_id: '11111111-1111-1111-1111-111111111111' }])
  })

  it('a like on an unpublished post is no longer an anonymous member roster', async () => {
    const r = await asRole('anon', `select profile_id from public.post_likes`)
    const ids = r.rows.map((x) => (x as { profile_id: string }).profile_id)
    expect(ids).not.toContain('44444444-4444-4444-4444-444444444444')
  })

  it('the same rule applies to a signed-in reader, not just anon', async () => {
    const r = await asRole(
      'authenticated',
      'select post_id from public.post_likes',
      '55555555-5555-5555-5555-555555555555',
    )
    expect(r.rows).toHaveLength(1)
  })
})
