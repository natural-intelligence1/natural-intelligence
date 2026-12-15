import { describe, it, expect } from 'vitest'
import { parseWorkshopDate, workshopRecord } from './workshopRecord'
import { communityWorkshops } from './communityWorkshops'
import type { CommunityWorkshop } from './communityWorkshops'

const w = (date: string, venueLines?: string[]): CommunityWorkshop =>
  ({ slug: date, title: date, date, venueLines, status: 'open' } as CommunityWorkshop)

const NOW = new Date(Date.UTC(2026, 11, 15))   // 15 December 2026

describe('parseWorkshopDate', () => {
  it('reads the registry format', () => {
    expect(parseWorkshopDate('Wednesday 2 September 2026')?.toISOString())
      .toBe('2026-09-02T00:00:00.000Z')
  })

  it('refuses "Date TBC" — the entry that caused the false count', () => {
    expect(parseWorkshopDate('Date TBC')).toBeNull()
  })

  it('refuses empty, missing and nonsense', () => {
    expect(parseWorkshopDate(undefined)).toBeNull()
    expect(parseWorkshopDate('')).toBeNull()
    expect(parseWorkshopDate('soon')).toBeNull()
    expect(parseWorkshopDate('Wednesday 2 Septembre 2026')).toBeNull()
  })

  it('refuses a date the calendar does not have', () => {
    expect(parseWorkshopDate('31 February 2026')).toBeNull()
  })
})

describe('workshopRecord', () => {
  it('counts only what has happened', () => {
    const r = workshopRecord(
      [w('2 September 2026'), w('7 October 2026'), w('2 December 2026'), w('6 January 2027')],
      NOW,
    )
    expect(r.held).toBe(3)
    expect(r.since).toBe('September 2026')
  })

  it('does not count an undated announcement', () => {
    const r = workshopRecord([w('2 September 2026'), w('Date TBC')], NOW)
    expect(r.held).toBe(1)
  })

  it('says nothing rather than something false when none have run', () => {
    const r = workshopRecord([w('6 January 2027'), w('Date TBC')], NOW)
    expect(r).toEqual({ held: 0, since: null, place: null })
  })

  it('takes the town from the venue, without the postcode', () => {
    const r = workshopRecord(
      [w('2 September 2026', ['Ilford Community Centre', '15 Albert Road', 'Ilford IG1 1NG'])],
      NOW,
    )
    expect(r.place).toBe('Ilford')
  })

  // The claim the public actually reads. If the registry changes, this is the
  // test that notices the page is now saying something else.
  it('the real registry gives four held workshops in Ilford since September 2026', () => {
    const r = workshopRecord(communityWorkshops, NOW)
    expect(r).toEqual({ held: 4, since: 'September 2026', place: 'Ilford' })
  })

  it('the registry has five entries, so the fifth is being excluded on purpose', () => {
    expect(communityWorkshops).toHaveLength(5)
  })
})
