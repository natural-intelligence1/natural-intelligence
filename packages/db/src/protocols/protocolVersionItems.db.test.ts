/*
 * Database behaviour of migration 0061, proven against a real Postgres.
 *
 * Runs PGlite (Postgres compiled to WASM) in-process: no Docker, no network,
 * no Supabase project, and Production is never touched. The migration file
 * itself is read from disk and executed, so these tests fail if the SQL
 * changes behaviour — they are not a paraphrase of it.
 *
 * What is real here: every trigger and constraint under test, verbatim.
 * What is stubbed: auth.uid() and practitioner_assignment_eligibility(),
 * over GUCs, so a test can act as a given practitioner or as a context with
 * no JWT at all. The scaffold reproduces only the live structures these
 * triggers actually read, including 0059's three triggers copied from the
 * production catalogue.
 *
 * Not covered here, deliberately: RLS. PGlite has no Supabase auth roles and
 * the table owner bypasses RLS, so policy behaviour needs the real project.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
// 0061 is frozen and absent from the repository. The table it described
// reached Production by a different route: 0079 creates it and 0080 adds the
// Lead write authority. Proving these rules against the frozen file would
// test a schema nobody runs, so the harness applies the APPLIED pair.
const MIGRATION = join(HERE, '../../../../supabase/migrations/0079_protocol_version_items.sql')
const LEAD_WRITE = join(HERE, '../../../../supabase/migrations/0080_lead_may_write_the_protocol.sql')
// 0081 is the last migration that touches a protocol table: a grep across 0082,
// 0083 and 0084 finds no reference to member_protocols, protocol_version_items
// or protocol_items. So applying 0079+0080+0081 IS the applied schema through
// 0084 as far as these rules are concerned.
const SIGNED_STATUS = join(HERE, '../../../../supabase/migrations/0081_a_signed_protocol_is_not_an_application_record.sql')
const SCAFFOLD = join(HERE, '__fixtures__/liveSchemaScaffold.sql')

const MEMBER_A = '11111111-1111-1111-1111-111111111111'
const MEMBER_B = '22222222-2222-2222-2222-222222222222'
const ADMIN = '33333333-3333-3333-3333-333333333333'
const LEAD = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const STUDENT = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
const CASE_A = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
const CASE_B = 'dddddddd-dddd-dddd-dddd-dddddddddddd'
const TEMPLATE = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'
const TPL_ITEM = 'f1111111-1111-1111-1111-111111111111'
const PROTO_A = '0a000000-0000-0000-0000-00000000000a'
const PROTO_B = '0b000000-0000-0000-0000-00000000000b'

let db: PGlite
const become = (uid: string | null) => db.exec(`set test.auth_uid = '${uid ?? ''}';`)
const one = async <T = Record<string, unknown>>(sql: string): Promise<T> =>
  (await db.query<T>(sql)).rows[0]
/** Run a statement that must be refused, and return the refusal message. */
async function refusal(sql: string): Promise<string> {
  try { await db.exec(sql) } catch (e) { return String((e as Error).message ?? e) }
  throw new Error('expected the database to refuse this statement, but it succeeded')
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(readFileSync(SCAFFOLD, 'utf8'))
  // 0079 revokes from anon and public as well as granting to authenticated,
  // so the harness needs every role the applied migrations name.
  await db.exec('create role authenticated;')
  await db.exec('create role anon;')
  await db.exec(readFileSync(MIGRATION, 'utf8'))
  await db.exec(readFileSync(LEAD_WRITE, 'utf8'))
  await db.exec(readFileSync(SIGNED_STATUS, 'utf8'))
  await db.exec(`
    insert into profiles (id, role) values ('${MEMBER_A}','member'),('${MEMBER_B}','member'),('${ADMIN}','admin');
    insert into practitioners (id, category) values ('${LEAD}','regulated_clinician'),('${STUDENT}','unregistered');
    insert into client_cases (id) values ('${CASE_A}'),('${CASE_B}');
    insert into case_team_roles (case_id, practitioner_id, team_role) values
      ('${CASE_A}','${LEAD}','lead'), ('${CASE_A}','${STUDENT}','student'), ('${CASE_B}','${LEAD}','lead');
    insert into protocol_templates (id, name) values ('${TEMPLATE}','Gut Reset');
    insert into protocol_items (id, template_id, name, item_type, dose, timing, duration_weeks, notes, display_order) values
      ('${TPL_ITEM}','${TEMPLATE}','L-glutamine','supplement','5g','morning',8,'In water, empty stomach.',0),
      ('f2222222-2222-2222-2222-222222222222','${TEMPLATE}','Remove alcohol','lifestyle',null,'daily',8,'For the duration.',1);
    insert into member_protocols (id, member_id, case_id, template_id, name) values
      ('${PROTO_A}','${MEMBER_A}','${CASE_A}','${TEMPLATE}','Client A Protocol'),
      ('${PROTO_B}','${MEMBER_B}','${CASE_B}','${TEMPLATE}','Client B Protocol');
    insert into protocol_version_items
      (protocol_id, name, item_type, dose, timing, duration_weeks, instructions, display_order, source_template_item_id, drafted_source)
    select p.id, t.name, t.item_type, t.dose, t.timing, t.duration_weeks, t.notes, t.display_order, t.id, 'template'
      from member_protocols p cross join protocol_items t where p.id in ('${PROTO_A}','${PROTO_B}');
  `)
})

