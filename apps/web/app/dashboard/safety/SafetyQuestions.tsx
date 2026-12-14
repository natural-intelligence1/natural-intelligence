// ─── apps/web/app/dashboard/safety/SafetyQuestions.tsx ───────────────────────
// The client-facing safety block.
//
// ── THE NOTICE DOES NOT WAIT FOR ANYTHING ───────────────────────────────────
//
// setNotice() runs BEFORE the save is called, from approved wording already
// in this bundle. No network, no consent check, no review state. Someone who
// has just reported crushing chest pain reads "call 999" immediately, whether
// or not their answer reaches the record.
//
// The save then happens, and its OUTCOME is reported separately. An answer
// that failed to save says so, in plain words, next to a notice that still
// stands. The combination that must never occur is a saved answer with no
// notice — which is why the order is this way round and a test pins it.
//
// ── NOTHING HERE BLOCKS (CV07) ──────────────────────────────────────────────
//
// "No rule pauses the intake, so the reviewer receives the full picture and
// the client is not left at a dead end." No answer disables a later question,
// hides one, or gates the Continue link. A red flag does not stop the client:
// the notice does the work instead, at the point of answer.
//
// ── THREE ANSWERS, AND ONLY ONE OF THEM IS A NO (CV03) ──────────────────────
//
// Yes · Not sure · No. There is no default and no pre-selection, because an
// unanswered question is not a No. "Not sure" goes to a human WITH a
// clarification prompt — it is an unresolved question, not a negative
// finding. Leaving the page half-done records exactly that: half-done.

'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import {
  SAFETY_NOTICES, MENTAL_HEALTH_SAVE_AND_CONTINUE,
  type SafetyAnswer, type SafetyQuestion,
} from '@natural-intelligence/db/safety'
import { saveClientSafetyAnswer } from './actions'

/** What the client picks. UNANSWERED is a state, never a button. */
const CHOICES: { value: Exclude<SafetyAnswer, 'UNANSWERED'>; label: string }[] = [
  { value: 'YES',      label: 'Yes' },
  { value: 'NOT_SURE', label: 'Not sure' },
  { value: 'NO',       label: 'No' },
]

type SaveState = 'saving' | 'saved' | 'not_saved'

interface Shown {
  answer: Exclude<SafetyAnswer, 'UNANSWERED'>
  /** The approved notice and WHEN it is approved to appear. */
  notice: { text: string; timing: 'now' | 'end' } | null
  offersSaveAndContinue: boolean
  save: SaveState
  reason?: string
}

/**
 * Which approved notice follows an answer, and WHEN it is approved to appear.
 *
 * This mirrors recordSafetyAnswer's approved rules so the notice can appear
 * without a round trip. The server recomputes the same thing for the RECORD —
 * the client decides their answer, never what the answer means.
 *
 * The timing is not a detail to round off. CV03 puts a "Not sure" on an acute
 * rule at the END of the intake rather than at the point of answer, because
 * the immediate moment speaks to something happening now, which an unsure
 * client has not reported. The text is the same string either way, so it
 * would have been easy to show everything inline and call it equivalent. It
 * is not equivalent: interrupting someone with an emergency notice they did
 * not warrant is its own harm, and the approval is specific about it.
 */
function noticeFor(
  q: SafetyQuestion, answer: Exclude<SafetyAnswer, 'UNANSWERED'>,
): { text: string; timing: 'now' | 'end' } | null {
  // CV03/CV06: a No warrants no notice.
  if (answer === 'NO') return null
  const text = SAFETY_NOTICES[q.noticeVariant]
  // Mental health: variant (b), immediately, on Yes OR Not sure.
  if (q.offersSaveAndContinue) return { text, timing: 'now' }
  // Otherwise: a Yes follows Annex 1's own timing for the rule; a Not sure
  // waits for the end.
  const timing = answer === 'YES' && q.noticeWhenAnsweredYes === 'now' ? 'now' : 'end'
  return { text, timing }
}

