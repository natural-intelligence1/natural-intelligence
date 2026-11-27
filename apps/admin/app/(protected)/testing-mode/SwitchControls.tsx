'use client'

import { useState, useTransition } from 'react'
import type { TestingModeStatus } from '@natural-intelligence/db'
import { setTestingMode, setNewCaseDefault, type ActionResult } from '@/app/actions/cockpit'

// ─── The switch controls ─────────────────────────────────────────────────────
//
// ASYMMETRIC, AND THAT IS THE SAFETY PROPERTY.
//
//   ON   can be unavailable. In Production it is, and the reason is stated.
//   OFF  is never unavailable. Not when the state is unknown, not when the
//        environment cannot be determined, not in Production.
//
// Every condition that might tempt one to disable the OFF control is a
// condition in which somebody is most likely to need it. So it has no
// `disabled` branch at all beyond the in-flight guard, and that is intentional
// rather than an omission.
//
// The server action re-checks both the administrator and the environment.
// Nothing here is a security boundary; it is the honest presentation of one.

export function SwitchControls({
  status, newCasesDefaultTest, enablingAvailable, environmentLabel,
}: {
  status: TestingModeStatus
  newCasesDefaultTest: boolean | null
  enablingAvailable: boolean
  environmentLabel: string
}) {
  const [result, setResult] = useState<ActionResult | null>(null)
  const [pending, startTransition] = useTransition()

  function run(action: (fd: FormData) => Promise<ActionResult>, entries: Record<string, string>) {
    const fd = new FormData()
    for (const [k, v] of Object.entries(entries)) fd.set(k, v)
    startTransition(async () => setResult(await action(fd)))
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5">
        {/* ── OFF. Always available. ──────────────────────────────────── */}
        <button
          type="button"
          disabled={pending}
          onClick={() => run(setTestingMode, { enabled: 'false' })}
          className="text-[13px] font-medium px-4 py-2 rounded"
          style={{
            background: status === 'off' ? '#E8F1E6' : '#2E4636',
            color: status === 'off' ? '#2E4636' : '#F4ECDD',
            border: status === 'off' ? '1px solid #BFD6BB' : 'none',
            minHeight: 40,
          }}
        >
          {pending ? 'Working…' : status === 'off' ? 'Already off — withdraw again' : 'Turn testing mode OFF'}
        </button>

        {/* ── ON. Unavailable in Production, with the reason given. ───── */}
        {enablingAvailable ? (
          <button
            type="button"
            disabled={pending || status === 'on'}
            onClick={() => run(setTestingMode, { enabled: 'true' })}
            className="text-[13px] font-medium px-4 py-2 rounded"
            style={{
              background: status === 'on' ? '#FDF6E6' : '#FFFDF9',
              color: '#6B4E12',
              border: '1px solid #D9A93E',
              minHeight: 40,
              cursor: status === 'on' ? 'default' : 'pointer',
            }}
          >
            {status === 'on' ? 'Testing mode is on' : 'Turn testing mode ON'}
          </button>
        ) : (
          <span
            className="text-[12.5px] px-3.5 py-2 rounded inline-flex items-center"
            style={{
              background: '#F1ECE2', border: '1px dashed #DED5C6',
              color: '#6A7A6E', minHeight: 40,
            }}
            title="Enabling is withheld in Production by design"
          >
            Enabling is not available in {environmentLabel}
          </span>
        )}

        <span className="text-[11.5px]" style={{ color: '#8A8A8A' }}>
          Turning it off is always available.
        </span>
      </div>

      {/* ── New-case default ────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <span className="text-[12.5px]" style={{ color: '#6A7A6E' }}>
          New cases are designated{' '}
          <strong>
            {newCasesDefaultTest === null
              ? 'unknown'
              : newCasesDefaultTest ? 'test data' : 'live data'}
          </strong>
        </span>
        <button
          type="button"
          disabled={pending || newCasesDefaultTest === null}
          onClick={() => run(setNewCaseDefault, {
            defaultTest: newCasesDefaultTest ? 'false' : 'true',
          })}
          className="text-[12.5px] px-3 py-1.5 rounded border"
          style={{
            borderColor: '#DED5C6', background: '#FFFDF9', color: '#2E4636', minHeight: 36,
          }}
        >
          {newCasesDefaultTest === null
            ? 'Cannot change — state unknown'
            : newCasesDefaultTest
              ? 'Switch new cases to live data'
              : 'Switch new cases to test data'}
        </button>
      </div>

      {result && (
        <div
          role="status"
          className="rounded-lg px-4 py-3 text-[12.5px] leading-relaxed"
          style={
            result.ok
              ? { background: '#E8F1E6', border: '1px solid #BFD6BB', color: '#2E4636' }
              : { background: '#FDF6E6', border: '1px solid #D9A93E', color: '#6B4E12' }
          }
        >
          {result.message}
        </div>
      )}
    </div>
  )
}
