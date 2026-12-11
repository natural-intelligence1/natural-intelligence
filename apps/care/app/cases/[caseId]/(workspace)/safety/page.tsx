// ─── Safety — the approved red-flag position for this case ───────────────────
//
// WHAT THIS REPLACES
//
// A NotYetAvailable placeholder. The brief asked that relevant safety
// information be visible to appropriately authorised practitioners, so a
// placeholder was the wrong answer once the catalogue existed.
//
// AUTHORITY
//
// None is established here, and that is deliberate rather than an omission.
// The (workspace) layout runs the database's own can_access_case_care_profile
// BEFORE any child renders — care link, team role, effective eligibility,
// consent, and a student's supervisor — and renders notFound() on refusal. A
// second gate here would be a second answer to a question the layout already
// answers, which is the duplication WP1-WP3 spent its time removing.
//
// WHY EVERY RULE READS "NOT ASKED" TODAY
//
// This page shows the truth and not a flattering version of it. The universal
// safety layer exists and is tested, but no client-facing block asks its
// questions yet, so nothing has been answered. The distinction the page is
// built around:
//
//     NOT ASKED      nobody has put the question
//     NOT SURE       asked, and the client was uncertain
//     NO             asked, and the client said no
//
// Only the third is a negative clinical finding. The approved guidance is
// explicit — "uncertainty about a red flag is treated as unresolved, not as a
// No" — and an absent row would quietly become a No, which is the exact
// failure this page exists to prevent. So all 24 appear, marked outstanding.

import type { Metadata } from 'next'
import {
  practitionerSafetyView, safetyBlockStatus, UNIVERSAL_SAFETY_SOURCE,
  APPROVED_CONDITION_TEXT, type SafetyAnswerRecord,
} from '@natural-intelligence/db/safety'
import { annexCatalogueItem } from '@natural-intelligence/db/cockpit'
import { T, FONT_DISPLAY } from '@/components/workspace/caseTheme'

export const metadata: Metadata = { title: 'Safety — NI Care' }

// The rows are derived from an approved catalogue and this case's recorded
// answers. Nothing is cached: a safety position served from a previous
// visitor's result is the one thing on this page that must always be fresh.
export const dynamic = 'force-dynamic'

/** No client-facing safety block writes answers yet, so there are none to read.
 *  Stated as an empty list rather than hidden behind a fixture — a fabricated
 *  "no red flags" row is the worst thing this page could display. */
const RECORDED_ANSWERS: readonly SafetyAnswerRecord[] = []

export default function Page({ params }: { params: { caseId: string } }) {
  const context = { surface: 'case_taking' as const, caseId: params.caseId }
  const rows = practitionerSafetyView(context, RECORDED_ANSWERS)
  const status = safetyBlockStatus(context, RECORDED_ANSWERS)

  const asked = rows.filter((r) => r.answer !== 'UNANSWERED')
  const needingReview = rows.filter((r) => r.entersReview)
  const withheld = status.conditionNotEstablishedItems

  return (
    <div style={{ maxWidth: 860 }}>
      <h1 style={{
        fontFamily: FONT_DISPLAY, fontSize: 28, color: T.text,
        margin: '0 0 6px', fontWeight: 400,
      }}>
        Safety
      </h1>
      <p style={{ color: T.muted, fontSize: 14, margin: '0 0 24px' }}>
        The {rows.length} approved red-flag rules that are asked independently of
        body system. Source: {UNIVERSAL_SAFETY_SOURCE.document}, validation
        closed {UNIVERSAL_SAFETY_SOURCE.date}.
      </p>

      {/* The honest summary. "0 needing review" out of nothing asked is not a
          clean bill of health, and the wording must not let it look like one. */}
      <div style={{
        background: status.coverage === 'complete' ? T.okBg : T.warnBg,
        border: `1px solid ${status.coverage === 'complete' ? T.okBorder : T.warnBorder}`,
        color: status.coverage === 'complete' ? T.okText : T.warnText,
        borderRadius: 10, padding: '14px 16px', marginBottom: 24, fontSize: 14,
      }}>
        <strong style={{ display: 'block', marginBottom: 4 }}>
          {asked.length === 0
            ? 'None of these questions has been asked yet'
            : `${asked.length} of ${rows.length} asked · ${needingReview.length} needing review`}
        </strong>
        {asked.length === 0
          ? 'This is not the same as the client having no red flags. The client-facing '
            + 'safety block is built but not yet presented, so every rule below is '
            + 'outstanding because nobody has put the question.'
          : 'Rules marked outstanding are unanswered or answered "not sure". '
            + 'Uncertainty about a red flag is unresolved, not a No.'}
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ textAlign: 'left', color: T.muted, fontSize: 11,
            textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            <th style={{ padding: '6px 8px 6px 0', width: 34 }}>#</th>
            <th style={{ padding: '6px 8px' }}>Red flag</th>
            <th style={{ padding: '6px 8px', width: 112 }}>Notice</th>
            <th style={{ padding: '6px 0 6px 8px', width: 104 }}>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const held = withheld.includes(r.item)
            // Timing is the catalogue's, not the row's: when a notice is due
            // is a property of the approved rule.
            const noticeWhen = annexCatalogueItem(r.item)?.noticeWhen
            return (
              <tr key={r.item} style={{ borderTop: `1px solid ${T.border}` }}>
                <td style={{ padding: '10px 8px 10px 0', color: T.muted,
                  fontVariantNumeric: 'tabular-nums' }}>
                  {r.item}
                </td>
                <td style={{ padding: '10px 8px', color: T.text }}>
                  {r.redFlag}
                  <span style={{ display: 'block', color: T.muted, fontSize: 12,
                    marginTop: 2 }}>
                    {r.bodySystem}
                  </span>
                </td>
                <td style={{ padding: '10px 8px', color: T.text2 }}>
                  {noticeWhen === 'NOW' ? 'At the answer' : 'At the end'}
                </td>
                <td style={{ padding: '10px 0 10px 8px' }}>
                  <span style={{
                    display: 'inline-block', padding: '2px 8px', borderRadius: 999,
                    fontSize: 11, whiteSpace: 'nowrap',
                    background: r.entersReview ? T.warnBg : T.sunken,
                    color: r.entersReview ? T.warnText : T.muted,
                    border: `1px solid ${r.entersReview ? T.warnBorder : T.border}`,
                  }}>
                    {r.entersReview ? 'Needs review'
                      : held ? 'Not applicable yet'
                      : r.outstanding ? 'Not asked' : 'No'}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>

      {withheld.length > 0 && (
        <p style={{ color: T.muted, fontSize: 13, marginTop: 20, lineHeight: 1.55 }}>
          <strong style={{ color: T.text2 }}>
            Items {withheld.join(', ')} are condition-gated.
          </strong>{' '}
          {APPROVED_CONDITION_TEXT} Until that is established either way they are
          neither asked nor ruled out, which is why this case&rsquo;s safety
          coverage reads incomplete rather than complete.
        </p>
      )}

      <p style={{ color: T.muted, fontSize: 12, marginTop: 16 }}>
        Emergency signposting reaches the client at the moment they answer and does
        not wait for this review.
      </p>
    </div>
  )
}