export function SafetyQuestions({
  questions, alreadyAnswered,
}: {
  questions: SafetyQuestion[]
  /** Answers already in the record, so a return visit is not a blank page. */
  alreadyAnswered: Record<number, SafetyAnswer>
}) {
  const [shown, setShown] = useState<Record<number, Shown>>(() => {
    const seed: Record<number, Shown> = {}
    for (const q of questions) {
      const prior = alreadyAnswered[q.item]
      if (!prior || prior === 'UNANSWERED') continue
      seed[q.item] = {
        answer: prior,
        notice: noticeFor(q, prior),
        offersSaveAndContinue: q.offersSaveAndContinue,
        save: 'saved',
      }
    }
    return seed
  })
  const [, startTransition] = useTransition()

  function answer(q: SafetyQuestion, value: Exclude<SafetyAnswer, 'UNANSWERED'>) {
    // 1. The notice, first, from content already here. Nothing is awaited.
    setShown((s) => ({
      ...s,
      [q.item]: {
        answer: value,
        notice: noticeFor(q, value),
        offersSaveAndContinue: q.offersSaveAndContinue,
        save: 'saving',
      },
    }))
    // 2. Then the record, and whatever it says about itself.
    startTransition(async () => {
      const result = await saveClientSafetyAnswer(q.item, value)
      setShown((s) => ({
        ...s,
        [q.item]: {
          ...s[q.item],
          save: result.ok ? 'saved' : 'not_saved',
          reason: result.reason,
        },
      }))
    })
  }

  // Deduplicated: the same approved text, once.
  const endNotices = [...new Set(
    questions
      .map((q) => shown[q.item]?.notice)
      .filter((n): n is { text: string; timing: 'now' | 'end' } => n?.timing === 'end')
      .map((n) => n.text),
  )]

  const outstanding = questions.filter((q) => {
    const a = shown[q.item]?.answer
    return !a || a === 'NOT_SURE'
  }).length

  return (
    <div className="space-y-6">
      {questions.map((q) => {
        const state = shown[q.item]
        return (
          <fieldset key={q.item} className="rounded-xl border border-border-default bg-surface-raised p-5">
            <legend className="sr-only">{`Safety question ${q.item}`}</legend>
            <p className="text-base text-text-primary leading-relaxed mb-4">{q.clientQuestion}</p>

            <div className="flex flex-wrap gap-2" role="group" aria-label={q.clientQuestion}>
              {CHOICES.map((c) => {
                const picked = state?.answer === c.value
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => answer(q, c.value)}
                    aria-pressed={picked}
                    className={[
                      'rounded-lg px-4 py-2 text-sm font-medium border transition-colors',
                      picked
                        ? 'border-text-brand bg-surface-brand-subtle text-text-brand'
                        : 'border-border-default text-text-secondary hover:border-text-brand',
                    ].join(' ')}
                  >
                    {c.label}
                  </button>
                )
              })}
            </div>

            {/* The approved notice, verbatim. role="alert" so a screen reader
                announces it the moment it appears rather than when focus
                happens to reach it. */}
            {state?.notice?.timing === 'now' && (
              <div role="alert" className="mt-4 rounded-lg border border-border-strong bg-surface-sunken p-4">
                <p className="text-sm text-text-primary leading-relaxed">{state.notice.text}</p>
                {state.offersSaveAndContinue && (
                  <p className="mt-3 text-sm">
                    <Link href="/dashboard" className="font-medium text-text-brand underline">
                      {MENTAL_HEALTH_SAVE_AND_CONTINUE}
                    </Link>
                  </p>
                )}
              </div>
            )}

            {/* What happened to the RECORD — never conflated with the notice. */}
            {state?.save === 'not_saved' && (
              <p role="alert" className="mt-3 text-sm text-text-critical">
                {state.reason ?? 'This answer was not saved.'}
              </p>
            )}
            {state?.save === 'saving' && (
              <p className="mt-3 text-sm text-text-tertiary">Saving your answer…</p>
            )}
          </fieldset>
        )
      })}

      {/* The deferred notices. NOTICE_TIMING.end is "once, at the end of the
          intake", so each distinct approved text appears ONCE here rather
          than repeated under every question that earned it. */}
      {endNotices.length > 0 && (
        <div role="alert" className="rounded-xl border border-border-strong bg-surface-sunken p-5 space-y-3">
          {endNotices.map((text) => (
            <p key={text} className="text-sm text-text-primary leading-relaxed">{text}</p>
          ))}
        </div>
      )}

      {/* Completeness, stated as completeness. An unanswered question is not a
          No, so this counts what is still open rather than implying all-clear. */}
      <div className="rounded-xl border border-border-default p-5">
        <p className="text-sm text-text-secondary leading-relaxed">
          {outstanding === 0
            ? 'You have answered every question on this page. Your answers go to a qualified practitioner, along with the rest of what you have told us.'
            : `${outstanding} of these ${questions.length} questions ${outstanding === 1 ? 'is' : 'are'} still open — either not answered yet, or answered “Not sure”. That is recorded as still open, not as a “no”.`}
        </p>
        <p className="mt-4 text-sm">
          <Link href="/dashboard" className="font-medium text-text-brand underline">
            Continue
          </Link>
          <span className="text-text-tertiary"> — you can come back to this page at any time.</span>
        </p>
      </div>
    </div>
  )
}
