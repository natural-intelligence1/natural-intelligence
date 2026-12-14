// ─── packages/db/src/pricing/episodeContributions.ts ─────────────────────────
// A care episode costed from the time people actually recorded.
//
// episodeEconomics.ts answers "does this price support a professional rate?"
// from one blended rate and the authorised allowance. That is the planning
// question. This module answers the delivery question: this episode, these
// practitioners, these recorded minutes, this agreed rate each — what did it
// actually cost and what did it contribute?
//
// THE RULES IT ENFORCES, all quoted from NI-Commercial-Architecture-v1.0.docx:
//
//   "A declared internal time allowance per episode, visible to the practitioner."
//   "Warning at 80% of allowance. Work beyond the allowance requires approval
//    before it is incurred."
//   "Membership discounts never reduce practitioner pay. Discount comes out of
//    NI margin."
//   "Coordination is a product feature, not overhead... It is never a
//    client-facing line item."
//
// The last one is why coordination appears here as a COST and never as a line
// the client sees. The third is why a member episode carries the same
// practitioner cost as a standard one, and the whole discount lands on
// contribution.

import { CARE_PRICES, type CareServiceKey } from './catalogue'
// The allowance lookup already exists and already handles specialist_contribution
// being a RANGE rather than a fixed figure. A second copy here would be a
// second place for the two to disagree about the most expensive permitted shape.
import { authorisedMinutes } from './episodeEconomics'
import { pencePerMinute, type AgreedRate, type RateLookup } from './practitionerRates'

export type PriceBasis = 'standard' | 'member'

/** The point at which the practitioner is warned, from the document. */
export const ALLOWANCE_WARNING_FRACTION = 0.8

export interface RecordedContribution {
  practitionerId: string
  caseRole: string
  /** Minutes actually recorded, across every phase — not consultation minutes. */
  recordedMinutes: number
  /** True when minutes beyond the allowance were approved BEFORE being incurred. */
  overrunApprovedInAdvance?: boolean
}

export interface CostedContribution extends RecordedContribution {
  pencePerHour: number
  costPence: number
  /** Unknown rate: the contribution is reported, and costed as unknown. */
  rateKnown: boolean
  rateProblem?: string
}

export interface OtherDirectCost {
  label: string
  pence: number
}

export interface EpisodeDelivery {
  service: CareServiceKey
  basis: PriceBasis
  /** Pence the client pays. */
  revenuePence: number
  /** True when the catalogue price is a "from" floor, not a fixed charge. */
  revenueIsAFloor: boolean
  authorisedMinutes: number
  recordedMinutes: number
  contributions: CostedContribution[]
  practitionerCostPence: number
  otherDirectCostPence: number
  totalCostPence: number
  contributionPence: number
  contributionPercent: number
  /** Everything that makes the figures above unsafe to quote. */
  problems: string[]
  /** True when any figure rests on a rate nobody agreed. */
  incomplete: boolean
  overrun: {
    minutesOverAllowance: number
    warningBreached: boolean
    approvedInAdvance: boolean
  }
}

function priceFor(service: CareServiceKey, basis: PriceBasis): { pence: number; isFloor: boolean } {
  const p = CARE_PRICES[service]
  const pounds = basis === 'member' ? p.member : p.standard
  return { pence: Math.round(pounds * 100), isFloor: Boolean(p.from) }
}

/**
 * Costs an episode from recorded time.
 *
 * A contribution whose rate is not on file is NOT dropped and NOT given a
 * default: it is listed, its cost counts as zero, and the episode is marked
 * incomplete with the reason. A contribution figure computed by pretending an
 * unpaid practitioner was free is a false profitability claim, which is the
 * exact thing the brief says to prevent.
 */