afterAll(async () => { await db?.close() })

describe('a draft belongs to one client, not to a shared template', () => {
  it('the practitioner can edit every clinically substantive field', async () => {
    await db.exec(`update protocol_version_items
                      set dose='10g', timing='morning and night', duration_weeks=12,
                          instructions='Two scoops, split across the day.',
                          rationale='Higher load for barrier repair.',
                          display_order=5, last_edited_by='${ADMIN}'
                    where protocol_id='${PROTO_A}' and name='L-glutamine';`)
    const i = await one(`select dose, timing, duration_weeks, instructions, rationale, display_order, last_edited_by
                           from protocol_version_items where protocol_id='${PROTO_A}' and name='L-glutamine'`)
    expect(i).toMatchObject({
      dose: '10g', timing: 'morning and night', duration_weeks: 12,
      instructions: 'Two scoops, split across the day.',
      rationale: 'Higher load for barrier repair.', display_order: 5, last_edited_by: ADMIN,
    })
  })

  it('removing an item from the plan is recorded, not erased', async () => {
    await db.exec(`update protocol_version_items set is_active=false
                    where protocol_id='${PROTO_A}' and name='Remove alcohol';`)
    const r = await one<{ n: number }>(`select count(*)::int as n from protocol_version_items
                                         where protocol_id='${PROTO_A}' and is_active=false`)
    expect(r.n).toBe(1)
  })

  it('the shared template is untouched by any of it', async () => {
    const t = await one(`select dose, timing, notes from protocol_items where id='${TPL_ITEM}'`)
    expect(t).toMatchObject({ dose: '5g', timing: 'morning', notes: 'In water, empty stomach.' })
  })

  it('Client B is untouched by edits to Client A', async () => {
    const b = await one(`select dose, instructions, is_active from protocol_version_items
                          where protocol_id='${PROTO_B}' and name='L-glutamine'`)
    expect(b).toMatchObject({ dose: '5g', instructions: 'In water, empty stomach.', is_active: true })
  })
})

describe('only an authenticated, eligible Lead can sign', () => {
  it('a context with no JWT cannot manufacture a signature', async () => {
    await become(null)
    const msg = await refusal(`update member_protocols set signed_at=now(), signed_by='${LEAD}' where id='${PROTO_A}';`)
    expect(msg).toMatch(/authenticated practitioner session/i)
  })

  it('a student on the case cannot sign', async () => {
    await become(STUDENT)
    const msg = await refusal(`update member_protocols set signed_at=now(), signed_by='${STUDENT}' where id='${PROTO_A}';`)
    expect(msg).toMatch(/active Lead Responsible Practitioner/i)
  })

  it('nobody can sign in another practitioner\'s name', async () => {
    await become(STUDENT)
    const msg = await refusal(`update member_protocols set signed_at=now(), signed_by='${LEAD}' where id='${PROTO_A}';`)
    expect(msg).toMatch(/only be signed by the practitioner performing the action/i)
  })

  it('an ineligible Lead cannot sign', async () => {
    await become(LEAD)
    await db.exec(`set test.eligible = 'false';`)
    const msg = await refusal(`update member_protocols set signed_at=now(), signed_by='${LEAD}' where id='${PROTO_A}';`)
    expect(msg).toMatch(/assignment eligibility/i)
    await db.exec(`set test.eligible = 'true';`)
  })

  it('the eligible Lead can sign, and the signature is attributable', async () => {
    await become(LEAD)
    await db.exec(`update member_protocols set signed_at=now(), signed_by='${LEAD}' where id='${PROTO_A}';`)
    const p = await one<{ signed_by: string; signed: boolean; version: number }>(
      `select signed_by, signed_at is not null as signed, version from member_protocols where id='${PROTO_A}'`)
    expect(p).toMatchObject({ signed_by: LEAD, signed: true, version: 1 })
  })

  it('there is no runtime override: the old escape hatch no longer works', async () => {
    await become(null)
    // The setting that 0061 originally carried is gone. Setting it must not
    // change the outcome — a signature without an authenticated practitioner
    // is refused regardless of what the session asks for.
    await db.exec(`set ni.maintenance_signature_override = 'on';`)
    const msg = await refusal(`update member_protocols set signed_at=now(), signed_by='${LEAD}' where id='${PROTO_B}';`)
    expect(msg).toMatch(/authenticated practitioner session/i)
    await db.exec(`reset ni.maintenance_signature_override;`)

    const b = await one<{ signed: boolean }>(`select signed_at is not null as signed from member_protocols where id='${PROTO_B}'`)
    expect(b.signed).toBe(false)
  })

  it('no signature can be created without the practitioner, by any route', async () => {
    await become(null)
    // insert path as well as update — a fresh row cannot arrive pre-signed
    const msg = await refusal(`insert into member_protocols (member_id, case_id, name, signed_at, signed_by)
                               values ('${MEMBER_B}','${CASE_B}','Pre-signed',now(),'${LEAD}');`)
    expect(msg).toMatch(/authenticated practitioner session/i)
  })
})

