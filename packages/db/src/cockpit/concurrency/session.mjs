// ─── One psql session, held open ────────────────────────────────────────────
//
// Extracted from matrix.mjs so more than one harness can hold real, separate
// connections. That is the whole point: a sequence of psql invocations is not
// concurrency, and two statements that never overlap cannot race. Each
// instance is one long-lived psql process, so a statement can be FIRED and
// left unsettled while another connection acts on the same rows.
//
// matrix.mjs still owns the A-H scenarios and imports this. Nothing about its
// behaviour changed, and it is re-run after the extraction to prove that
// rather than assume it.

import { spawn } from 'node:child_process'
import {
  PGHOST as DEFAULT_HOST, PGPORT as DEFAULT_PORT,
  PGUSER as DEFAULT_USER, PGDATABASE as DEFAULT_DATABASE,
} from './chainSchema.mjs'

const stamp = () => new Date().toISOString().slice(11, 23)

let seq = 0

export class Session {
  /**
   * @param name  label used in the log
   * @param conn  {host, port, user, database} — PASS THESE. The defaults are
   *              chainSchema's, and a harness with its own database name must
   *              say so, or every connection silently goes somewhere else.
   */
  constructor(name, conn = {}) {
    this.name = name
    const host = conn.host ?? DEFAULT_HOST
    const port = conn.port ?? DEFAULT_PORT
    const user = conn.user ?? DEFAULT_USER
    const database = conn.database ?? DEFAULT_DATABASE
    this.target = `${user}@${host}:${port}/${database}`
    this.log = []
    this.proc = spawn('psql', [
      '-X', '-q', '-A', '-t', '-F', '|',
      '-h', host, '-p', port, '-U', user, '-d', database,
    ], { stdio: ['pipe', 'pipe', 'pipe'] })
    this.out = ''
    this.err = ''
    this.proc.stdout.on('data', (d) => { this.out += d.toString() })
    this.proc.stderr.on('data', (d) => { this.err += d.toString() })
    this.exited = new Promise((r) => this.proc.on('exit', r))
    // If psql exits before anything settles, every later wait would read as
    // "blocked" — a lock wait and a failed connection are not the same thing
    // and must not look the same.
    this.died = null
    this.proc.on('exit', (code) => {
      if (code !== 0) this.died = `psql exited ${code} for ${this.target}: ${this.err.trim().slice(0, 200)}`
    })
  }

  /** Issue SQL without waiting. Returns a settle function. */
  fire(sql, label) {
    const token = `__NI_${++seq}__`
    const atOut = this.out.length
    const atErr = this.err.length
    const started = Date.now()
    this.log.push(`${stamp()}  ${this.name}  → ${label ?? sql.slice(0, 60)}`)
    this.proc.stdin.write(`${sql}\n\\echo ${token}\n\\warn ${token}\n`)

    const done = () => this.out.includes(token) && this.err.includes(token)

    return async (timeoutMs = 20000) => {
      const deadline = Date.now() + timeoutMs
      while (!done()) {
        if (this.died) {
          return { rows: [], error: this.died, blocked: false, waitedMs: Date.now() - started }
        }
        if (Date.now() > deadline) {
          return { rows: [], error: null, blocked: true, waitedMs: Date.now() - started }
        }
        await new Promise((r) => setTimeout(r, 4))
      }
      const o = this.out.slice(atOut).split(token)[0]
      const e = this.err.slice(atErr).split(token)[0]
      const waitedMs = Date.now() - started
      this.log.push(`${stamp()}  ${this.name}  ← returned after ${waitedMs}ms`)

      // psql writes NOTICE and WARNING to stderr too. Treating every byte of
      // stderr as a failure would have scored a routine `drop ... cascade`
      // notice as a broken schema build.
      const failing = e
        .split('\n')
        .filter((l) => /^(ERROR|FATAL|PANIC):/.test(l.trim()))
        .join('\n')
        .trim()

      return {
        rows: o.split('\n').map((l) => l.trim()).filter(Boolean),
        error: failing || null,
        notices: e.trim() || null,
        blocked: false,
        waitedMs,
      }
    }
  }

  async exec(sql, label) {
    const settle = this.fire(sql, label)
    return settle()
  }

  /** Is the fired statement still waiting after `ms`? null means yes. */
  async stillBlocked(settle, ms = 900) {
    const r = await settle(ms)
    return r.blocked ? null : r
  }

  async close() {
    try { this.proc.stdin.write('\\q\n'); this.proc.stdin.end() } catch { /* gone */ }
    await Promise.race([this.exited, new Promise((r) => setTimeout(r, 2000))])
  }
}
