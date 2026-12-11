import { describe, expect, it } from 'vitest'
import { HISTORY_RANGES, parseHistoryRange, rangeCovered, rangeStart, rangeWords, readingsSince } from './historyRange'

const DAY = 86_400_000
const NOW = Date.parse('2026-12-11T12:00:00Z')
const at = (daysAgo: number) => ({ effectiveDateTime: new Date(NOW - daysAgo * DAY).toISOString() })

describe('history time ranges', () => {
  it('offers the last 7, 30 and 90 days, the last year and everything, in that order', () => {
    expect(HISTORY_RANGES.map((r) => r.label)).toEqual(['7 days', '30 days', '90 days', '1 year', 'All'])
  })

  it('reads a range from the query, falling back to every reading', () => {
    expect(parseHistoryRange('30d')).toBe('30d')
    expect(parseHistoryRange('1y')).toBe('1y')
    expect(parseHistoryRange('')).toBe('all')
    expect(parseHistoryRange('14d')).toBe('all')
    expect(parseHistoryRange('ALL')).toBe('all')
  })

  it('says a range in words', () => {
    expect(rangeWords('7d')).toBe('the last 7 days')
    expect(rangeWords('1y')).toBe('the last year')
    expect(rangeWords('all')).toBe('')
  })

  it('counts whole days back from now, and a year back to the same date', () => {
    expect(rangeStart('7d', NOW)).toBe(NOW - 7 * DAY)
    expect(rangeStart('90d', NOW)).toBe(NOW - 90 * DAY)
    expect(new Date(rangeStart('1y', NOW)!).toISOString()).toBe('2025-12-11T12:00:00.000Z')
    expect(rangeStart('all', NOW)).toBeUndefined()
  })

  it('keeps the readings taken since the start, leaving out any whose time cannot be read', () => {
    const list = [at(1), at(6.9), at(7.1), { effectiveDateTime: 'not a date' }, at(40)]
    expect(readingsSince(list, NOW - 7 * DAY)).toEqual([list[0], list[1]])
    expect(readingsSince(list, undefined)).toEqual(list)
  })

  it('knows when the loaded readings reach back to the start of a range', () => {
    const page = [at(0), at(20), at(45)]
    // The oldest loaded is older than 30 days: nothing in the range is left to load.
    expect(rangeCovered(page, NOW - 30 * DAY, false)).toBe(true)
    // It is not older than 90 days, so older pages may still hold some.
    expect(rangeCovered(page, NOW - 90 * DAY, false)).toBe(false)
    // Every page loaded covers any range.
    expect(rangeCovered(page, NOW - 90 * DAY, true)).toBe(true)
    expect(rangeCovered(page, undefined, true)).toBe(true)
    // Every reading needs every page.
    expect(rangeCovered(page, undefined, false)).toBe(false)
    expect(rangeCovered([], NOW - 7 * DAY, false)).toBe(false)
  })
})