export function costEpisode(args: {
  service: CareServiceKey
  basis: PriceBasis
  contributions: readonly RecordedContribution[]
  agreements: readonly AgreedRate[]
  lookup: (agreements: readonly AgreedRate[], practitionerId: string, caseRole?: string) => RateLookup
  otherDirect?: readonly OtherDirectCost[]
}): EpisodeDelivery {
  const { pence: revenuePence, isFloor } = priceFor(args.service, args.basis)
  const authorised = authorisedMinutes(args.service)
  const problems: string[] = []

  const costed: CostedContribution[] = args.contributions.map((c) => {
    if (!Number.isFinite(c.recordedMinutes) || c.recordedMinutes < 0) {
      throw new Error(`costEpisode: ${c.recordedMinutes} is not a usable number of minutes.`)
    }
    const found = args.lookup(args.agreements, c.practitionerId, c.caseRole)
    if (!found.known) {
      problems.push(`${found.reason} ${found.blocks}`)
      return { ...c, pencePerHour: 0, costPence: 0, rateKnown: false, rateProblem: found.reason }
    }
    const rate = found.rate.pencePerHour
    const cost = Math.round(pencePerMinute(rate) * c.recordedMinutes)
    const out: CostedContribution = { ...c, pencePerHour: rate, costPence: cost, rateKnown: true }
    if (found.rate.caseLimit !== undefined) {
      problems.push(
        `The rate for ${c.practitionerId} is agreed for ${found.rate.caseLimit} case(s) only. `
        + 'Beyond that it is not an agreed rate and this figure stops being reliable.',
      )
    }
    return out
  })

  const practitionerCostPence = costed.reduce((n, c) => n + c.costPence, 0)
  const otherDirectCostPence = (args.otherDirect ?? []).reduce((n, o) => n + o.pence, 0)
  const recordedMinutes = costed.reduce((n, c) => n + c.recordedMinutes, 0)

  const minutesOver = Math.max(0, recordedMinutes - authorised)
  const warningBreached = recordedMinutes >= authorised * ALLOWANCE_WARNING_FRACTION
  const approvedInAdvance = args.contributions.some((c) => c.overrunApprovedInAdvance === true)

  if (minutesOver > 0 && !approvedInAdvance) {
    problems.push(
      `${minutesOver} minute(s) beyond the ${authorised}-minute allowance, with no approval recorded in advance. `
      + 'The commercial architecture requires approval BEFORE the work is incurred.',
    )
  }
  if (isFloor) {
    problems.push(
      `The ${args.service} price is a "from" floor, not a fixed charge. `
      + 'Wider scope must raise the charge rather than absorb the time.',
    )
  }

  const totalCostPence = practitionerCostPence + otherDirectCostPence
  const contributionPence = revenuePence - totalCostPence

  return {
    service: args.service,
    basis: args.basis,
    revenuePence,
    revenueIsAFloor: isFloor,
    authorisedMinutes: authorised,
    recordedMinutes,
    contributions: costed,
    practitionerCostPence,
    otherDirectCostPence,
    totalCostPence,
    contributionPence,
    contributionPercent: revenuePence > 0 ? (contributionPence / revenuePence) * 100 : 0,
    problems,
    incomplete: costed.some((c) => !c.rateKnown),
    overrun: { minutesOverAllowance: minutesOver, warningBreached, approvedInAdvance },
  }
}

// ─── VAT ────────────────────────────────────────────────────────────────────
// Quoted, not computed. The treatment depends on which practitioner category
// delivered the care, and NI makes mixed supplies, so a function returning a
// number here would be a false certainty dressed as arithmetic.

export const VAT_POSITION = {
  registered: false,
  thresholdPounds: 90_000,
  standardRatePercent: 20,
  exemption:
    'Health services are exempt only where provided by an appropriately statutorily registered '
    + 'health professional, within that profession, for the protection, maintenance or restoration '
    + 'of health. Therapists not on a qualifying statutory register generally cannot use that exemption.',
  mixedSupplies:
    'NI will potentially make mixed supplies across different practitioner categories and different '
    + 'products, so no blanket conclusion is drawn.',
  theSharpPoint:
    'As PRINCIPAL, NI’s taxable turnover is the gross client price rather than a commission, so the '
    + 'registration threshold is reached materially sooner than an agency model would reach it. The '
    + 'adviser question has a volume deadline attached, not a calendar one.',
  source: 'NI-Commercial-Architecture-v1.0.docx, 27 October 2026',
  status: 'OPEN — requires professional advice. Not resolvable in code.',
} as const

/**
 * Cumulative gross revenue against the registration threshold. Returns how
 * close NI is, because the threshold arrives by volume rather than by date.
 */
export function vatThresholdHeadroom(grossRevenuePence: number): {
  grossPounds: number
  thresholdPounds: number
  headroomPounds: number
  fractionUsed: number
  warning: string | null
} {
  if (!Number.isFinite(grossRevenuePence) || grossRevenuePence < 0) {
    throw new Error(`vatThresholdHeadroom: ${grossRevenuePence} is not usable.`)
  }
  const grossPounds = grossRevenuePence / 100
  const headroomPounds = VAT_POSITION.thresholdPounds - grossPounds
  const fractionUsed = grossPounds / VAT_POSITION.thresholdPounds
  return {
    grossPounds,
    thresholdPounds: VAT_POSITION.thresholdPounds,
    headroomPounds,
    fractionUsed,
    warning: fractionUsed >= 0.8
      ? `Gross revenue is at ${Math.round(fractionUsed * 100)}% of the £90,000 registration threshold. `
        + 'As principal the whole client price counts, and the VAT advice is still open.'
      : null,
  }
}

/** Direct costs the commercial record names as real and still unquoted. */
export const UNQUOTED_DIRECT_COSTS = [
  {
    label: 'NI corporate professional indemnity and cyber cover',
    why: 'The commercial architecture names it as a direct delivery cost and records it as '
      + '"currently unquoted and open". It is a direct cost of coordinating other people’s clinical work.',
    blocks: 'the true contribution per episode — every contribution figure is before this cost',
    source: 'NI-Commercial-Architecture-v1.0.docx, 27 October 2026',
  },
] as const

export const EPISODE_DELIVERY_NOTE = {
  what: 'A care episode costed from recorded time, per practitioner, at their own agreed rate.',
  refuses: 'a default rate, a silent zero for an unpriced contribution, and a computed VAT answer',
  enforces: '80% allowance warning, approval-before-overrun, and "from" prices as floors',
  memberRule: 'Membership discounts never reduce practitioner pay — the discount comes out of NI margin.',
  source: 'NI-Commercial-Architecture-v1.0.docx, 27 October 2026',
} as const
