// ─── CaseHeader ──────────────────────────────────────────────────────────────
// Who this case is, who is responsible for it, and where it stands — the three
// things a practitioner needs before reading anything else.
//
// The client is shown by PSEUDONYM ONLY. apps/care already works
// pseudonymously (see the reasoning route and the review pack builder), and
// the workspace must not be the surface that reintroduces a legal name into
// practitioner view. The earlier fixture passed an invented NAME into the
// pseudonym slot, which read fine in a demo and would have been exactly that
// regression in production — so the heading is now the deterministic
// reference itself and there is no name prop to pass.
//
// Every optional field is `| null` rather than a string with a friendly
// default. A clinical surface that prints a plausible stage or review date it
// does not actually hold is worse than one that says nothing: the practitioner
// cannot tell the difference between a real value and a filled-in blank.

import { T, FONT_DISPLAY } from './caseTheme'

const STATUS_LABEL: Record<string, string> = {
  in_care: 'In care',
  awaiting_review: 'Awaiting review',
  closed: 'Closed',
  intake_complete: 'Intake complete',
  active: 'Active',
}

/** One rendering for every unestablished value, so a blank is never mistaken
 *  for a real answer and never silently reads as zero or "none". */
function NotEstablished() {
  return <span style={{ color: T.muted, fontStyle: 'italic' }}>Not established</span>
}

export function CaseHeader({
  reference, ageBand, lead, leadCredential, leadRole, stage, status, nextReview,
}: {
  reference: string
  ageBand?: string | null
  lead?: string | null
  leadCredential?: string | null
  leadRole?: string | null
  stage?: string | null
  status: string
  nextReview?: string | null
}) {
  return (
    <header style={{ padding: '28px 0 20px' }}>
      <p style={{ fontSize: '11px', letterSpacing: '0.14em', textTransform: 'uppercase', color: T.muted, margin: '0 0 6px' }}>
        {ageBand ? `Client · pseudonymous · age ${ageBand}` : 'Client · pseudonymous'}
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '12px', marginBottom: '10px' }}>
        <h1 style={{ fontFamily: FONT_DISPLAY, fontSize: '30px', lineHeight: 1.1, color: T.text, margin: 0 }}>
          {reference}
        </h1>
        {/* Status carries a word, not only a colour. An unmapped status is
            shown verbatim rather than hidden — an unknown state the
            practitioner can see beats one the header quietly swallows. */}
        <span style={{
          fontSize: '11.5px', padding: '3px 10px', borderRadius: '999px',
          background: T.sunken, border: `1px solid ${T.border}`, color: T.text2,
        }}>
          {STATUS_LABEL[status] ?? status}
        </span>
      </div>

      <dl style={{
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
        gap: '14px 28px', margin: 0, maxWidth: '860px',
      }}>
        <div>
          <dt style={{ fontSize: '11px', color: T.muted, margin: '0 0 2px' }}>
            {leadRole ?? 'Lead Responsible Practitioner'}
          </dt>
          <dd style={{ fontSize: '14px', color: T.text, margin: 0 }}>
            {lead ?? <span style={{ color: T.muted, fontStyle: 'italic' }}>Not yet assigned</span>}
          </dd>
          {leadCredential && (
            <dd style={{ fontSize: '12px', color: T.muted, margin: '2px 0 0' }}>{leadCredential}</dd>
          )}
        </div>
        <div>
          <dt style={{ fontSize: '11px', color: T.muted, margin: '0 0 2px' }}>Stage</dt>
          <dd style={{ fontSize: '14px', color: T.text, margin: 0 }}>{stage ?? <NotEstablished />}</dd>
        </div>
        <div>
          <dt style={{ fontSize: '11px', color: T.muted, margin: '0 0 2px' }}>Next review</dt>
          <dd style={{ fontSize: '14px', color: T.text, margin: 0 }}>{nextReview ?? <NotEstablished />}</dd>
        </div>
      </dl>
    </header>
  )
}
