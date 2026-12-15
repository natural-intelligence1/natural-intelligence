#!/usr/bin/env node
// ─── scripts/verify.mjs ──────────────────────────────────────────────────────
// THE verification command. `pnpm verify`.
//
// WHY THIS EXISTS
//
// Every check below was already available. The problem was never that they
// could not be run — it was that running them WRONG looked exactly like
// running them right:
//
//   pnpm --filter @natural-intelligence/care type-check
//     → "No projects matched the filters", exit code 0.
//
// The apps are named `admin`, `care` and `web`. Only the PACKAGES carry the
// @natural-intelligence scope. Every "care type-check clean" reported from
// that command had run nothing at all, and it was concealing a real type
// error on the signing path for as long as it was used.
//
// So this script does two things that a hand-typed command does not:
//
//   1. It names the targets itself, from the workspace, so there is no filter
//      to get wrong.
//   2. It refuses to report success unless WORK ACTUALLY HAPPENED — a task
//      count from turbo, a test count from vitest, a route count from each
//      build. Exit code 0 is necessary and nowhere near sufficient.
//
// It checks what can be checked from a shell. Database enforcement needs real
// PostgreSQL and lives in packages/db/src/cockpit/concurrency (see its README).

import { spawn } from 'node:child_process'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const only = process.argv.slice(2).filter((a) => !a.startsWith('-'))

function run(cmd, args, cwd) {
  return new Promise((resolve) => {
    // pnpm and npx are .cmd shims on Windows, and Node 24 refuses to spawn a
    // .cmd without a shell. Passing ONE command string rather than an args
    // array keeps the shell happy without the deprecation warning that comes
    // from letting the shell concatenate an array. Every argument here is a
    // literal from this file, so there is nothing to quote and nothing to
    // inject; a path would need quoting.
    const needsShell = process.platform === 'win32' && /^(pnpm|npx|npm)$/.test(cmd)
    const p = needsShell
      ? spawn([cmd, ...args].join(' '), { cwd, shell: true })
      : spawn(cmd, args, { cwd })
    let out = ''
    p.stdout.on('data', (d) => { out += d })
    p.stderr.on('data', (d) => { out += d })
    p.on('error', (e) => resolve({ code: -1, out: `${out}\nspawn failed: ${e.message}` }))
    p.on('close', (code) => resolve({ code, out }))
  })
}

