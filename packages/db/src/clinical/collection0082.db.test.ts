/*
 * Migration 0082, proved against the migration file itself on PGlite.
 *
 * The question D1 asks is narrow and easy to get wrong: can an ordinary
 * account collect clinical data just by owning the row and writing itself a
 * consent record? Every negative below is paired with the positive that must
 * survive, because a migration that refused everyone would otherwise pass.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const MIGRATION = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../supabase/migrations/0082_clinical_collection_is_not_a_consent_checkbox.sql',
)

const TEST_MEMBER    = '11111111-1111-1111-1111-111111111111'
const GENUINE_MEMBER = '22222222-2222-2222-2222-222222222222'
const NO_CONSENT     = '33333333-3333-3333-3333-333333333333'
const ADMIN          = '44444444-4444-4444-4444-444444444444'
const WITHDRAWN      = '55555555-5555-5555-5555-555555555555'

let db: PGlite

async function asUser(uid: string | null, sql: string, role = 'authenticated') {
  await db.exec('begin')
  await db.exec(
    `set local role ${role};
     set local request.jwt.claims = '${JSON.stringify({ role, ...(uid ? { sub: uid } : {}) })}';`,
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

/** Returns the refusal message, or null if the statement was ALLOWED. */
async function refused(uid: string | null, sql: string, role = 'authenticated') {
  try {
    await asUser(uid, sql, role)
    return null
  } catch (e) {
    return (e as Error).message
  }
}

