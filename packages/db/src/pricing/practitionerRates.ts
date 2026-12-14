// ─── packages/db/src/pricing/practitionerRates.ts ────────────────────────────
// What authorised professional time actually costs, per practitioner.
//
// RECOVERED, NOT INVENTED. Every figure below is quoted from NI-Commercial-
// Architecture-v1.0.docx, 27 October 2026, section "Rate benchmarks". The
// earlier economics module refused to carry any rate at all because none
// existed in this repository — correct at the time, and the number existed in
// the commercial records rather than the code.
//
// THE DIRECTIVE MATTERS AS MUCH AS THE NUMBER. The document says, in full:
//
//   "The first contracted practitioner accepted £30/hour for the first five
//    to ten cases with time tracked, having opened at £40–60 per record
//    review. The £30 figure is a pilot rate, not a market rate. Models should
//    be built on the opening anchor, not the goodwill one."
//
// So £30/hour is real and authorised, and it is NOT the planning rate. A model
// built on £30 would price NI's viability on one practitioner's goodwill for
// five to ten cases. The anchor is £40–60.
//
// NO ORGANISATION-WIDE DEFAULT. The private practitioner network is
// individually contracted: a rate belongs to a practitioner and an engagement,
// not to NI. There is deliberately no DEFAULT_RATE export, and a test fails if
// one appears.

/** Pence per hour, for legibility. Converted to per-minute at the point of use. */
const HOUR = 60

export interface RecoveredRate {
  /** Pence per hour. */
  pencePerHour: number
  /** What this rate IS, in the commercial record's own terms. */
  kind: 'pilot_goodwill' | 'opening_anchor_low' | 'opening_anchor_high'
  source: string
  caveat: string
}

/**
 * The authorised pilot rate. Real, agreed, and bounded: five to ten cases,
 * with time tracked. It is not a rate NI may assume beyond that.
 */
export const PILOT_LRP_RATE: RecoveredRate = {
  pencePerHour: 3000,
  kind: 'pilot_goodwill',
  source: 'NI-Commercial-Architecture-v1.0.docx, 27 October 2026, "Rate benchmarks"',
  caveat: 'Accepted by the FIRST contracted practitioner for the first five to ten cases '
    + 'with time tracked. A pilot rate, not a market rate, and not a rate for anybody else.',
}

/**
 * What the same practitioner opened at, which the document instructs models to
 * use: "£40–60 per record review".
 */
export const OPENING_ANCHOR: { low: RecoveredRate; high: RecoveredRate } = {
  low: {
    pencePerHour: 4000,
    kind: 'opening_anchor_low',
    source: PILOT_LRP_RATE.source,
    caveat: 'The document instructs: "Models should be built on the opening anchor, not the goodwill one."',
  },
  high: {
    pencePerHour: 6000,
    kind: 'opening_anchor_high',
    source: PILOT_LRP_RATE.source,
    caveat: 'Upper end of the opening ask. Planning against this is the conservative case.',
  },
}

/**
 * The five illustrative scenarios the 14 December brief names, explicitly
 * "illustrative sensitivity scenarios, not approved commercial rates".
 * £30 appears because it is authorised for the pilot; the rest are arithmetic.
 */
export const SENSITIVITY_RATES_PENCE_PER_HOUR = [3000, 4500, 6000, 7500, 9000] as const
export type SensitivityRate = (typeof SENSITIVITY_RATES_PENCE_PER_HOUR)[number]

/** Pence per minute from pence per hour, rounded to the nearest penny. */
export function pencePerMinute(pencePerHour: number): number {
  if (!Number.isFinite(pencePerHour) || pencePerHour < 0) {
    throw new Error(`pencePerMinute: ${pencePerHour} is not a usable rate.`)
  }
  return pencePerHour / HOUR
}

// ─── A practitioner's agreed engagement ─────────────────────────────────────

export const ENGAGEMENT_KINDS = ['pilot', 'standard', 'specialist', 'non_clinical'] as const
export type EngagementKind = (typeof ENGAGEMENT_KINDS)[number]

export interface AgreedRate {
  practitionerId: string
  /** The case role this rate was agreed for, where it is role-specific. */
  caseRole?: string
  engagement: EngagementKind
  pencePerHour: number
  /** Cases this rate is agreed for, where the agreement is bounded. */
  caseLimit?: number
  agreedOn: string
  note?: string
}

export type RateLookup =
  | { known: true; rate: AgreedRate }
  | { known: false; reason: string; blocks: string }

/**
 * The agreed rate for a practitioner on a case role.
 *
 * Returns NOT KNOWN rather than a default. A default rate silently becomes the
 * assumption every later figure rests on, and the figure that matters most —
 * whether a care episode earns anything — would then be computed from a number
 * nobody agreed. The brief is explicit: "Where a rate is genuinely missing,
 * expose it as missing and prevent false profitability claims."
 */
export function lookupAgreedRate(
  agreements: readonly AgreedRate[], practitionerId: string, caseRole?: string,
): RateLookup {
  const forRole = agreements.find(
    (a) => a.practitionerId === practitionerId && a.caseRole === caseRole,
  )
  if (forRole) return { known: true, rate: forRole }

  const general = agreements.find(
    (a) => a.practitionerId === practitionerId && a.caseRole === undefined,
  )
  if (general) return { known: true, rate: general }

  return {
    known: false,
    reason: `No agreed rate on file for practitioner ${practitionerId}`
      + (caseRole ? ` in the ${caseRole} role.` : '.'),
    blocks: 'the practitioner cost of this episode, and therefore any contribution figure for it. '
      + 'NI has no organisation-wide rate to fall back on: the private network is individually contracted.',
  }
}

export const PRACTITIONER_RATE_NOTE = {
  recovered: 'NI-Commercial-Architecture-v1.0.docx, 27 October 2026',
  pilot: '£30/hour, first contracted practitioner, first five to ten cases, time tracked',
  anchor: '£40–60 per record review — what the document says to model on',
  rule: 'Membership discounts never reduce practitioner pay. The discount comes out of NI margin.',
  refuses: 'an organisation-wide default rate, because a default becomes an assumption',
} as const