/** Strip the ANSI escapes that defeat a naive regex on vitest/turbo output. */
const plain = (s) => s.replace(/\u001b\[[0-9;]*m/g, '')

/** Read the workspace itself, so the target list cannot drift from reality. */
function workspace() {
  const apps = [], pkgs = []
  for (const [dir, into] of [['apps', apps], ['packages', pkgs]]) {
    const base = join(ROOT, dir)
    if (!existsSync(base)) continue
    for (const name of readdirSync(base)) {
      const manifest = join(base, name, 'package.json')
      if (!existsSync(manifest)) continue
      const m = JSON.parse(readFileSync(manifest, 'utf8'))
      into.push({ dir: join(base, name), name: m.name, folder: name, scripts: m.scripts ?? {} })
    }
  }
  return { apps, pkgs }
}

// ─── What MUST be checked ───────────────────────────────────────────────────
//
// Pinned deliberately, and not derived from the manifests. The first version
// of this check counted the workspaces that declare a type-check and compared
// that with turbo's task count — which cannot catch a workspace losing its
// type-check, because both numbers move together. Deleting ui's type-check
// read as "5/5 tasks, every workspace that declares one". A mutation test
// caught that; the lesson is that an expectation taken from the thing under
// test is not an expectation.
//
// design-tokens is absent on purpose: it is plain JavaScript with no
// TypeScript in it. If a workspace genuinely stops needing a type-check, edit
// this list — that is a decision, and it should look like one.
const MUST_TYPE_CHECK = ['admin', 'care', 'web', 'db', 'galaxy', 'ui']

// Workspaces that hold tests today. If one stops declaring a test script its
// suite silently leaves the gate, which is how apps/web's seven test files and
// packages/galaxy's one ran in no release check at all.
const MUST_TEST = ['db', 'web', 'galaxy']

const results = []
// The first genuinely informative line at or after an error marker. Next emits
// "Failed to compile.", a blank line, the file name, then "Error:", and only
// then the real message — so the cause is never on the marker line itself.
/** Every *.test.ts(x) under a workspace, repo-relative, node_modules excluded. */
function testFilesUnder(dir) {
  let entries = []
  try {
    entries = readdirSync(dir, { recursive: true, encoding: 'utf8' })
  } catch {
    return []            // Node too old for recursive readdir: do not claim a gap.
  }
  return entries
    .map((e) => String(e).split('\\').join('/'))
    .filter((e) => /\.test\.tsx?$/.test(e) && !e.includes('node_modules/'))
    .sort()
}

const firstError = (raw) => {
  const lines = plain(raw).split('\n')
    .map((l) => l.replace(/^\s*[x\u2715\u2716\u00d7]\s*/, '').trim())
  const at = lines.findIndex((l) =>
    /^(error\b|failed to compile|type error|syntax error|module not found)/i.test(l))
  if (at === -1) return 'see the build output above'

  // Next names the file on its own line, then "Error:", then the cause. Keep
  // the file as context but never return it on its own — a path is not a
  // reason. Walk on until a line that actually says something.
  let where = null
  let what = null
  for (const l of lines.slice(at)) {
    const body = l.replace(/^error:?\s*/i, '').replace(/^failed to compile\.?$/i, '').trim()
    if (!body || NOISE.test(body)) continue
    if (!where && IS_PATH.test(body)) { where = body; continue }
    if (IS_PATH.test(body)) continue
    what = body
    break
  }
  if (!what) return where ? where + " — see the build output above" : 'see the build output above'
  return (where ? where + ": " + what : what).slice(0, 140)
}

// Box drawing, bare punctuation and code-frame rules carry no information.
const NOISE = /^[-\u2500\u2502\u250c\u2514\u251c,.`|^~]+$/

// A bare file path — informative as context, useless as a reason.
const IS_PATH = /^\.{0,2}[\\/]?[\w.@\-[\]()]+(?:[\\/][\w.@\-[\]()]+)*\.(?:tsx?|jsx?|mjs|cjs|css|json)$/

const record = (name, ok, detail) => {
  results.push({ name, ok, detail })
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name.padEnd(30)} ${detail}`)
}

const ws = workspace()
console.log(`\nworkspace: ${ws.apps.length} apps (${ws.apps.map((a) => a.name).join(', ')}), ` +
            `${ws.pkgs.length} packages (${ws.pkgs.map((p) => p.name).join(', ')})\n`)

const want = (step) => only.length === 0 || only.includes(step)

// ── type-check ──────────────────────────────────────────────────────────────
// turbo prints "Tasks:  N successful, M total". Equal and non-zero, or the
// run proved nothing — a filter that matched nothing also exits 0.
if (want('types')) {
  console.log('type-check (turbo, every workspace)')
  const r = await run('pnpm', ['type-check'], ROOT)
  const m = plain(r.out).match(/Tasks:\s+(\d+) successful, (\d+) total/)
  if (!m) {
    record('type-check', false, 'no task summary from turbo — nothing ran, or output changed shape')
  } else {
    const [, ok, total] = m.map(Number)
    const missing = MUST_TYPE_CHECK.filter(
      (f) => ![...ws.apps, ...ws.pkgs].some((w) => w.folder === f && w.scripts['type-check']))
    const short = total < MUST_TYPE_CHECK.length
    const why = missing.length ? `  <- NO LONGER DECLARES ONE: ${missing.join(', ')}`
      : short ? `  <- expected ${MUST_TYPE_CHECK.length}; ${MUST_TYPE_CHECK.length - total} DID NOT RUN`
      : ` (${MUST_TYPE_CHECK.join(', ')})`
    const typesOk = r.code === 0 && ok === total && total > 0 && !short && !missing.length
    record('type-check', typesOk, `${ok}/${total} tasks${why}`)
    if (!typesOk) {
      // Print what turbo actually said. Without this the failure is a number
      // with no cause, which is how two runs this session went unexplained.
      console.log('\n  --- turbo output (last 40 lines) ---')
      for (const line of plain(r.out).trimEnd().split('\n').slice(-40)) console.log('  ' + line)
      console.log(`  --- turbo exit code: ${r.code} ---\n`)
    }
  }
}

