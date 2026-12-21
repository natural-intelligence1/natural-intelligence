/*
 * Migration 0082 (revised), proved against the migration file itself on PGlite.
 *
 * The Commercial Launch Acceleration Directive of 17 December 2026 §2 held the
 * first candidate over two defects, and both have their own test here:
 *
 *   · a test designation was treated as proof the data was synthetic
 *   · turning genuine collection on would have authorised every registered
 *     account that held a consent row
 *
 * Every refusal below is paired with the positive that must survive, because a
 * migration that refused everybody would otherwise pass this file.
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

const TEST_MEMBER   = '11111111-1111-1111-1111-111111111111' // designated test
const PILOT         = '22222222-2222-2222-2222-222222222222' // genuine, eligible
const ORDINARY      = '33333333-3333-3333-3333-333333333333' // genuine, NOT eligible
const ADMIN         = '44444444-4444-4444-4444-444444444444'
const WITHDRAWN     = '55555555-5555-5555-5555-555555555555' // consent withdrawn
const BOTH_FLAGS    = '66666666-6666-6666-6666-666666666666' // test AND eligible
const PRACTITIONER  = '77777777-7777-7777-7777-777777777777' // holds work on PILOT's case
const OTHER_PRAC    = '88888888-8888-8888-8888-888888888888' // a practitioner, not on that case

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

const uploadLabPdf = (uid: string, file = 'a.pdf') =>
  `insert into storage.objects (bucket_id, name, owner)
   values ('lab-reports', '${uid}/${file}', '${uid}')`

/** Set the two activation controls directly, as the table owner. */
const setSwitches = (testing: boolean, genuine: boolean) =>
  db.exec(`update public.testing_mode
              set enabled = ${testing}, genuine_collection_allowed = ${genuine}`)

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    -- Supabase's service_role carries BYPASSRLS. Without it here, a service-role
    -- UPDATE matches zero rows and raises nothing, so a test asserting refusal
    -- would pass for the wrong reason and never reach the guard it is aiming at.
    alter role service_role bypassrls;
    create schema if not exists auth;
    create schema if not exists storage;

    -- nullif, not coalesce alone: once the setting has been set and gone out of
    -- scope, current_setting returns an EMPTY STRING rather than null, and
    -- ''::jsonb raises. Supabase's own auth.jwt() guards this.
    create or replace function auth.jwt() returns jsonb language sql stable as $DQ$
      select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $DQ$;
    create or replace function auth.uid() returns uuid language sql stable as $DQ$
      select nullif(auth.jwt() ->> 'sub','')::uuid $DQ$;
    create or replace function auth.role() returns text language sql stable as $DQ$
      select auth.jwt() ->> 'role' $DQ$;
    grant usage on schema auth, storage to anon, authenticated, service_role;
    grant execute on all functions in schema auth to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;

    create type user_role as enum ('member','practitioner','admin');

    create table public.profiles (
      id uuid primary key,
      role user_role not null default 'member',
      is_test_data boolean not null default false,
      updated_at timestamptz default now()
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
      religious_content_preference text, clinical_notes_on_sex text
    );

    -- The care spine, enough of it for the practitioner's authority to be real.
    create table public.client_cases (
      id uuid primary key default gen_random_uuid(),
      client_id uuid not null references public.profiles(id)
    );
    create table public.case_practitioner_work (
      id uuid primary key default gen_random_uuid(),
      case_id uuid not null references public.client_cases(id),
      practitioner_id uuid not null references public.profiles(id)
    );

    -- The storage surface, enough of it to evaluate the real policy.
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text not null, name text not null, owner uuid
    );
    create or replace function storage.foldername(p text) returns text[]
      language sql immutable as $DQ$ select string_to_array(p, '/') $DQ$;
    alter table storage.objects enable row level security;
    grant all on storage.objects to anon, authenticated, service_role;

    -- Production reads admin-ness through a SECURITY DEFINER function, and that
    -- is not a stylistic choice: an inline "select from profiles" inside a
    -- policy ON profiles recurses, and Postgres refuses it outright. The first
    -- version of this shim inlined it and the whole suite died on
    -- "infinite recursion detected in policy for relation profiles".
    create or replace function public.is_admin() returns boolean
      language sql stable security definer set search_path to 'public' as $DQ$
        select exists (select 1 from public.profiles p
                       where p.id = auth.uid() and p.role = 'admin') $DQ$;

    create function public.lock_testing_authority() returns void
      language plpgsql as $DQ$ begin perform pg_advisory_xact_lock(421); end $DQ$;

    -- The audit sink, so the guard's record can be asserted rather than assumed.
    create table public.admin_audit (
      id uuid primary key default gen_random_uuid(),
      actor uuid, actor_role text, action text, subject_table text,
      subject_id uuid, detail jsonb, at timestamptz default now()
    );
    create or replace function public.record_admin_audit(
      p_actor uuid, p_role text, p_action text, p_table text,
      p_subject uuid, p_detail jsonb
    ) returns void language sql security definer set search_path to 'public' as $DQ$
      insert into public.admin_audit (actor, actor_role, action, subject_table, subject_id, detail)
      values (p_actor, p_role, p_action, p_table, p_subject, p_detail);
    $DQ$;

    -- Production's clinical-notes RPC, copied from pg_get_functiondef. The
    -- suite previously asserted that the practitioner pathway still wrote the
    -- column without this function existing at all, so what it really
    -- exercised was a bare owner UPDATE with no JWT — the one caller the
    -- guard waves through. The actual pathway was never run.
    create or replace function public.set_clinical_notes_on_sex(p_user_id uuid, p_notes text)
    returns void language plpgsql security definer set search_path to 'public' as $DQ$
    DECLARE v_caller_id uuid := auth.uid(); v_authorised boolean;
    BEGIN
      IF v_caller_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
      SELECT EXISTS (
        SELECT 1 FROM case_practitioner_work cpw
        JOIN client_cases cc ON cc.id = cpw.case_id
        WHERE cc.client_id = p_user_id AND cpw.practitioner_id = v_caller_id
      ) INTO v_authorised;
      IF NOT v_authorised THEN RAISE EXCEPTION 'Not authorised to update clinical notes for this client'; END IF;
      INSERT INTO public.user_personalisation (user_id, clinical_notes_on_sex)
      VALUES (p_user_id, p_notes)
      ON CONFLICT (user_id) DO UPDATE
        SET clinical_notes_on_sex = EXCLUDED.clinical_notes_on_sex;
    END; $DQ$;

    alter table public.profiles             enable row level security;
    alter table public.consent_records      enable row level security;
    alter table public.testing_mode         enable row level security;
    alter table public.intake_answers       enable row level security;
    alter table public.intake_responses     enable row level security;
    alter table public.intake_sessions      enable row level security;
    alter table public.lab_reports          enable row level security;
    alter table public.user_personalisation enable row level security;

    -- Production's policies as they stand before 0082.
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
    create policy "up_member_select" on public.user_personalisation
      for select to authenticated using (user_id = auth.uid());
    create policy "up_member_update" on public.user_personalisation
      for update to authenticated using (user_id = auth.uid());
    -- An UPDATE reads before it writes, so without a SELECT policy the row is
    -- invisible, the statement matches zero rows, raises nothing, and the guard
    -- below never runs. The first version of this shim omitted it and four
    -- security assertions came back "allowed" with affectedRows=0.
    create policy "Users read own profile" on public.profiles
      for select to authenticated using (auth.uid() = id);
    create policy "Users can update own profile" on public.profiles
      for update to authenticated using (auth.uid() = id);
    create policy "Admin full access to profiles" on public.profiles
      for all to authenticated
      using (public.is_admin()) with check (public.is_admin());
    create policy "Members can upload own lab reports" on storage.objects
      for insert to authenticated
      with check (bucket_id = 'lab-reports'
                  and (storage.foldername(name))[1] = auth.uid()::text);
    create policy "Members can delete own lab reports" on storage.objects
      for delete to authenticated
      using (bucket_id = 'lab-reports'
             and (storage.foldername(name))[1] = auth.uid()::text);

    -- The designation guard as 0075 left it: is_test_data only.
    create or replace function public.guard_profile_test_designation()
    returns trigger language plpgsql security definer set search_path to 'public'
    as $DQ$
    declare v_actor uuid := auth.uid();
    begin
      if new.is_test_data is not distinct from old.is_test_data then return new; end if;
      if v_actor is not null then
        if not exists (select 1 from public.profiles p where p.id = v_actor and p.role = 'admin') then
          raise exception 'test designation: only an administrator may change a test designation'
            using errcode = 'insufficient_privilege';
        end if;
      elsif auth.role() = 'service_role' then
        raise exception 'test designation: a service-role caller may not change a test designation without an authenticated administrator'
          using errcode = 'insufficient_privilege';
      end if;
      perform public.lock_testing_authority();
      perform public.record_admin_audit(
        v_actor, 'admin', 'profile.test_designation_changed', 'profiles', new.id,
        jsonb_build_object('outcome','applied','before',old.is_test_data,'after',new.is_test_data));
      return new;
    end $DQ$;
    create trigger trg_guard_profile_test_designation
      before update on public.profiles
      for each row execute function public.guard_profile_test_designation();
  `)

  await db.exec(`
    insert into public.profiles (id, role, is_test_data) values
      ('${TEST_MEMBER}', 'member', true),
      ('${PILOT}',       'member', false),
      ('${ORDINARY}',    'member', false),
      ('${WITHDRAWN}',   'member', false),
      ('${BOTH_FLAGS}',  'member', true),
      ('${ADMIN}',       'admin',  false),
      ('${PRACTITIONER}','practitioner', false),
      ('${OTHER_PRAC}',  'practitioner', false);
    insert into public.consent_records (profile_id, withdrawn_at) values
      ('${TEST_MEMBER}', null), ('${PILOT}', null), ('${ORDINARY}', null),
      ('${BOTH_FLAGS}',  null), ('${ADMIN}', null),
      ('${WITHDRAWN}',   now());
    insert into public.user_personalisation (user_id) values ('${PILOT}');
    insert into public.client_cases (id, client_id)
      values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '${PILOT}');
    insert into public.case_practitioner_work (case_id, practitioner_id)
      values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '${PRACTITIONER}');
  `)
})

afterAll(async () => { await db?.close() })

describe('before 0082 — the two defects', () => {
  it('an ordinary account writes clinical data on ownership alone', async () => {
    expect(await refused(ORDINARY, insertAnswer(ORDINARY, 'before'))).toBeNull()
  })

  it('a member can write a practitioner-only clinical note', async () => {
    expect(
      await refused(PILOT,
        `update public.user_personalisation set clinical_notes_on_sex = 'mine now'
         where user_id = '${PILOT}'`),
    ).toBeNull()
  })

  it('and a lab PDF uploads on ownership alone', async () => {
    expect(await refused(ORDINARY, uploadLabPdf(ORDINARY, 'before.pdf'))).toBeNull()
  })
})

describe('after 0082', () => {
  beforeAll(async () => {
    await db.exec(readFileSync(MIGRATION, 'utf8'))
    // Grant eligibility the only way it can be granted: as an administrator.
    await asUser(ADMIN,
      `update public.profiles set genuine_pilot_eligible = true
       where id in ('${PILOT}', '${BOTH_FLAGS}')`)
    await setSwitches(false, false)
  })

  // ─── defect 1: a designation is not proof the data is synthetic ──────────

  it('a TEST identity is refused while testing mode is off', async () => {
    const msg = await refused(TEST_MEMBER, insertAnswer(TEST_MEMBER, 'designation-alone'))
    expect(msg, 'a test designation alone still authorised collection').not.toBeNull()
  })

  it('and collects once testing mode is actively on', async () => {
    await setSwitches(true, false)
    expect(await refused(TEST_MEMBER, insertAnswer(TEST_MEMBER, 'testing-on'))).toBeNull()
    await setSwitches(false, false)
  })

  // ─── defect 2: the switch must not authorise everyone ────────────────────

  it('genuine collection ON does not authorise an account without pilot eligibility', async () => {
    await setSwitches(false, true)
    const msg = await refused(ORDINARY, insertAnswer(ORDINARY, 'not-eligible'))
    expect(msg, 'flipping the switch authorised every registered account').not.toBeNull()
    await setSwitches(false, false)
  })

  it('but does authorise an explicitly eligible participant', async () => {
    await setSwitches(false, true)
    expect(await refused(PILOT, insertAnswer(PILOT, 'eligible'))).toBeNull()
    await setSwitches(false, false)
  })

  it('eligibility without the switch is not enough either', async () => {
    const msg = await refused(PILOT, insertAnswer(PILOT, 'no-switch'))
    expect(msg, 'eligibility alone authorised collection').not.toBeNull()
  })

  // ─── the two pathways are disjoint ──────────────────────────────────────

  it('a test identity cannot reach the genuine pathway, even if marked eligible', async () => {
    await setSwitches(false, true) // genuine on, testing OFF
    const msg = await refused(BOTH_FLAGS, insertAnswer(BOTH_FLAGS, 'both-flags'))
    expect(msg, 'genuine clinical information could use the test identity').not.toBeNull()
    await setSwitches(false, false)
  })

  it('and a genuine participant cannot ride the test override', async () => {
    await setSwitches(true, false) // testing on, genuine OFF
    const msg = await refused(PILOT, insertAnswer(PILOT, 'test-override'))
    expect(msg, 'a genuine participant used the synthetic pathway').not.toBeNull()
    await setSwitches(false, false)
  })

  // ─── consent, ownership, identity ───────────────────────────────────────

  it('writing yourself a consent record does not open the gate', async () => {
    await db.exec(`insert into public.consent_records (profile_id) values ('${ORDINARY}')`)
    await setSwitches(false, true)
    expect(await refused(ORDINARY, insertAnswer(ORDINARY, 'self-consent'))).not.toBeNull()
    await setSwitches(false, false)
  })

  it('withdrawn consent closes the gate', async () => {
    await asUser(ADMIN,
      `update public.profiles set genuine_pilot_eligible = true where id = '${WITHDRAWN}'`)
    await setSwitches(false, true)
    expect(await refused(WITHDRAWN, insertAnswer(WITHDRAWN, 'withdrawn'))).not.toBeNull()
    await setSwitches(false, false)
  })

  it('you cannot collect against someone else', async () => {
    await setSwitches(true, true)
    expect(await refused(PILOT, insertAnswer(TEST_MEMBER, 'not-mine'))).not.toBeNull()
    await setSwitches(false, false)
  })

  it('an unauthenticated caller collects nothing', async () => {
    await setSwitches(true, true)
    expect(await refused(null, insertAnswer(PILOT, 'anon'))).not.toBeNull()
    await setSwitches(false, false)
  })

  it('refuses across every clinical write surface, not just answers', async () => {
    for (const sql of [
      `insert into public.intake_responses (member_id, payload) values ('${PILOT}','x')`,
      `insert into public.intake_sessions (member_id, status) values ('${PILOT}','open')`,
      `insert into public.lab_reports (member_id, title) values ('${PILOT}','x')`,
    ]) {
      expect(await refused(PILOT, sql), sql).not.toBeNull()
    }
  })

  // ─── beyond RLS: the upload, not only the row ───────────────────────────

  it('the lab PDF is refused when collection is not authorised', async () => {
    const msg = await refused(PILOT, uploadLabPdf(PILOT, 'blocked.pdf'))
    expect(msg, 'the row was gated but the file still uploaded').not.toBeNull()
  })

  it('and uploads when it is', async () => {
    await setSwitches(false, true)
    expect(await refused(PILOT, uploadLabPdf(PILOT, 'allowed.pdf'))).toBeNull()
    await setSwitches(false, false)
  })

  it('deleting your own uploaded file never depends on the switch', async () => {
    expect(
      await refused(PILOT,
        `delete from storage.objects where bucket_id='lab-reports'
         and name = '${PILOT}/allowed.pdf'`),
      'a person was blocked from deleting their own uploaded file',
    ).toBeNull()
  })

  // ─── lawful access, withdrawal and erasure are preserved ────────────────

  it('reading your own clinical record never depends on the switch', async () => {
    const r = await asUser(ORDINARY,
      `select count(*)::int as n from public.intake_answers where member_id = '${ORDINARY}'`)
    expect((r.rows[0] as { n: number }).n).toBeGreaterThan(0)
  })

  it('erasing your own clinical record never depends on the switch', async () => {
    expect(
      await refused(ORDINARY,
        `delete from public.intake_answers
         where member_id = '${ORDINARY}' and question_key = 'before'`),
      'a person was blocked from erasing their own health data',
    ).toBeNull()
  })

  // ─── nobody grants themselves authority ─────────────────────────────────

  it('a member cannot grant themselves pilot eligibility', async () => {
    const msg = await refused(ORDINARY,
      `update public.profiles set genuine_pilot_eligible = true where id = '${ORDINARY}'`)
    expect(msg).toMatch(/pilot_eligibility|administrator/i)
  })

  it('nor change their own test designation', async () => {
    const msg = await refused(ORDINARY,
      `update public.profiles set is_test_data = true where id = '${ORDINARY}'`)
    expect(msg).toMatch(/test_designation|administrator/i)
  })

  it('a service-role caller cannot change either without an authenticated admin', async () => {
    for (const col of ['genuine_pilot_eligible', 'is_test_data']) {
      const msg = await refused(null,
        `update public.profiles set ${col} = true where id = '${ORDINARY}'`, 'service_role')
      expect(msg, col).toMatch(/service-role/i)
    }
  })

  it('an administrator can, and it is recorded', async () => {
    await asUser(ADMIN,
      `update public.profiles set genuine_pilot_eligible = true where id = '${ORDINARY}'`)
    const r = await db.query(
      `select count(*)::int as n from public.admin_audit
       where action = 'profile.pilot_eligibility_changed' and subject_id = '${ORDINARY}'`)
    expect((r.rows[0] as { n: number }).n).toBe(1)
    await asUser(ADMIN,
      `update public.profiles set genuine_pilot_eligible = false where id = '${ORDINARY}'`)
  })

  // ─── the switch itself ──────────────────────────────────────────────────

  it('an administrator may turn genuine collection on, and the actor is recorded', async () => {
    const r = await asUser(ADMIN, `select * from public.set_genuine_collection(true)`)
    expect(r.rows[0]).toMatchObject({
      genuine_collection_allowed: true, changed_by: ADMIN, refusal: null,
    })
    await asUser(ADMIN, `select * from public.set_genuine_collection(false)`)
  })

  it('an ordinary member cannot', async () => {
    const r = await asUser(ORDINARY, `select * from public.set_genuine_collection(true)`)
    expect(r.rows[0]).toMatchObject({ refusal: 'not_an_administrator' })
  })

  it('and an unauthenticated caller cannot name themselves', async () => {
    const r = await asUser(null, `select * from public.set_genuine_collection(true)`)
    expect(r.rows[0]).toMatchObject({ refusal: 'no_authenticated_actor' })
  })

  it('the genuine switch does not depend on the TESTING activation hold', async () => {
    await db.exec(`update public.testing_mode set activation_allowed = false`)
    const r = await asUser(ADMIN, `select * from public.set_genuine_collection(true)`)
    expect(r.rows[0]).toMatchObject({ refusal: null })
    await asUser(ADMIN, `select * from public.set_genuine_collection(false)`)
  })

  it('anon holds no EXECUTE on the switch or the condition', async () => {
    const r = await db.query(`
      select has_function_privilege('anon','public.set_genuine_collection(boolean)','EXECUTE') as s,
             has_function_privilege('anon','public.may_collect_clinical_data(uuid)','EXECUTE') as c
    `)
    expect(r.rows[0]).toEqual({ s: false, c: false })
  })

  // ─── the practitioner's column ──────────────────────────────────────────

  it('a member can no longer write their own clinical note', async () => {
    expect(
      await refused(PILOT,
        `update public.user_personalisation set clinical_notes_on_sex = 'mine again'
         where user_id = '${PILOT}'`),
    ).toMatch(/practitioner/i)
  })

  it('but keeps the rest of their own personalisation', async () => {
    expect(
      await refused(PILOT,
        `update public.user_personalisation set religious_content_preference = 'none'
         where user_id = '${PILOT}'`),
      'a member was locked out of their own non-clinical settings',
    ).toBeNull()
  })

  it('the owner pathway still writes the column', async () => {
    // A bare exec with no JWT: auth.uid() is null, which is the migration
    // owner and the service role. Named for what it actually exercises.
    await db.exec(
      `update public.user_personalisation set clinical_notes_on_sex = 'by the owner'
       where user_id = '${PILOT}'`)
    const r = await db.query(
      `select clinical_notes_on_sex as n from public.user_personalisation
       where user_id = '${PILOT}'`)
    expect((r.rows[0] as { n: string }).n).toBe('by the owner')
  })

  // The pathway the guard exists to preserve, run for the first time.
  //
  // The first revision refused it. auth.uid() reads a session GUC, and
  // SECURITY DEFINER switches current_user without touching that GUC, so the
  // RPC arrives at the trigger carrying the practitioner’s own uid. The guard
  // allowed only a null uid, and set_clinical_notes_on_sex raises
  // 'Authentication required' on a null uid — so the two conditions were
  // mutually exclusive and no caller on earth could satisfy both.
  it('a practitioner holding work on the case writes the note through the RPC', async () => {
    const err = await refused(PRACTITIONER,
      `select public.set_clinical_notes_on_sex('${PILOT}', 'seen in clinic')`)
    expect(err, 'the treating practitioner was locked out of the clinical column').toBeNull()

    const r = await db.query(
      `select clinical_notes_on_sex as n from public.user_personalisation
       where user_id = '${PILOT}'`)
    expect((r.rows[0] as { n: string }).n).toBe('seen in clinic')
  })

  it('a practitioner with no work on the case is refused, through the RPC', async () => {
    expect(
      await refused(OTHER_PRAC,
        `select public.set_clinical_notes_on_sex('${PILOT}', 'not my client')`),
    ).toMatch(/not authorised/i)
  })

  it('a practitioner with no work on the case writes nothing, going direct', async () => {
    // Same authority question, asked without the RPC.
    //
    // This one does NOT raise, and that is worth stating plainly rather than
    // asserting a refusal that never comes. up_member_update restricts the
    // row to its owner, so for another practitioner PILOT’s row is invisible,
    // the UPDATE matches nothing and the trigger is never reached. RLS stops
    // it one layer before the guard would.
    //
    // So the assertion is what actually matters: the column did not move.
    // Asserting an exception here would have been asserting the wrong layer,
    // and would start failing the day the row became visible for some other
    // good reason — with the guard still holding.
    const before = await db.query(
      `select clinical_notes_on_sex as n from public.user_personalisation
       where user_id = '${PILOT}'`)

    await refused(OTHER_PRAC,
      `update public.user_personalisation set clinical_notes_on_sex = 'not my client'
       where user_id = '${PILOT}'`)

    const after = await db.query(
      `select clinical_notes_on_sex as n from public.user_personalisation
       where user_id = '${PILOT}'`)
    expect((after.rows[0] as { n: string }).n,
      'an unrelated practitioner changed a clinical note').toBe((before.rows[0] as { n: string }).n)
    expect((after.rows[0] as { n: string }).n).not.toBe('not my client')
  })

  // ─── the authorised application pathway is untouched ────────────────────

  it('the service role still collects — it is the application', async () => {
    expect(
      await refused(null, insertAnswer(PILOT, 'via-service'), 'service_role'),
    ).toBeNull()
  })

  // ─── both controls off is the shipped state ─────────────────────────────

  it('with both controls off, nobody collects — including test identities', async () => {
    await setSwitches(false, false)
    for (const who of [TEST_MEMBER, PILOT, ORDINARY, BOTH_FLAGS]) {
      expect(await refused(who, insertAnswer(who, 'shipped-state')), who).not.toBeNull()
    }
  })
})