describe('a signed version is frozen, in the database', () => {
  it('its items cannot be updated', async () => {
    expect(await refusal(`update protocol_version_items set dose='999g' where protocol_id='${PROTO_A}';`))
      .toMatch(/is signed .*cannot be changed/i)
  })

  it('its items cannot be deleted', async () => {
    expect(await refusal(`delete from protocol_version_items where protocol_id='${PROTO_A}';`))
      .toMatch(/is signed .*cannot be changed/i)
  })

  it('new items cannot be smuggled into it', async () => {
    expect(await refusal(`insert into protocol_version_items (protocol_id, name, item_type)
                          values ('${PROTO_A}','Smuggled','supplement');`))
      .toMatch(/is signed .*cannot be changed/i)
  })

  it('an item cannot be moved between versions', async () => {
    expect(await refusal(`update protocol_version_items set protocol_id='${PROTO_B}' where protocol_id='${PROTO_A}';`))
      .toMatch(/is signed|moved between Protocol versions/i)
  })

  it('the Protocol header is still immutable too (0059 holds)', async () => {
    expect(await refusal(`update member_protocols set name='Renamed' where id='${PROTO_A}';`))
      .toMatch(/signed .*cannot be edited in place/i)
  })
})

describe('template churn can never rewrite history', () => {
  it('editing the template does not alter signed content', async () => {
    await db.exec(`update protocol_items set dose='1g', notes='Rewritten later.' where id='${TPL_ITEM}';`)
    const i = await one(`select dose, instructions from protocol_version_items
                          where protocol_id='${PROTO_A}' and name='L-glutamine'`)
    expect(i).toMatchObject({ dose: '10g', instructions: 'Two scoops, split across the day.' })
  })

  it('deleting the template item nulls the provenance pointer and keeps the content', async () => {
    await db.exec(`delete from protocol_items where id='${TPL_ITEM}';`)
    const i = await one(`select dose, instructions, rationale, source_template_item_id
                           from protocol_version_items where protocol_id='${PROTO_A}' and name='L-glutamine'`)
    expect(i).toMatchObject({
      dose: '10g', instructions: 'Two scoops, split across the day.',
      rationale: 'Higher load for barrier repair.', source_template_item_id: null,
    })
  })

  it('and does not cascade away the signed items', async () => {
    const r = await one<{ n: number }>(`select count(*)::int as n from protocol_version_items where protocol_id='${PROTO_A}'`)
    expect(r.n).toBe(2)
  })

  it('a template still in use cannot be deleted at all (pre-existing FK)', async () => {
    expect(await refusal(`delete from protocol_templates where id='${TEMPLATE}';`)).toMatch(/foreign key|violates/i)
  })
})

