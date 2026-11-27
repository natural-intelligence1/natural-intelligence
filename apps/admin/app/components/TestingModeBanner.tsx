// ─── Persistent testing-mode banner ──────────────────────────────────────────
// Shown on every protected Admin surface.
//
// IT REFLECTS THE DATABASE AND NOTHING ELSE.
//
// No localStorage, no cookie, no environment flag, no client state. The switch
// is read server-side on each render from the one row that actually grants
// authority, so the banner cannot say OFF while the database says ON.
//
// THREE STATES, AND WHY OFF IS NOT SILENT
//
//   ON       amber. Overrides are live.
//   OFF      a slim confirmation strip. Normal authority, positively stated.
//   UNKNOWN  a prominent warning. The state could not be established.
//
// An earlier version rendered nothing when the switch was off, and treated a
// failed read as off. That is the one arrangement that must never ship: the
// database keeps granting overrides whether or not this read succeeds, so a
// failed read would have hidden live override authority behind a calm,
// ordinary-looking page.
//
// OFF is therefore drawn too. Every successful read leaves a visible mark, so
// a blank page edge means the banner itself did not render — a fault worth
// noticing — rather than "nothing to worry about".
//
// It is a plain server component handed already-resolved state, so there is no
// hydration gap in which it could flash the wrong answer.

// The pure subpath, not the root barrel: the barrel re-exports next/headers and
// node:crypto, and this component is reachable from client-rendered trees.
import {
  TESTING_MODE_UNKNOWN_REASON, type TestingModeState,
} from '@natural-intelligence/db/cockpit/authority'

const GOLD = {
  bg: '#FDF6E6', border: '#D9A93E', ink: '#6B4E12',
  inkMuted: '#8A6B22', dot: '#B8862B',
} as const

const CALM = {
  bg: '#F7F5F0', border: '#E0D4BE', ink: '#55624F', dot: '#7A9A7E',
} as const

const ALARM = {
  bg: '#FBEAE7', border: '#C0392B', ink: '#7A2318',
  inkMuted: '#95412F', dot: '#C0392B',
} as const

function formatWhen(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

export function TestingModeBanner({ state }: { state: TestingModeState }) {
  // ── UNKNOWN ────────────────────────────────────────────────────────────────
  // Loud, and role="alert" rather than "status": this interrupts, because an
  // administrator must not keep assigning roles while nobody knows whether
  // override authority is live.
  if (state.status === 'unknown') {
    return (
      <div
        role="alert"
        className="w-full px-4 py-3"
        style={{ background: ALARM.bg, borderBottom: `3px solid ${ALARM.border}` }}
      >
        <div className="max-w-[1400px] mx-auto flex flex-wrap items-start gap-x-3 gap-y-1">
          <span
            aria-hidden
            className="inline-block flex-shrink-0 rounded-full mt-[5px]"
            style={{ width: 10, height: 10, background: ALARM.dot }}
          />
          <div className="min-w-0">
            <p
              className="text-[13px] font-bold tracking-[0.04em] uppercase"
              style={{ color: ALARM.ink }}
            >
              Testing-mode status unknown
            </p>
            <p className="text-[13px] mt-0.5" style={{ color: ALARM.ink }}>
              {TESTING_MODE_UNKNOWN_REASON}
            </p>
            <p className="text-[12px] mt-1" style={{ color: ALARM.inkMuted }}>
              Database enforcement is unaffected and remains authoritative — the spine
              still refuses anything it would normally refuse. What cannot be established
              is what this screen is allowed to tell you.
              {state.readError ? ` Read failure: ${state.readError}` : ''}
            </p>
          </div>
        </div>
      </div>
    )
  }

  // ── ON ─────────────────────────────────────────────────────────────────────
  if (state.status === 'on') {
    const changed = formatWhen(state.changedAt)
    return (
      <div
        role="status"
        aria-live="polite"
        className="w-full px-4 py-2.5"
        style={{ background: GOLD.bg, borderBottom: `2px solid ${GOLD.border}` }}
      >
        <div className="max-w-[1400px] mx-auto flex flex-wrap items-center gap-x-3 gap-y-1">
          <span
            aria-hidden
            className="inline-block flex-shrink-0 rounded-full"
            style={{ width: 9, height: 9, background: GOLD.dot }}
          />
          <span
            className="text-[13px] font-semibold tracking-[0.04em] uppercase"
            style={{ color: GOLD.ink }}
          >
            Pre-launch testing mode
          </span>
          <span className="text-[13px]" style={{ color: GOLD.ink }}>
            — Eligibility overrides enabled
          </span>
          <span className="text-[12px] ml-auto" style={{ color: GOLD.inkMuted }}>
            Designated test identities only, on designated test cases.
            {changed ? ` Switched on ${changed}` : ''}
            {state.changedByName ? ` by ${state.changedByName}` : ''}
          </span>
        </div>
      </div>
    )
  }

  // ── OFF ────────────────────────────────────────────────────────────────────
  // Deliberately quiet, but present. This strip is the evidence that the
  // switch was actually read and actually says off.
  return (
    <div
      role="status"
      className="w-full px-4 py-1.5"
      style={{ background: CALM.bg, borderBottom: `1px solid ${CALM.border}` }}
    >
      <div className="max-w-[1400px] mx-auto flex flex-wrap items-center gap-x-2.5">
        <span
          aria-hidden
          className="inline-block flex-shrink-0 rounded-full"
          style={{ width: 7, height: 7, background: CALM.dot }}
        />
        <span className="text-[12px]" style={{ color: CALM.ink }}>
          Normal authority — testing overrides off. Every eligibility verdict on these
          screens is genuine professional eligibility.
        </span>
      </div>
    </div>
  )
}
