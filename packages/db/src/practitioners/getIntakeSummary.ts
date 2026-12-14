// ─── packages/db/src/practitioners/getIntakeSummary.ts ───────────────────────
// Returns a structured intake summary for the Client Summary panel.
//
// ⚠ RETURNS NOTHING FOR A PRACTITIONER TODAY. Read this before using it.
//
// This header used to say that RLS (practitioners_read_assigned_client,
// migration 0048) enforced practitioner-scoped access on intake_responses and
// intake_answers, and that Q6 Option A was closed. Both were true once.
//
// Migration 0052 DROPPED those five policies, and 0052 IS APPLIED
// (20260919215426) — even though its own file still carries the line
// "⚠ COMMITTED AS A FILE ONLY — NOT YET APPLIED". 0052 states a coupling
// rule in its first paragraph: apply it ONLY together with the de-identified
// review-pack rollout, because "applying it alone removes practitioner access
// with nothing to replace it".
//
// It was applied alone. A CORRECTION to what this header said next: it
// claimed NOTHING GENERATES A PACK, and that no insert of
// practitioner_review_packs existed anywhere in apps/ or packages/. That was
// wrong. generateAndStoreReviewPack in reviewPackAccess.ts has inserted into
// that table since Sprint 3, and the admin app's /review-packs action calls
// it. The true position was narrower: PRACTITIONER_REVIEW_PACKS_ENABLED is
// OFF, so the care workspace takes the identified path that calls THIS
// function, and no pack had ever been generated for any case.
//
// Measured against Production: a practitioner with real work history on a
// case sees 0 rows in intake_answers, intake_responses, biomarker_results,
// lab_reports AND practitioner_review_packs. So this function, called with
// the authenticated client as the care workspace calls it, returns an empty
// summary rather than an error — which is why nothing has flagged it.
//
// WHAT TO USE INSTEAD. generateProfessionalPack assembles a de-identified
// pack from the canonical record with the service-role client, and
// fetchReviewPack reads it back as the practitioner. That is the path 0052's
// coupling rule points at. This function still works with the SERVICE-ROLE
// client, which is how the Sprint 3 generator uses it; it is only the
// authenticated read that returns nothing.
//
// Widening practitioner access again is a reserved decision, not a bug fix.
// See the Master Mission ledger, items D10 and D10b.
//
// Queries:
//   1. intake_responses — top-level structured fields (most recent row for member)
//   2. intake_answers   — curated clinical flags: post_exertional_worsening,
//                         concern_severity_baseline

import { createClient } from '@supabase/supabase-js'
import type { Database }    from '../types'
import type { IntakeSummary } from './types'

export async function getIntakeSummary(
  client:   ReturnType<typeof createClient<Database>>,
  memberId: string,
): Promise<IntakeSummary | null> {
  // ── Query 1: intake_responses ─────────────────────────────────────────────
  // Note: 'most_want_to_understand' (Sprint B Phase 1, migration 0049) is in
  // the live schema but not yet in the generated Database TypeScript types.
  // Storing the column list in a variable bypasses literal-type validation
  // while keeping the runtime fetch correct.
  const IR_SELECT = [
    'arrival_emotion', 'primary_concerns', 'primary_system',
    'stress_level', 'sleep_quality', 'energy_level',
    'diet_description', 'current_medications', 'current_supplements',
    'symptom_onset', 'timeline_last_well', 'timeline_trigger',
    'diagnosed_conditions', 'most_want_to_understand', 'is_complete',
    // Sprint B Phase 2 — Best Self Baseline (migration 0050).
    'best_self_description', 'best_self_sleep', 'best_self_energy',
    'best_self_mood', 'best_self_recovery_goal',
  ].join(', ')

  const { data: irRaw, error: irErr } = await client
    .from('intake_responses')
    .select(IR_SELECT)
    .eq('member_id', memberId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (irErr) {
    throw new Error(`getIntakeSummary (responses) failed [${irErr.code}]: ${irErr.message}`)
  }
  if (!irRaw) return null

  // Runtime shape — column names match the select string above; mostWantToUnderstand
  // is the new Sprint B Phase 1 field.
  const ir = irRaw as unknown as {
    arrival_emotion:          string | null
    primary_concerns:         string[] | null
    primary_system:           string | null
    stress_level:             number | null
    sleep_quality:            number | null
    energy_level:             number | null
    diet_description:         string | null
    current_medications:      string | null
    current_supplements:      string | null
    symptom_onset:            string | null
    timeline_last_well:       string | null
    timeline_trigger:         string | null
    diagnosed_conditions:     string[] | null
    most_want_to_understand:  string | null
    is_complete:              boolean | null
    best_self_description:    string | null
    best_self_sleep:          string | null
    best_self_energy:         string | null
    best_self_mood:           string | null
    best_self_recovery_goal:  string | null
  }

  // ── Query 2: curated intake_answers ──────────────────────────────────────
  // Remediation Task 2 — energy_low_times + energy_curve live in
  // intake_answers (not intake_responses), so they are read here alongside
  // the other curated answers.
  const { data: answers, error: answersErr } = await client
    .from('intake_answers')
    .select('question_id, answer')
    .eq('member_id', memberId)
    .in('question_id', [
      'post_exertional_worsening', 'concern_severity_baseline',
      'energy_low_times', 'energy_curve',
    ])

  if (answersErr) {
    throw new Error(`getIntakeSummary (answers) failed [${answersErr.code}]: ${answersErr.message}`)
  }

  const answerMap: Record<string, unknown> = {}
  for (const a of answers ?? []) {
    answerMap[a.question_id] = a.answer
  }

  const rawPex = answerMap['post_exertional_worsening']
  const rawSev = answerMap['concern_severity_baseline']
  const rawEnergyLowTimes = answerMap['energy_low_times']
  const rawEnergyCurve    = answerMap['energy_curve']

  return {
    arrivalEmotion:          ir.arrival_emotion,
    primaryConcerns:         ir.primary_concerns,
    primarySystem:           ir.primary_system,
    stressLevel:             ir.stress_level,
    sleepQuality:            ir.sleep_quality,
    energyLevel:             ir.energy_level,
    concernSeverity:         typeof rawSev === 'number' ? rawSev : null,
    postExertionalWorsening: typeof rawPex === 'boolean' ? rawPex : null,
    dietDescription:         ir.diet_description,
    currentMedications:      ir.current_medications,
    currentSupplements:      ir.current_supplements,
    symptomOnset:            ir.symptom_onset,
    timelineLastWell:        ir.timeline_last_well,
    timelineTrigger:         ir.timeline_trigger,
    diagnosedConditions:     ir.diagnosed_conditions,
    // Sprint B Phase 1 — signature question (most_want_to_understand column
    // added in migration 0049). Generated DB types not yet regenerated;
    // accessed via the cast shape above.
    mostWantToUnderstand:    ir.most_want_to_understand ?? null,
    // Sprint B Phase 2 — Best Self Baseline (migration 0050).
    bestSelfDescription:     ir.best_self_description    ?? null,
    bestSelfSleep:           ir.best_self_sleep          ?? null,
    bestSelfEnergy:          ir.best_self_energy         ?? null,
    bestSelfMood:            ir.best_self_mood           ?? null,
    bestSelfRecoveryGoal:    ir.best_self_recovery_goal  ?? null,
    // Remediation Task 2 — energy timing (from intake_answers).
    energyLowTimes:          Array.isArray(rawEnergyLowTimes)
                               ? (rawEnergyLowTimes as unknown[]).map(String)
                               : null,
    energyCurve:             typeof rawEnergyCurve === 'string' ? rawEnergyCurve : null,
  }
}