const insertAnswer = (member: string, key = 'q1') =>
  `insert into public.intake_answers (member_id, question_key, value)
   values ('${member}', '${key}', 'x')`

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema if not exists auth;
    -- nullif, not coalesce alone: once the setting has been set and gone out
    -- of scope, current_setting returns an EMPTY STRING rather than null, and
    -- ''::jsonb raises "invalid input syntax for type json". Supabase's own
    -- auth.jwt() guards this; the first version of this shim did not, and the
    -- only test that runs as the table owner fell over on it.
    create or replace function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(auth.jwt() ->> 'sub','')::uuid $$;
    create or replace function auth.role() returns text language sql stable as $$
      select auth.jwt() ->> 'role' $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on all functions in schema auth to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;

    create type user_role as enum ('member','practitioner','admin');

    create table public.profiles (
      id uuid primary key, role user_role not null default 'member',
      is_test_data boolean not null default false
    );
    create table public.consent_records (
      id uuid primary key default gen_random_uuid(),
      profile_id uuid not null references public.profiles(id),
      withdrawn_at timestamptz
    );
    create table public.testing_mode (
      id boolean primary key default true,
      enabled boolean not null default false,
      new_cases_default_test boolean not null default true,
      activation_allowed boolean not null default false,
      changed_by uuid, changed_at timestamptz default now()
    );
    insert into public.testing_mode (id) values (true);

    create table public.intake_answers (
      id uuid primary key default gen_random_uuid(),
      member_id uuid not null references public.profiles(id),
      question_key text not null, value text
    );
    create table public.intake_responses (
      id uuid primary key default gen_random_uuid(),
      member_id uuid not null references public.profiles(id), payload text
    );
    create table public.intake_sessions (
      id uuid primary key default gen_random_uuid(),
      member_id uuid not null references public.profiles(id), status text
    );
    create table public.lab_reports (
      id uuid primary key default gen_random_uuid(),
      member_id uuid not null references public.profiles(id), title text
    );
    create table public.user_personalisation (
      user_id uuid primary key references public.profiles(id),
      biological_sex text, religion text,
      religious_content_preference text, clinical_notes_on_sex text,
      created_at timestamptz default now(), updated_at timestamptz default now()
    );

    create function public.lock_testing_authority() returns void
      language plpgsql as $$ begin perform pg_advisory_xact_lock(421); end $$;

    alter table public.profiles             enable row level security;
    alter table public.consent_records      enable row level security;
    alter table public.testing_mode         enable row level security;
    alter table public.intake_answers       enable row level security;
    alter table public.intake_responses     enable row level security;
    alter table public.intake_sessions      enable row level security;
    alter table public.lab_reports          enable row level security;
    alter table public.user_personalisation enable row level security;

    -- The policies exactly as Production holds them before 0082.
    create policy "Members manage own intake answers" on public.intake_answers
      for all to authenticated using (member_id = auth.uid()) with check (member_id = auth.uid());
    create policy "Members manage own intake" on public.intake_responses
      for all to authenticated using (member_id = auth.uid()) with check (member_id = auth.uid());
    create policy "Members manage own intake sessions" on public.intake_sessions
      for all to authenticated using (member_id = auth.uid()) with check (member_id = auth.uid());
    create policy "Members can insert own lab reports" on public.lab_reports
      for insert to authenticated with check (member_id = auth.uid());
    create policy "Members can update own lab reports" on public.lab_reports
      for update to authenticated using (member_id = auth.uid());
    create policy "Service role manages intake answers" on public.intake_answers
      for all to service_role using (true) with check (true);
    create policy "up_member_insert" on public.user_personalisation
      for insert to authenticated with check (user_id = auth.uid());
    create policy "up_member_update" on public.user_personalisation
      for update to authenticated using (user_id = auth.uid());
    create policy "up_member_select" on public.user_personalisation
      for select to authenticated using (user_id = auth.uid());
  `)

  await db.exec(`
    insert into public.profiles (id, role, is_test_data) values
      ('${TEST_MEMBER}',   'member', true),
      ('${GENUINE_MEMBER}','member', false),
      ('${NO_CONSENT}',    'member', false),
      ('${WITHDRAWN}',     'member', false),
      ('${ADMIN}',         'admin',  false);
    insert into public.consent_records (profile_id, withdrawn_at) values
      ('${TEST_MEMBER}',    null),
      ('${GENUINE_MEMBER}', null),
      ('${ADMIN}',          null),
      ('${WITHDRAWN}',      now());
    insert into public.user_personalisation (user_id) values ('${GENUINE_MEMBER}');
  `)
})

afterAll(async () => { await db?.close() })

describe('before 0082 — the defect D1 reported', () => {
  it('an ordinary account writes clinical data on ownership alone', async () => {
    expect(await refused(GENUINE_MEMBER, insertAnswer(GENUINE_MEMBER, 'before'))).toBeNull()
  })

  it('and a member can write a practitioner-only clinical note', async () => {
    expect(
      await refused(
        GENUINE_MEMBER,
        `update public.user_personalisation set clinical_notes_on_sex = 'mine now'
         where user_id = '${GENUINE_MEMBER}'`,
      ),
    ).toBeNull()
  })
})

describe('after 0082', () => {
  beforeAll(async () => {
    await db.exec(readFileSync(MIGRATION, 'utf8'))
  })

  // ─── the core requirement ────────────────────────────────────────────────

  it('a genuine account with consent is REFUSED while collection is off', async () => {
    const msg = await refused(GENUINE_MEMBER, insertAnswer(GENUINE_MEMBER, 'core'))
    expect(msg, 'a genuine account still collected clinical data').not.toBeNull()
    expect(msg).toMatch(/policy|permission denied/i)
  })

  it('writing yourself a consent record does not open the gate', async () => {
    await db.exec(`insert into public.consent_records (profile_id) values ('${NO_CONSENT}')`)
    const msg = await refused(NO_CONSENT, insertAnswer(NO_CONSENT, 'self-consent'))
    expect(msg, 'a consent row was treated as authority to collect').not.toBeNull()
  })

  it('refuses across every clinical write surface, not just answers', async () => {
    for (const sql of [
      `insert into public.intake_responses (member_id, payload) values ('${GENUINE_MEMBER}','x')`,
      `insert into public.intake_sessions (member_id, status) values ('${GENUINE_MEMBER}','open')`,
      `insert into public.lab_reports (member_id, title) values ('${GENUINE_MEMBER}','x')`,
    ]) {
      expect(await refused(GENUINE_MEMBER, sql), sql).not.toBeNull()
    }
  })

  // ─── what must still work ────────────────────────────────────────────────

  it('a designated TEST identity still collects — walkthroughs are untouched', async () => {
    expect(await refused(TEST_MEMBER, insertAnswer(TEST_MEMBER, 'synthetic'))).toBeNull()
  })

  it('the service role is unaffected — it is an authorised pathway', async () => {
    expect(
      await refused(null, insertAnswer(GENUINE_MEMBER, 'via-service'), 'service_role'),
    ).toBeNull()
  })

  it('reading your own clinical record never depends on the switch', async () => {
    const r = await asUser(
      GENUINE_MEMBER,
      `select count(*)::int as n from public.intake_answers where member_id = '${GENUINE_MEMBER}'`,
    )
    expect((r.rows[0] as { n: number }).n).toBeGreaterThan(0)
  })

  it('erasing your own clinical record never depends on the switch', async () => {
    expect(
      await refused(
        GENUINE_MEMBER,
        `delete from public.intake_answers
         where member_id = '${GENUINE_MEMBER}' and question_key = 'before'`,
      ),
      'a person was blocked from erasing their own health data',
    ).toBeNull()
  })

  // ─── the other conditions ────────────────────────────────────────────────

  it('withdrawn consent closes the gate', async () => {
    await db.exec(`update public.testing_mode set genuine_collection_allowed = true`)
    expect(await refused(WITHDRAWN, insertAnswer(WITHDRAWN, 'withdrawn'))).not.toBeNull()
    await db.exec(`update public.testing_mode set genuine_collection_allowed = false`)
  })

  it('you cannot collect against someone else, switch on or off', async () => {
    await db.exec(`update public.testing_mode set genuine_collection_allowed = true`)
    expect(await refused(GENUINE_MEMBER, insertAnswer(TEST_MEMBER, 'not-mine'))).not.toBeNull()
    await db.exec(`update public.testing_mode set genuine_collection_allowed = false`)
  })

  it('an unauthenticated caller collects nothing', async () => {
    expect(await refused(null, insertAnswer(GENUINE_MEMBER, 'anon'))).not.toBeNull()
  })

  // ─── the switch opens it, which is what makes it a gate and not a wall ───

  it('with collection ON, a consented genuine account may collect', async () => {
    await db.exec(`update public.testing_mode set genuine_collection_allowed = true`)
    expect(await refused(GENUINE_MEMBER, insertAnswer(GENUINE_MEMBER, 'switched-on'))).toBeNull()
    await db.exec(`update public.testing_mode set genuine_collection_allowed = false`)
  })

  // ─── the switch itself ───────────────────────────────────────────────────

  it('an administrator may turn it on, and the actor is recorded', async () => {
    const r = await asUser(ADMIN, `select * from public.set_genuine_collection(true)`)
    expect(r.rows[0]).toMatchObject({
      genuine_collection_allowed: true,
      changed_by: ADMIN,
      refusal: null,
    })
    await asUser(ADMIN, `select * from public.set_genuine_collection(false)`)
  })

  it('an ordinary member cannot', async () => {
    const r = await asUser(GENUINE_MEMBER, `select * from public.set_genuine_collection(true)`)
    expect(r.rows[0]).toMatchObject({ refusal: 'not_an_administrator' })
  })

  it('and an unauthenticated caller cannot name themselves', async () => {
    const r = await asUser(null, `select * from public.set_genuine_collection(true)`)
    expect(r.rows[0]).toMatchObject({ refusal: 'no_authenticated_actor' })
  })

  it('anon holds no EXECUTE on the switch or the condition', async () => {
    const r = await db.query(`
      select has_function_privilege('anon','public.set_genuine_collection(boolean)','EXECUTE') as s,
             has_function_privilege('anon','public.may_collect_clinical_data(uuid)','EXECUTE') as c
    `)
    expect(r.rows[0]).toEqual({ s: false, c: false })
  })

  // ─── the practitioner's column ───────────────────────────────────────────

  it('a member can no longer write their own clinical note', async () => {
    const msg = await refused(
      GENUINE_MEMBER,
      `update public.user_personalisation set clinical_notes_on_sex = 'mine again'
       where user_id = '${GENUINE_MEMBER}'`,
    )
    expect(msg).toMatch(/practitioner/i)
  })

  it('but keeps the rest of their own personalisation', async () => {
    expect(
      await refused(
        GENUINE_MEMBER,
        `update public.user_personalisation set religious_content_preference = 'none'
         where user_id = '${GENUINE_MEMBER}'`,
      ),
      'a member was locked out of their own non-clinical settings',
    ).toBeNull()
  })

  it('the practitioner pathway still writes the column', async () => {
    await db.exec(
      `update public.user_personalisation set clinical_notes_on_sex = 'by the owner'
       where user_id = '${GENUINE_MEMBER}'`,
    )
    const r = await db.query(
      `select clinical_notes_on_sex as n from public.user_personalisation
       where user_id = '${GENUINE_MEMBER}'`,
    )
    expect((r.rows[0] as { n: string }).n).toBe('by the owner')
  })
})
