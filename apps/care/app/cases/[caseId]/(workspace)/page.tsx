// ─── Case Overview ───────────────────────────────────────────────────────────
// The 30–60 second read: what has happened, what the person came with, and
// what needs the practitioner's attention.
//
// Ordered by what a practitioner needs first, not by what is easiest to
// render. Attention at the top, then the factual delta since they last
// looked, then the standing picture.
//
// EVERY FACT ON THIS PAGE NOW COMES FROM A TABLE.
//
// The earlier version rendered an invented set of concerns, an invented
// synopsis state, an invented safety count and an invented signed plan
// ("v2 signed · Amara Okafor · 18 Sep 2026"). As a shell being judged on
// hierarchy that was reasonable. Against a real case it is not a placeholder
// but a false statement about care the practitioner is responsible for, so
// the fixture is gone rather than conditionally bypassed.
//
// Nothing here ranks, scores or interprets. Concerns are the client's own
// words under the registry's own labels. Where NI genuinely cannot hold
// something — there is no synopsis table — the page says that, instead of
// showing an empty state that reads as "none recorded yet".
//
// Access was already decided by the layout's gate
// (can_access_case_care_profile). This page does not re-check it and must not:
// a second, slightly different check is how the two drift apart.

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createServerSupabaseClient, createAdminClient } from '@natural-intelligence/db'
import {
  loadCaseUpdates, buildSinceLastReviewView, provenanceLabel, CLIENT_UPDATE_WRITE_PATH,
  loadCaseWorkspaceHeader, loadCaseOverviewFacts,
} from '@natural-intelligence/db/careRecord'
import { T, FONT_DISPLAY } from '@/components/workspace/caseTheme'

export const dynamic = 'force-dynamic'

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function Block({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: '34px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '12px', flexWrap: 'wrap' }}>
        <h2 style={{ fontFamily: FONT_DISPLAY, fontSize: '19px', color: T.text, margin: 0 }}>{title}</h2>
        {note && <span style={{ fontSize: '12px', color: T.muted }}>{note}</span>}
      </div>
      {children}
    </section>
  )
}

/** One rendering for "NI cannot hold this yet", distinct from "none recorded". */
function NotSupported({ what }: { what: string }) {
  return (
    <p style={{
      fontSize: '12.5px', color: T.muted, margin: 0, lineHeight: 1.55,
      background: T.sunken, border: `1px solid ${T.border}`, borderRadius: '6px', padding: '10px 12px',
    }}>
      {what}
    </p>
  )
}

