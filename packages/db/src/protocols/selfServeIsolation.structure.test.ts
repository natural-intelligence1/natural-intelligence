// ─── Two things share member_protocols, and must not touch each other ───────
//
// A client-chosen template programme has no case. A practitioner's clinical
// Protocol is case-linked, versioned and signed. Both are rows in
// member_protocols, which is the reconciliation currentProtocol.ts flagged as
// required at integration — 0079 landed the clinical content table, so this is
// the integration.
//
// WHY A STRUCTURAL TEST AND NOT A BEHAVIOURAL ONE. The thing being guarded is a
// filter that must be present on every client-side write. Its absence cannot be
// observed behaviourally until a signed clinical Protocol exists, and by then
// the damage — a client archiving their own signed care plan — has happened.
// A behavioural test would pass today for the wrong reason.
//
// The 0059 signed-immutability trigger does NOT cover this: its frozen column
// list names name, template_id, member_id, case_id, version, signed_by,
// signed_at, started_at, ends_at, notes and supersedes. It does not name
// `status`, which is precisely the column the self-serve controls write.
// Freezing `status` would be wrong too — a practitioner legitimately archives a
// superseded version when revising — so the boundary belongs on the client path.

import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '..', '..', '..', '..')
const WEB = join(REPO, 'apps', 'web')

function walk(dir: string): string[] {
  let out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.next') continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out = out.concat(walk(full))
    else if (/\.tsx?$/.test(entry)) out.push(full)
  }
  return out
}

const sources = walk(WEB).map((f) => ({ path: f, code: readFileSync(f, 'utf8') }))

describe('the self-serve programme path cannot reach a clinical Protocol', () => {
  it('finds the web app sources at all', () => {
    expect(sources.length).toBeGreaterThan(20)
  })

  it('every member_protocols write in the client app is scoped to case_id null', () => {
    const offenders: string[] = []

    for (const { path, code } of sources) {
      const lines = code.replace(/\r\n/g, '\n').split('\n')
      lines.forEach((line, i) => {
        if (!line.includes("from('member_protocols')")) return
        // A write is an insert/update/delete in the few lines that follow the
        // table selection; a read is not our concern here.
        const block = lines.slice(i, i + 10).join('\n')
        const isWrite = /\.(update|delete)\(/.test(block)
        if (!isWrite) return
        if (!block.includes("is('case_id', null)")) {
          offenders.push(`${relative(REPO, path)}:${i + 1}`)
        }
      })
    }

    expect(offenders).toEqual([])
  })

  it('no query names paused_at, which does not exist on the table', () => {
    // It was selected on the programme detail page and written by pause/resume.
    // PostgREST rejects the whole statement for an unknown column, and all
    // three sites discarded the error — so the detail page 404ed for every
    // programme and Pause silently did nothing while reporting success.
    const offenders: string[] = []
    for (const { path, code } of sources) {
      code.replace(/\r\n/g, '\n').split('\n').forEach((line, i) => {
        const inQuery = line.includes('.select(') || line.includes('.update(') ||
                        line.includes('.insert(') || line.includes('.upsert(')
        if (inQuery && line.includes('paused_at')) offenders.push(`${relative(REPO, path)}:${i + 1}`)
      })
    }
    expect(offenders).toEqual([])
  })

  it('the programme writes read their error rather than discarding it', () => {
    const actions = sources.find((s) => s.path.endsWith(join('dailypath', 'actions.ts')))
    expect(actions, 'dailypath/actions.ts not found').toBeTruthy()
    const code = actions!.code
    // One per status transition: pause, resume, end — plus the archive-on-start.
    expect(code.split('throw new Error(`Could not').length - 1).toBeGreaterThanOrEqual(4)
  })
})

describe('the guard itself can fail', () => {
  it('detects a write with no case_id filter', () => {
    const bad = `
      await adminClient
        .from('member_protocols')
        .update({ status: 'archived' })
        .eq('member_id', user.id)
    `
    const lines = bad.split('\n')
    const idx = lines.findIndex((l) => l.includes("from('member_protocols')"))
    const block = lines.slice(idx, idx + 10).join('\n')
    expect(/\.(update|delete)\(/.test(block)).toBe(true)
    expect(block.includes("is('case_id', null)")).toBe(false)
  })

  it('does not flag a plain read', () => {
    const read = `
      await adminClient
        .from('member_protocols')
        .select('id, name')
        .eq('member_id', user.id)
    `
    const lines = read.split('\n')
    const idx = lines.findIndex((l) => l.includes("from('member_protocols')"))
    const block = lines.slice(idx, idx + 10).join('\n')
    expect(/\.(update|delete)\(/.test(block)).toBe(false)
  })
})
