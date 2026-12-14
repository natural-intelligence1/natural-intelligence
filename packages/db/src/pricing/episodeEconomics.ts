// ─── packages/db/src/pricing/episodeEconomics.ts ────────────────────────────
// What a care episode actually earns, once the people and the machines are
// paid. Sprint 7 "Financial readiness": revenue per client, practitioner time
// consumed, practitioner payable, AI cost, contribution per care episode.
//
// ── WHY THIS COMES BEFORE A BOOKING FORM ────────────────────────────────────
//
// The brief asks for booking, agreements, payment readiness and reconciliation.
// All of that is machinery for collecting a number, and nobody has yet checked
// that the number is bigger than the cost of earning it. A £249 review that
// consumes 120 minutes of professional time is only a business if the rate for
// those 120 minutes leaves something behind. So this module is first.
//
// ── WHAT IT WILL NOT DO ─────────────────────────────────────────────────────
//
// It will not invent a practitioner rate. PRACTITIONER_TIME_ALLOWANCES sets how
// much time each service authorises; nothing anywhere sets what that time
// costs, because "agreed remuneration" is a commercial decision that has not
// been taken. A plausible-looking default here would quietly become the
// assumption every later number rests on. So the rate is a required input and
// an episode cannot be costed without one.
//
// INTERNAL. Money per minute paid to a practitioner is not public, and neither
// is contribution. Like PRACTITIONER_TIME_ALLOWANCES, this module is NOT
// re-exported from ./index.ts — reach it by its deep path, and a test asserts
// nothing under a render path imports it.

import { PRACTITIONER_TIME_ALLOWANCES, CARE_PRICES, MEMBERSHIP } from './catalogue'
import type { CareServiceKey } from './catalogue'

// ── Inputs that are decisions, not facts ────────────────────────────────────

/**
 * Everything this calculation needs that NI has not yet decided. Each field is
 * required: there is no default, because a default is an answer.
 */
export interface CommercialInputs {
  /** Gross pay to the practitioner per authorised minute, in pence. */
  practitionerPencePerMinute: number
  /**
   * Payment processing, as a proportion of the gross charge plus a fixed fee
   * in pence. Both from the provider's published rates once one is chosen.
   */
  paymentProcessing: { proportion: number; fixedPence: number }
  /** Measured or estimated model spend for one episode, in pence. */
  aiPencePerEpisode: number
  /** Administrative time per episode, in minutes, at the rate below. */
  adminMinutes: number
  adminPencePerMinute: number
}

export type ServiceKey = CareServiceKey
export type PriceBasis = 'standard' | 'member'

// ── Output ──────────────────────────────────────────────────────────────────

export interface EpisodeEconomics {
  service: ServiceKey
  basis: PriceBasis
  /** What the client pays, in pence. */
  revenuePence: number
  /** Authorised professional minutes. A range collapses to its maximum. */
  practitionerMinutes: number
  costs: {
    practitionerPence: number
    paymentProcessingPence: number
    aiPence: number
    adminPence: number
    totalPence: number
  }
  /**
   * True when the catalogue price is a "from" floor rather than a fixed
   * charge. The contribution figures are then a worst case.
   */
  revenueIsAFloor: boolean
  contributionPence: number
  /** Contribution as a proportion of revenue. Null when revenue is zero. */
  contributionRate: number | null
  /**
   * The practitioner rate at which contribution reaches zero, in pence per
   * minute — the point past which the episode costs more than it earns.
   */
  breakEvenPencePerMinute: number | null
}

// ── Prices, read from the one typed catalogue ───────────────────────────────
//
// CARE_PRICES, directly. An earlier draft of this file copied the four prices
// into a local map, which is the second home for a price that the catalogue
// exists to prevent.
//
// `from: true` marks a FLOOR, not a price — "from £95". Costing a floor as if
// it were the charge understates revenue for any larger scope, so a floor is
// reported as such and the caller is told not to read the contribution as
// typical.

/**
 * Authorised minutes for a service. specialist_contribution is a range set
 * before assignment; costing uses the MAXIMUM, because the question this
 * module answers is whether the episode still works at its most expensive
 * permitted shape.
 */
