/*
 * What NI can truthfully say it has done.
 *
 * The impact page makes one factual claim — free community health workshops
 * run, where, and since when — and W2 forbids inventing workshop statistics.
 * So the figure is counted from the real curated registry rather than typed,
 * and this module is the counting.
 *
 * It exists as its own file because the first version got it wrong in a way
 * that read perfectly well. It counted every entry with a truthy `date`, and
 * one entry's date is the string 'Date TBC' — an announced workshop with no
 * date yet. The page then told the public NI had run five workshops when it
 * had run four. Nothing looked broken; the sentence was simply false.
 *
 * Hence two rules, both tested:
 *   - a workshop counts only if its date parses to a real calendar date,
 *     which excludes 'Date TBC' and anything else unparseable;
 *   - and only if that date has passed, because "has run" is a claim about
 *     the past and a scheduled workshop has not run yet.
 */
import { communityWorkshops, type CommunityWorkshop } from '@/lib/communityWorkshops'

const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
]

/**
 * Parse the registry's human date, e.g. "Wednesday 2 September 2026".
 * Returns null for anything that is not a real date — 'Date TBC' included.
 */
export function parseWorkshopDate(value: string | undefined | null): Date | null {
  if (!value) return null
  const m = /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/.exec(value)
  if (!m) return null
  const month = MONTHS.indexOf(m[2].toLowerCase())
  if (month < 0) return null
  const day = Number(m[1])
  const year = Number(m[3])
  const d = new Date(Date.UTC(year, month, day))
  // Reject a date the calendar rolled over, e.g. 31 February.
  if (d.getUTCMonth() !== month || d.getUTCDate() !== day) return null
  return d
}

export interface WorkshopRecord {
  /** Workshops that have actually taken place. */
  held: number
  /** The month and year of the earliest one, or null if there are none. */
  since: string | null
  /** The town, from the venue, or null if the registry does not say. */
  place: string | null
}

export function workshopRecord(
  workshops: CommunityWorkshop[] = communityWorkshops,
  now: Date = new Date(),
): WorkshopRecord {
  const past = workshops
    .map((w) => ({ w, date: parseWorkshopDate(w.date) }))
    .filter((x): x is { w: CommunityWorkshop; date: Date } => x.date !== null)
    .filter((x) => x.date.getTime() <= now.getTime())
    .sort((a, b) => a.date.getTime() - b.date.getTime())

  if (past.length === 0) return { held: 0, since: null, place: null }

  const first = past[0]
  const since = `${MONTHS[first.date.getUTCMonth()].replace(/^./, (c) => c.toUpperCase())} ${first.date.getUTCFullYear()}`

  // The town is the venue line before the postcode line, e.g.
  // ['Ilford Community Centre', '15 Albert Road', 'Ilford IG1 1NG'] → 'Ilford'.
  const venueLine = past.find((x) => x.w.venueLines?.length)?.w.venueLines?.at(-1)
  const place = venueLine?.replace(/\s+[A-Z]{1,2}\d[A-Z\d]*\s*\d?[A-Z]{0,2}\s*$/i, '').trim() || null

  return { held: past.length, since, place }
}