export default async function CaseOverviewPage({ params }: { params: { caseId: string } }) {
  const acting = createServerSupabaseClient()
  const service = createAdminClient()

  // The header is re-obtained rather than passed down: a Next layout cannot
  // hand props to its children. It is the SAME gated call, so this page
  // cannot render for a case the layout would have refused.
  const gated = await loadCaseWorkspaceHeader(acting, service, params.caseId)
  if (gated.state === 'refused') notFound()

  const facts = await loadCaseOverviewFacts(service, gated.header)
  const base = `/cases/${params.caseId}`

  // Read as the practitioner, so row-level security applies to clinical
  // content exactly as it does everywhere else.
  const live = await loadCaseUpdates(acting, params.caseId).catch(() => [])

  // No review has been recorded against this case, so there is no cutoff to
  // apply and `null` means "everything there is". Inventing a cutoff would
  // silently hide events from before a date that never happened.
  const delta = buildSinceLastReviewView(live, null)

  const standing = [
    {
      k: 'Factual Synopsis',
      v: facts.synopsisSupported ? '—' : 'Not available',
      sub: facts.synopsisSupported ? '' : 'No synopsis record exists in this schema',
      href: `${base}/synopsis`,
    },
    {
      k: 'Safety',
      v: facts.safety.items === 0 ? 'No items recorded' : `${facts.safety.items} item(s)`,
      sub: facts.safety.items === 0
        ? 'From the Intake red-flag catalogue'
        : `${facts.safety.unacknowledged} not acknowledged`,
      href: `${base}/safety`,
    },
    {
      k: 'Plan / Protocol',
      v: facts.plan.state === 'signed' ? `v${facts.plan.version} signed`
        : facts.plan.state === 'draft' ? `v${facts.plan.version} draft`
        : 'None',
      sub: facts.plan.signedAt ? formatWhen(facts.plan.signedAt) : 'Nothing signed on this case',
      href: `${base}/plan`,
    },
  ]

  return (
    <>
      {/* ── Needs attention ─────────────────────────────────────────────── */}
      <Block title="Needs your attention">
        {facts.outstandingWork.length === 0 ? (
          <p style={{ fontSize: '13.5px', color: T.muted, margin: 0 }}>Nothing outstanding on this case.</p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {facts.outstandingWork.map((w) => (
              <li
                key={w.id}
                style={{
                  display: 'flex', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap',
                  background: w.overdue ? T.warnBg : T.card,
                  border: `1px solid ${w.overdue ? T.warnBorder : T.border}`,
                  borderRadius: '8px', padding: '12px 14px',
                }}
              >
                <span style={{ fontSize: '13.5px', color: T.text, textTransform: 'capitalize' }}>{w.label}</span>
                <span style={{ fontSize: '12.5px', color: w.overdue ? T.warnText : T.muted }}>
                  {w.dueAt ? `Due ${formatWhen(w.dueAt)}` : `Status: ${w.status}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Block>

      {/* ── Since last review — the factual delta ───────────────────────── */}
      <Block
        title="Recorded on this case"
        note={`${delta.review.count} item(s) · ${delta.clientReportedCount} client reported`}
      >
        {delta.nothingChanged ? (
          <p style={{ fontSize: '13.5px', color: T.muted, margin: 0 }}>
            Nothing has been recorded against this case yet.
          </p>
        ) : (
          delta.review.sections.map((section) => (
            <div key={section.kind} style={{ marginBottom: '20px' }}>
              {/* The builder's own label and grouping, not this page's. */}
              <h3 style={{
                fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.1em',
                color: T.muted, margin: '0 0 8px', fontWeight: 500,
              }}>
                {section.label}
              </h3>
              <ol style={{ listStyle: 'none', padding: 0, margin: 0, borderLeft: `1px solid ${T.border}` }}>
                {section.entries.map((u) => (
                  <li key={u.id} style={{ position: 'relative', padding: '0 0 16px 18px' }}>
                    <span
                      aria-hidden
                      style={{
                        position: 'absolute', left: '-4px', top: '6px', width: '7px', height: '7px',
                        borderRadius: '50%', background: T.gold,
                      }}
                    />
                    <p style={{ fontSize: '13.5px', color: T.text, margin: '0 0 2px', lineHeight: 1.5 }}>
                      {u.statement}
                    </p>
                    {/* A before-and-after is shown as two values, never as a
                        change the practitioner has not yet seen interpreted. */}
                    {u.previousValue && u.newValue && (
                      <p style={{ fontSize: '12px', color: T.text2, margin: '0 0 2px' }}>
                        {u.previousValue} → {u.newValue}
                      </p>
                    )}
                    <p style={{ fontSize: '11.5px', color: T.muted, margin: 0 }}>
                      {formatWhen(u.at)} · {provenanceLabel(u)}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          ))
        )}

        {/* The honest part. A practitioner must be able to tell "the client has
            said nothing" from "the client has no way to tell us anything". */}
        {delta.clientWritesUnavailable && (
          <p style={{
            fontSize: '11.5px', color: T.muted, margin: '14px 0 0', lineHeight: 1.5,
            background: T.sunken, border: `1px solid ${T.border}`, borderRadius: '6px', padding: '10px 12px',
          }}>
            <strong style={{ color: T.goldInk, fontWeight: 600 }}>Live case events · </strong>
            read from case_events under row-level security.
            {' '}Clients cannot yet record an update themselves: {CLIENT_UPDATE_WRITE_PATH.what}
            {delta.unattributedCount > 0 && (
              <>
                {' '}
                {delta.unattributedCount} line(s) could not be attributed to a named person —
                recorded before attribution existed, or the person has since been erased.
              </>
            )}
          </p>
        )}
      </Block>

      {/* ── What they came with ─────────────────────────────────────────── */}
      <Block title="What they came with" note="in their own words, from the Intake">
        {facts.intake === null ? (
          <NotSupported what="No completed Intake is linked to this case, so there is nothing the client has told NI in their own words yet." />
        ) : facts.concerns.length === 0 ? (
          <NotSupported what={`The linked Intake has ${facts.intake.answeredCount} of ${facts.intake.questionCount} questions answered, but none of them are the written concerns shown here.`} />
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {facts.concerns.map((x) => (
              <li key={x.label} style={{ borderLeft: `2px solid ${T.border}`, paddingLeft: '14px' }}>
                <p style={{ fontSize: '12px', color: T.muted, margin: '0 0 3px' }}>
                  {x.label}{x.answeredAt ? ` · ${formatWhen(x.answeredAt)}` : ''}
                </p>
                <p style={{ fontSize: '14px', color: T.text, margin: 0, fontStyle: 'italic', lineHeight: 1.5 }}>
                  &ldquo;{x.inOwnWords}&rdquo;
                </p>
              </li>
            ))}
          </ul>
        )}
      </Block>

      {/* ── Where the case stands ───────────────────────────────────────── */}
      <Block title="Where this case stands">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
          {standing.map((s) => (
            <Link
              key={s.k}
              href={s.href}
              style={{
                textDecoration: 'none', background: T.card, border: `1px solid ${T.border}`,
                borderRadius: '8px', padding: '12px 14px', display: 'block',
              }}
            >
              <p style={{ fontSize: '11px', color: T.muted, margin: '0 0 3px' }}>{s.k}</p>
              <p style={{ fontSize: '14px', color: T.text, margin: 0 }}>{s.v}</p>
              {s.sub && <p style={{ fontSize: '11.5px', color: T.muted, margin: '2px 0 0' }}>{s.sub}</p>}
            </Link>
          ))}
        </div>
      </Block>
    </>
  )
}