describe('revision is the only way to change a signed Protocol', () => {
  let draftId: string

  it('creates the next version as an unsigned draft with items copied forward', async () => {
    const d = await one<{ id: string; signed_at: string | null }>(
      `insert into member_protocols (member_id, case_id, name, version, supersedes)
       values ('${MEMBER_A}','${CASE_A}','Client A Protocol',2,'${PROTO_A}')
       returning id, signed_at`)
    draftId = d.id
    expect(d.signed_at).toBeNull()

    await db.exec(`insert into protocol_version_items
        (protocol_id, name, item_type, dose, timing, duration_weeks, instructions, rationale, display_order, source_template_item_id, drafted_source, drafted_by, last_edited_by)
      select '${draftId}', name, item_type, dose, timing, duration_weeks, instructions, rationale, display_order, source_template_item_id, drafted_source, drafted_by, '${ADMIN}'
        from protocol_version_items where protocol_id='${PROTO_A}' and is_active;`)

    const n = await one<{ n: number }>(`select count(*)::int as n from protocol_version_items where protocol_id='${draftId}'`)
    expect(n.n).toBe(1) // the de-activated item is not carried forward
  })

  it('the new draft is freely editable again', async () => {
    await db.exec(`update protocol_version_items set dose='7g' where protocol_id='${draftId}';`)
    const i = await one(`select dose from protocol_version_items where protocol_id='${draftId}'`)
    expect(i).toMatchObject({ dose: '7g' })
  })

  it('the signed predecessor is completely unchanged', async () => {
    const p = await one(`select dose from protocol_version_items where protocol_id='${PROTO_A}' and name='L-glutamine'`)
    expect(p).toMatchObject({ dose: '10g' })
  })

  it('two drafts cannot both supersede the same signed version', async () => {
    expect(await refusal(`insert into member_protocols (member_id, case_id, name, version, supersedes)
                          values ('${MEMBER_A}','${CASE_A}','Rival',3,'${PROTO_A}');`))
      .toMatch(/unique|duplicate/i)
  })

  it('the draft carries no signature, so it has no clinical status', async () => {
    const d = await one(`select signed_at, signed_by from member_protocols where id='${draftId}'`)
    expect(d).toMatchObject({ signed_at: null, signed_by: null })
  })
})

describe('DailyPath lineage', () => {
  it('an action can name the exact signed item it derives from', async () => {
    const src = await one<{ id: string }>(
      `select id from protocol_version_items where protocol_id='${PROTO_A}' and name='L-glutamine'`)
    await db.exec(`insert into daily_adherence (member_id, protocol_id, item_name, item_type, dose, timing, protocol_version_item_id)
                   values ('${MEMBER_A}','${PROTO_A}','L-glutamine','supplement','10g','morning and night','${src.id}');`)
    const l = await one(`select i.name as item_name, i.dose, mp.version, mp.signed_by
                           from daily_adherence d
                           join protocol_version_items i on i.id = d.protocol_version_item_id
                           join member_protocols mp on mp.id = i.protocol_id
                          where d.member_id='${MEMBER_A}'`)
    expect(l).toMatchObject({ item_name: 'L-glutamine', dose: '10g', version: 1, signed_by: LEAD })
  })

  it('the existing uniqueness key and free-text item_name still behave as before', async () => {
    expect(await refusal(`insert into daily_adherence (member_id, protocol_id, item_name, log_date)
                          values ('${MEMBER_A}','${PROTO_A}','L-glutamine',current_date);`))
      .toMatch(/unique|duplicate/i)
  })
})