export function authorisedMinutes(service: ServiceKey): number {
  const a = PRACTITIONER_TIME_ALLOWANCES.services[service]
  return 'totalMinutes' in a ? a.totalMinutes : a.maxMinutes
}

// ── The calculation ─────────────────────────────────────────────────────────

export function episodeEconomics(
  service: ServiceKey,
  basis: PriceBasis,
  inputs: CommercialInputs,
): EpisodeEconomics {
  for (const [k, v] of [
    ['practitionerPencePerMinute', inputs.practitionerPencePerMinute],
    ['aiPencePerEpisode', inputs.aiPencePerEpisode],
    ['adminMinutes', inputs.adminMinutes],
    ['adminPencePerMinute', inputs.adminPencePerMinute],
  ] as const) {
    if (!Number.isFinite(v) || v < 0) {
      throw new Error(`episodeEconomics: ${k} must be a non-negative number, got ${v}`)
    }
  }

  const price = CARE_PRICES[service]
  const revenuePence = Math.round(price[basis] * 100)
  const practitionerMinutes = authorisedMinutes(service)

  const practitionerPence = practitionerMinutes * inputs.practitionerPencePerMinute
  const paymentProcessingPence = Math.round(
    revenuePence * inputs.paymentProcessing.proportion + inputs.paymentProcessing.fixedPence,
  )
  const adminPence = inputs.adminMinutes * inputs.adminPencePerMinute
  const totalPence = practitionerPence + paymentProcessingPence + inputs.aiPencePerEpisode + adminPence

  const contributionPence = revenuePence - totalPence

  // At what rate does this episode stop paying for itself? Everything except
  // the practitioner is fixed, so the remainder divided by the minutes.
  const fixedPence = paymentProcessingPence + inputs.aiPencePerEpisode + adminPence
  const breakEvenPencePerMinute = practitionerMinutes > 0
    ? (revenuePence - fixedPence) / practitionerMinutes
    : null

  return {
    service, basis, revenuePence, practitionerMinutes,
    // "from £95" is the least this may be charged at, so the contribution
    // below is the WORST case for this service, not the typical one.
    revenueIsAFloor: price.from,
    costs: { practitionerPence, paymentProcessingPence, aiPence: inputs.aiPencePerEpisode, adminPence, totalPence },
    contributionPence,
    contributionRate: revenuePence > 0 ? contributionPence / revenuePence : null,
    breakEvenPencePerMinute,
  }
}

/**
 * Membership is a different shape: recurring revenue against a delivery cost
 * that is not per-episode. Included so the two are never added together by
 * accident — a membership month and a care episode are not comparable units.
 */
export function membershipMonthlyPence(basis: 'monthly' | 'yearly'): number {
  return basis === 'monthly'
    ? Math.round(MEMBERSHIP.monthly * 100)
    : Math.round((MEMBERSHIP.yearly / 12) * 100)
}

// ── What is still missing, named ────────────────────────────────────────────

export const UNSET_COMMERCIAL_INPUTS = [
  {
    input: 'practitionerPencePerMinute',
    why: 'No agreed remuneration exists anywhere in the repository. PRACTITIONER_TIME_ALLOWANCES sets authorised minutes and says nothing about their cost.',
    blocks: 'every contribution figure, and therefore whether the service is viable at the agreed prices',
  },
  {
    input: 'paymentProcessing',
    why: 'No payment provider is chosen. Nothing in apps/ or packages/ references Stripe or any other processor.',
    blocks: 'net revenue, and the whole of payment readiness',
  },
  {
    input: 'aiPencePerEpisode',
    why: 'Clinical AI is held, so no episode has ever run and nothing has been measured.',
    blocks: 'nothing yet — it is 0 until AI is activated, which is the honest figure today',
  },
  {
    input: 'adminPencePerMinute',
    why: 'Administrative time per episode has never been measured, because no episode has been delivered.',
    blocks: 'the admin line; the Founder pilot is what produces this number',
  },
] as const

export const EPISODE_ECONOMICS_NOTE = {
  internal: true,
  reExportedFromIndex: false,
  what: 'Contribution per care episode from the typed catalogue and the authorised time allowances.',
  refuses: 'inventing a practitioner rate, a processing fee, or an AI cost',
  decidesNothing: 'prices, entitlements and allowances are read, never set, here',
} as const