// ── unit tests ──────────────────────────────────────────────────────────────
// "Tests  N passed" with N > 0. A suite that collected no files, or a path
// filter that matched nothing, must not read as a pass.
if (want('tests')) {
  console.log('\nunit tests (every workspace that declares one)')
  const all = [...ws.apps, ...ws.pkgs]

  // A workspace that quietly stops declaring a test script would otherwise
  // vanish from the gate without a word. Name the ones that must have one.
  for (const folder of MUST_TEST) {
    const w = all.find((x) => x.folder === folder)
    if (!w) { record(`unit tests ${folder}`, false, `workspace ${folder} is gone from the monorepo`); continue }
    if (!w.scripts.test) {
      record(`unit tests ${folder}`, false, `${folder} NO LONGER DECLARES a test script — its tests are not running`)
    }
  }

  const testable = all.filter((w) => w.scripts.test)
  if (testable.length === 0) {
    record('unit tests', false, 'no workspace declares a test script — NOTHING WOULD RUN')
  }

  for (const w of testable) {
    const r = await run('npx', ['vitest', 'run', '--reporter=basic'], w.dir)
    // vitest puts FAILURES FIRST: "Tests  1 failed | 1727 passed". A pattern
    // anchored on "Tests <n> passed" therefore matches nothing the moment
    // anything fails, and the run gets reported as "NO TESTS EXECUTED" — the
    // right outcome for the wrong reason, which sends the next person looking
    // in the wrong place. Match either order.
    const t = plain(r.out).match(/Tests\s+(?:\d+ failed\s*\|\s*)?(\d+) passed/)
    const failed = plain(r.out).match(/Tests\s+(\d+) failed/)
    const files   = plain(r.out).match(/Test Files\s+(\d+) passed/)
    // "Test Files  102 passed | 10 skipped (112)". The parenthesised figure is
    // the number COLLECTED; "passed" alone is not, and comparing the wrong one
    // reported ten skipped database suites as ten that ran nowhere.
    const total     = plain(r.out).match(/Test Files\s+[^(\n]*\((\d+)\)/)
    const skipFiles = plain(r.out).match(/Test Files\s+[^\n]*?(\d+) skipped/)
    const skipTests = plain(r.out).match(/Tests\s+[^\n]*?(\d+) skipped/)
    if (!t) {
      record(`unit tests ${w.folder}`, false, "no test count in the output — NO TESTS EXECUTED")
      console.log(`\n  --- ${w.folder} vitest output (last 30 lines) ---`)
      for (const line of plain(r.out).trimEnd().split('\n').slice(-30)) console.log('  ' + line)
      console.log(`  --- ${w.folder} vitest exit code: ${r.code} ---\n`)
      continue
    }
    const n = Number(t[1])
    const ok = r.code === 0 && n > 0 && !failed
    record(`unit tests ${w.folder}`, ok,
      `${n} passed${failed ? `, ${failed[1]} FAILED` : ''}${files ? `, ${files[1]} files` : ''}`)

    // A skipped test is not a passed test. These suites stand down when no
    // Supabase project is reachable, and standing down is the SAFE state: they
    // write with the service role, so a reachable project means writing to it.
    // That is why a skip does not fail the gate. But it is stated, every run, so
    // the passing figure is never quoted on its own again.
    if (skipTests || skipFiles) {
      record(`  of which SKIPPED ${w.folder}`, true,
        `${skipTests ? `${skipTests[1]} tests` : '0 tests'}${skipFiles ? `, ${skipFiles[1]} whole files` : ''} — NOT exercised in this run`)
      const names = (plain(r.out).match(/^\s*\u2193\s+(\S+)/gm) ?? [])
        .map((l) => l.replace(/^\s*\u2193\s+/, ''))
      if (names.length) {
        console.log(`\n  --- ${w.folder}: files skipped entirely ---`)
        for (const f of names) console.log('  ' + f)
        console.log('  --- these need a SUPABASE project and the service role, not the\n' +
                    '      local Postgres. See packages/db/src/testing/productionGuard.ts:\n' +
                    '      pointing them at Production is how they would write to it. ---\n')
      }
    }

    // A test file the runner's config cannot collect executes nowhere, while
    // still looking like coverage to anyone reading the file tree. apps/web had
    // one: a React hook test under app/, excluded by an include glob of
    // lib/**/*.test.ts, carrying its own note that it needed devDependencies
    // nobody had added. The gate said nothing for as long as it existed.
    const onDisk = testFilesUnder(w.dir)
    const collected = total ? Number(total[1]) : (files ? Number(files[1]) : 0)
    if (onDisk.length !== collected) {
      record(`test files collected ${w.folder}`, false,
        `${onDisk.length} on disk, ${collected} collected — ${onDisk.length - collected} RUN NOWHERE`)
      console.log(`\n  --- ${w.folder}: every test file on disk ---`)
      for (const f of onDisk) console.log('  ' + f)
      console.log(`  --- vitest collected ${collected} of them; check the include globs ---\n`)
    }
    if (!ok) {
      console.log(`\n  --- ${w.folder} vitest output (last 30 lines) ---`)
      for (const line of plain(r.out).trimEnd().split('\n').slice(-30)) console.log('  ' + line)
      console.log(`  --- ${w.folder} vitest exit code: ${r.code} ---\n`)
    }
  }
}
// ── production builds ───────────────────────────────────────────────────────
// Each app's own Next binary, and a route table to prove it compiled pages
// rather than exiting early.
if (want('build')) {
  console.log('\nproduction builds (each app, its own next binary)')
  for (const app of ws.apps) {
    const bin = join(app.dir, 'node_modules/next/dist/bin/next')
    if (!existsSync(bin)) { record(`build ${app.name}`, false, 'no next binary in this app'); continue }
    const r = await run('node', [bin, 'build'], app.dir)
    const routes = (plain(r.out).match(/^[┌├└]\s+[ƒ○●λ]/gm) ?? []).length
    const buildOk = r.code === 0 && routes > 0
    const why = routes === 0 && r.code === 0
      ? 'exited 0 but compiled no routes'
      : firstError(r.out)
    record(`build ${app.name}`, buildOk, buildOk ? `${routes} routes` : `exit ${r.code} — ${why}`)
    if (!buildOk) {
      // Next prints a bare "Error:" and puts the cause on the lines BELOW it,
      // so the old single-line regex reported "Error: " and nothing else — a
      // failure with no cause, which is the one thing a release gate must
      // never produce. Print what the build actually said.
      console.log(`\n  --- ${app.name} build output (last 40 lines) ---`)
      for (const line of plain(r.out).trimEnd().split('\n').slice(-40)) console.log('  ' + line)
      console.log(`  --- ${app.name} build exit code: ${r.code} ---\n`)
    }
  }
}

// ── verdict ─────────────────────────────────────────────────────────────────
const bad = results.filter((r) => !r.ok)
console.log(`\n${'─'.repeat(70)}`)
if (results.length === 0) {
  console.log('NOTHING RAN. Pass no arguments to run everything, or: types | tests | build')
  process.exit(2)
}
console.log(bad.length === 0
  ? `VERIFIED — ${results.length} checks, all passed`
  : `NOT VERIFIED — ${bad.length} of ${results.length} failed:\n${bad.map((b) => `  ${b.name}: ${b.detail}`).join('\n')}`)
console.log(`${'─'.repeat(70)}\n`)
process.exit(bad.length === 0 ? 0 : 1)