// ─── 0081: the lifecycle of a signed Protocol ────────────────────────────────
//
// These exist because the harness previously stopped at 0080, while Production
// has run 0081 since 17 December. Nothing above exercises `status`,
// `assigned_by` or `rootfinder_session_id`, so the suite would have passed
// identically whether 0081 was applied or not.
//
// They also prove 0081 is genuinely live here rather than shadowed: the
// migration does `create or replace function public.enforce_signed_protocol_
// immutability()` while the scaffold declares it unqualified. If those two names
// resolved to different functions the trigger would still run the pre-0081 body,
// every test below that expects a refusal would succeed instead, and the suite
// would go red.
describe('0081 — a signed Protocol is not an application record', () => {
  const PROTO_SIGNED = '0c000000-0000-0000-0000-00000000000c'
  const PROTO_DRAFT = '0d000000-0000-0000-0000-00000000000d'
  const OTHER_PRACTITIONER = 'a9999999-9999-9999-9999-999999999999'

  beforeAll(async () => {
    await db.exec(`
      insert into practitioners (id, category) values ('${OTHER_PRACTITIONER}','regulated_clinician');
      insert into member_protocols (id, member_id, case_id, template_id, name, status) values
        ('${PROTO_SIGNED}','${MEMBER_A}','${CASE_A}','${TEMPLATE}','Signed plan','active'),
        ('${PROTO_DRAFT}','${MEMBER_A}','${CASE_A}','${TEMPLATE}','Draft plan','active');
    `)
    // Signed by the eligible Lead, which is the ONLY way a signature is created:
    // 0079 removed 0061's maintenance override outright, and a test above proves
    // that setting it changes nothing. 0081 returns early while old.signed_at is
    // null, so it does not interfere with signing.
    await become(LEAD)
    await db.exec(
      `update member_protocols set signed_at = now(), signed_by = '${LEAD}' where id = '${PROTO_SIGNED}';`)
  })

  describe('the columns 0081 added to the frozen set', () => {
    it('refuses to reassign a signed Protocol to a different author', async () => {
      await become(LEAD)
      const msg = await refusal(
        `update member_protocols set assigned_by = '${ADMIN}' where id = '${PROTO_SIGNED}';`)
      expect(msg).toMatch(/signed/i)
      expect(msg).toMatch(/revision/i)
    })

    it('refuses to move a signed Protocol to a different rootfinder session', async () => {
      await become(LEAD)
      const msg = await refusal(
        `update member_protocols set rootfinder_session_id = gen_random_uuid() where id = '${PROTO_SIGNED}';`)
      expect(msg).toMatch(/signed/i)
    })

    it('still refuses the clinical content it froze before 0081', async () => {
      await become(LEAD)
      expect(await refusal(
        `update member_protocols set notes = 'rewritten' where id = '${PROTO_SIGNED}';`)).toMatch(/signed/i)
      expect(await refusal(
        `update member_protocols set signed_by = '${OTHER_PRACTITIONER}' where id = '${PROTO_SIGNED}';`)).toMatch(/signed/i)
    })
  })

  describe('who may move a signed Protocol through its lifecycle', () => {
    it('ALLOWS the active Lead to pause a signed course of care', async () => {
      await become(LEAD)
      await db.exec(`update member_protocols set status = 'paused' where id = '${PROTO_SIGNED}';`)
      const row = await one<{ status: string }>(
        `select status from member_protocols where id = '${PROTO_SIGNED}';`)
      expect(row.status).toBe('paused')
      await db.exec(`update member_protocols set status = 'active' where id = '${PROTO_SIGNED}';`)
    })

    it('refuses a practitioner on the case who is not its Lead', async () => {
      await become(STUDENT)
      const msg = await refusal(
        `update member_protocols set status = 'archived' where id = '${PROTO_SIGNED}';`)
      expect(msg).toMatch(/only the active Lead practitioner/i)
    })

    it('refuses a Lead whose eligibility has lapsed', async () => {
      await become(LEAD)
      await db.exec(`set test.eligible = 'false';`)
      const msg = await refusal(
        `update member_protocols set status = 'completed' where id = '${PROTO_SIGNED}';`)
      expect(msg).toMatch(/only the active Lead practitioner/i)
      await db.exec(`set test.eligible = 'true';`)
    })

    it('refuses the service role — the archival hole 0081 was written to close', async () => {
      // This is the defect in 0081's own header: before it, `status` appeared in
      // no trigger, so a compromised service key could retire a practitioner's
      // signed care plan and the database would not object.
      await become(null)
      const msg = await refusal(
        `update member_protocols set status = 'archived' where id = '${PROTO_SIGNED}';`)
      expect(msg).toMatch(/service-role caller may not change the status/i)
    })

    it('still lets a migration running as the table owner do maintenance', async () => {
      await become(null)
      await db.exec(`set test.auth_role = '';`)
      await db.exec(`update member_protocols set status = 'completed' where id = '${PROTO_SIGNED}';`)
      const row = await one<{ status: string }>(
        `select status from member_protocols where id = '${PROTO_SIGNED}';`)
      expect(row.status).toBe('completed')
      await db.exec(`update member_protocols set status = 'active' where id = '${PROTO_SIGNED}';`)
      await db.exec(`set test.auth_role = 'unset';`)
    })
  })

  describe('an unsigned draft is not caught by any of this', () => {
    it('lets the service role move a draft, which is an application record', async () => {
      await become(null)
      await db.exec(`update member_protocols set status = 'paused' where id = '${PROTO_DRAFT}';`)
      expect((await one<{ status: string }>(
        `select status from member_protocols where id = '${PROTO_DRAFT}';`)).status).toBe('paused')
    })

    it('lets a draft be renamed and re-noted freely', async () => {
      await become(LEAD)
      await db.exec(
        `update member_protocols set name = 'Renamed draft', notes = 'Still being written.'
           where id = '${PROTO_DRAFT}';`)
      expect((await one<{ name: string }>(
        `select name from member_protocols where id = '${PROTO_DRAFT}';`)).name).toBe('Renamed draft')
    })
  })
})
