// ─── apps/web/app/dashboard/safety/page.tsx ──────────────────────────────────
// The client-facing safety check.
//
// ── WHAT THIS CLOSES ────────────────────────────────────────────────────────
//
// Annex 1 holds 37 approved red-flag rules. 24 of them have no body-system
// section anywhere in the intake to carry them, so until this page existed
// they could not be asked at all. The catalogue was complete and the
// questions were unreachable, which is the worst of both: the content looks
// like coverage and is not.
//
// SURFACE_INTEGRATION in universalSafety.ts recorded `initial_health_form:
// 'integrated'` before anything in this app imported the layer. That claim
// was false. This page is what makes it true.
//
// ── IT DOES NOT BLOCK, AND IT IS NOT A TRIAGE ───────────────────────────────
//
// CV07: "No rule pauses the intake, so the reviewer receives the full picture
// and the client is not left at a dead end." Nothing on this page gates
// anything. It asks approved questions, shows approved notices, and records
// approved answers. It assesses nothing, ranks nothing and promises nothing.
//
// ── THE QUESTION SET IS NOT CHOSEN HERE ─────────────────────────────────────
//
// universalSafetyQuestions() returns it, from the approved catalogue, filtered
// by approved conditions. A rule whose condition is not established is
// withheld from the client AND reported as outstanding — never quietly
// dropped. This page picks no rules, writes no wording and sets no thresholds.

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createServerSupabaseClient } from '@natural-intelligence/db'
import {
  universalSafetyQuestions, safetyBlockStatus, SAFETY_ANSWERS,
  UNIVERSAL_SAFETY_SOURCE, safetyQuestionId, safetyItemFromQuestionId,
  type SafetyAnswer, type SafetyAnswerRecord, type StoredClientSafetyAnswer,
} from '@natural-intelligence/db/safety'
import { V2_NON_MONITORING_WORDING } from '@natural-intelligence/db/intakeV2'
import { SafetyQuestions } from './SafetyQuestions'

export const metadata: Metadata = {
  title: 'Safety check — Natural Intelligence',
  description: 'A short set of questions a practitioner needs answered before your consultation.',
}

export const dynamic = 'force-dynamic'

/** The universal block applies to everyone; no approved condition narrows it here. */
const CONTEXT = { surface: 'initial_health_form' as const }

export default async function SafetyPage() {
  const supabase = createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const questions = universalSafetyQuestions(CONTEXT)

  // Prior answers, so returning to the page is not starting again.
  const ids = questions.map((q) => safetyQuestionId(q.item))
  const { data: rows, error } = await supabase
    .from('intake_answers')
    .select('question_id, answer')
    .eq('member_id', user.id)
    .in('question_id', ids)

  const answered: Record<number, SafetyAnswer> = {}
  const records: SafetyAnswerRecord[] = []
  for (const row of rows ?? []) {
    const item = safetyItemFromQuestionId(String(row.question_id))
    const stored = (row.answer ?? {}) as Partial<StoredClientSafetyAnswer>
    if (item === null || !SAFETY_ANSWERS.includes(stored.answer as SafetyAnswer)) continue
    answered[item] = stored.answer as SafetyAnswer
    records.push({
      item,
      answer: stored.answer as SafetyAnswer,
      answeredAt: stored.answeredAt ?? '',
      surface: 'initial_health_form',
      questionAsked: stored.questionAsked ?? '',
      reportedBy: user.id,
    })
  }

  const status = safetyBlockStatus(CONTEXT, records)

  return (
    <div className="py-10 px-4 sm:px-6 max-w-2xl mx-auto">
      <h1 className="font-display text-2xl md:text-3xl font-medium text-text-primary mb-3">
        A few questions about your safety
      </h1>
      <p className="text-base text-text-secondary leading-relaxed mb-4">
        These are questions a practitioner needs answered before your consultation, whatever
        you have come to us about. Please answer them honestly — there is no wrong answer, and
        “Not sure” is a real answer.
      </p>

      {/* Static, always visible, never triggered by an answer and never
          personalised. No software here assesses urgency, so this does not
          wait for one to decide it is relevant. */}
      <div className="rounded-xl border border-border-strong bg-surface-sunken p-4 mb-8">
        <p className="text-sm text-text-primary leading-relaxed">{V2_NON_MONITORING_WORDING}</p>
      </div>

      {/* A read that failed is NOT a page with no prior answers. Saying so
          costs one paragraph; conflating them would silently reset someone's
          record in front of them. */}
      {error && (
        <div role="alert" className="rounded-xl border border-border-strong p-4 mb-8">
          <p className="text-sm text-text-critical leading-relaxed">
            We could not load your earlier answers just now, so this page may show questions you
            have already answered. Answering again is safe — nothing you told us is lost.
          </p>
        </div>
      )}

      {questions.length === 0 ? (
        <div className="rounded-xl border border-border-default p-5">
          <p className="text-sm text-text-secondary leading-relaxed">
            There are no safety questions to answer here at the moment.
          </p>
        </div>
      ) : (
        <SafetyQuestions questions={questions} alreadyAnswered={answered} />
      )}

      {/* Provenance, understated. The client does not need the catalogue, but
          the page should not pretend the wording is NI's own invention. */}
      <p className="mt-10 text-xs text-text-tertiary leading-relaxed">
        These questions and the wording of our replies were reviewed and approved by a qualified
        practitioner ({UNIVERSAL_SAFETY_SOURCE.document}, {UNIVERSAL_SAFETY_SOURCE.date}).
        {status.coverage === 'incomplete' && ' Some are still unanswered, and are recorded that way.'}
      </p>
    </div>
  )
}
