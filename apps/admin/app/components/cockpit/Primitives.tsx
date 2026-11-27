// ─── Admin Cockpit presentation primitives ───────────────────────────────────
//
// Shared chrome for People, Person detail, the Case team panel and the switch.
//
// WHY THE SUBPATH IMPORT BELOW
//
// These components are used by client components (SlotPanel), so everything
// they import must be safe to put in a browser bundle. The db package's ROOT
// barrel re-exports next/headers and node:crypto and is server-only; importing
// the authority constants through it would break the production build while
// type-checking and the dev server both stayed silent. `cockpit/authority` is
// a pure module with no imports, which is exactly why it exists.
//
// The glossary it provides is LABELLING, NOT LOGIC: nothing branches on it,
// and a code it has never seen is shown verbatim rather than hidden, because
// an unrecognised blocker is information and swallowing it would be the one
// failure mode that matters.

import {
  AUTHORITY_LABEL, AUTHORITY_IS_CURRENT, BLOCKER_TEXT,
  type AuthorityState,
} from '@natural-intelligence/db/cockpit/authority'

export { BLOCKER_TEXT }

export const TONES = {
  neutral: { bg: '#F1ECE2', fg: '#4A544C', bd: '#DED5C6' },
  good:    { bg: '#E8F1E6', fg: '#2E4636', bd: '#BFD6BB' },
  warn:    { bg: '#FBEEE0', fg: '#7A4E12', bd: '#E6C79A' },
  test:    { bg: '#FDF6E6', fg: '#6B4E12', bd: '#D9A93E' },
  bad:     { bg: '#FBEAE7', fg: '#7A2318', bd: '#E3B3AA' },
  unknown: { bg: '#EFEFF2', fg: '#4A4A55', bd: '#CFCFD8' },
} as const

export type Tone = keyof typeof TONES

export function Pill({ children, tone = 'neutral', title }: {
  children: React.ReactNode
  tone?: Tone
  title?: string
}) {
  const t = TONES[tone]
  return (
    <span
      title={title}
      className="inline-block text-[11px] leading-none px-2 py-1 rounded-full whitespace-nowrap"
      style={{ background: t.bg, color: t.fg, border: `1px solid ${t.bd}` }}
    >
      {children}
    </span>
  )
}

const AUTHORITY_TONE: Record<AuthorityState, Tone> = {
  ELIGIBLE: 'good',
  OVERRIDE_ACTIVE: 'test',
  WOULD_BE_ELIGIBLE: 'neutral',
  NOT_ELIGIBLE: 'warn',
  NEVER_PERMITTED: 'bad',
  UNKNOWN: 'unknown',
}

/**
 * The five distinguishable authority states, plus an honest "cannot tell".
 *
 * A hypothetical is drawn differently from current authority AND says so in
 * words — the colour alone would not be enough, and a Founder reading quickly
 * must not be able to mistake "would be" for "is".
 */
export function AuthorityBadge({ state, compact = false }: {
  state: AuthorityState
  compact?: boolean
}) {
  const hypothetical = state === 'WOULD_BE_ELIGIBLE'
  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap">
      <span
        className="inline-block text-[11.5px] leading-none px-2 py-1 rounded whitespace-nowrap"
        style={{
          background: TONES[AUTHORITY_TONE[state]].bg,
          color: TONES[AUTHORITY_TONE[state]].fg,
          border: hypothetical
            ? `1px dashed ${TONES[AUTHORITY_TONE[state]].bd}`
            : `1px solid ${TONES[AUTHORITY_TONE[state]].bd}`,
          fontStyle: hypothetical ? 'italic' : undefined,
          fontWeight: AUTHORITY_IS_CURRENT[state] ? 600 : 400,
        }}
      >
        {AUTHORITY_LABEL[state]}
      </span>
      {!compact && hypothetical && (
        <span className="text-[11px]" style={{ color: '#8A6B22' }}>
          hypothetical — not current authority
        </span>
      )}
      {!compact && state === 'UNKNOWN' && (
        <span className="text-[11px]" style={{ color: '#7A2318' }}>
          the spine could not be asked
        </span>
      )}
    </span>
  )
}

export function BlockerList({ blockers, scope }: {
  blockers: readonly string[]
  /** The database override scope. Omitted when it could not be read, in which
   *  case no blocker is marked either way rather than being guessed. */
  scope?: readonly string[]
}) {
  if (blockers.length === 0) {
    return <span className="text-[12.5px]" style={{ color: '#2E4636' }}>Nothing outstanding</span>
  }
  return (
    <ul className="space-y-1">
      {blockers.map((b) => {
        const known = BLOCKER_TEXT[b]
        const inScope = scope ? scope.includes(b) : null
        return (
          <li key={b} className="text-[12.5px] leading-snug flex items-start gap-2">
            <span
              aria-hidden
              className="inline-block flex-shrink-0 rounded-full mt-[6px]"
              style={{
                width: 6, height: 6,
                background: inScope === null ? '#A0A0AA' : inScope ? '#B8862B' : '#C0392B',
              }}
            />
            <span>
              <span style={{ color: '#3A4A3E' }}>{known ?? b}</span>
              {/* An unrecognised code is still shown, exactly as the database
                  wrote it. Better an ugly code than a silent omission. */}
              {!known && (
                <span className="ml-1 text-[11px]" style={{ color: '#8A6B22' }}>
                  (unrecognised code — shown verbatim)
                </span>
              )}
              {inScope === false && (
                <span className="ml-1 text-[11px]" style={{ color: '#C0392B' }}>
                  outside override scope
                </span>
              )}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** A label/value row. NULL is rendered as "Not established" — never blank,
 *  never zero, never inferred. */
export function Field({ label, value, hint }: {
  label: string
  value: React.ReactNode
  hint?: string
}) {
  const empty = value === null || value === undefined || value === ''
  return (
    <div className="py-2" style={{ borderBottom: '1px solid #EFE8DA' }}>
      <dt className="text-[11px] uppercase tracking-wide" style={{ color: '#7A8A7E' }}>
        {label}
      </dt>
      <dd className="text-[13.5px] mt-0.5" style={{ color: empty ? '#8A6B22' : '#2A3A2E' }}>
        {empty ? <em>Not established</em> : value}
      </dd>
      {hint && <p className="text-[11px] mt-0.5" style={{ color: '#8A8A8A' }}>{hint}</p>}
    </div>
  )
}

export function SectionCard({ title, subtitle, children, actions }: {
  title: string
  subtitle?: string
  children: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <section className="rounded-xl border bg-surface-raised mb-5"
      style={{ borderColor: '#E0D4BE' }}
    >
      <header
        className="px-5 py-3.5 flex flex-wrap items-baseline gap-x-3 gap-y-1"
        style={{ borderBottom: '1px solid #EFE8DA' }}
      >
        <h2 className="text-[15px] font-semibold" style={{ color: '#2A3A2E' }}>{title}</h2>
        {subtitle && (
          <p className="text-[12.5px]" style={{ color: '#6A7A6E' }}>{subtitle}</p>
        )}
        {actions && <div className="ml-auto">{actions}</div>}
      </header>
      <div className="px-5 py-4">{children}</div>
    </section>
  )
}

/** Shown wherever an action is withheld. It states the reason, because a
 *  disabled control with no explanation is indistinguishable from a bug. */
export function WithheldNotice({ reason }: { reason: string }) {
  return (
    <div
      role="note"
      className="rounded-lg px-4 py-3 text-[12.5px] leading-relaxed"
      style={{ background: '#FBEAE7', border: '1px solid #E3B3AA', color: '#7A2318' }}
    >
      {reason}
    </div>
  )
}
