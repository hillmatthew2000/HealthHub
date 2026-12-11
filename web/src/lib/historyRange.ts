import type { Observation } from '@/api/types'

// The time range the history of one vital sign is narrowed to: the last 7,
// 30 or 90 days, the last year, or everything. It lives in the page's
// ?range query, so it survives a reload and coming back to the page.

export const HISTORY_RANGES = [
  { value: '7d', label: '7 days', words: 'the last 7 days', days: 7 },
  { value: '30d', label: '30 days', words: 'the last 30 days', days: 30 },
  { value: '90d', label: '90 days', words: 'the last 90 days', days: 90 },
  { value: '1y', label: '1 year', words: 'the last year', days: 0 },
  { value: 'all', label: 'All', words: '', days: 0 },
] as const

export type HistoryRange = (typeof HISTORY_RANGES)[number]['value']

/** Every reading, the range when the query names none or one it does not know. */
export const DEFAULT_HISTORY_RANGE: HistoryRange = 'all'

const DAY = 86_400_000

/** The range a ?range query value names, or the default. */
export function parseHistoryRange(value: string): HistoryRange {
  return HISTORY_RANGES.find((r) => r.value === value)?.value ?? DEFAULT_HISTORY_RANGE
}

/** The range in words, for "in the last 30 days"; empty for every reading. */
export function rangeWords(range: HistoryRange): string {
  return HISTORY_RANGES.find((r) => r.value === range)?.words ?? ''
}

/**
 * When the range starts, in milliseconds since the epoch, counting back
 * from now: whole days, or the same date a year before. Undefined for
 * every reading.
 */
export function rangeStart(range: HistoryRange, now: number): number | undefined {
  if (range === 'all') return undefined
  if (range === '1y') {
    const d = new Date(now)
    d.setFullYear(d.getFullYear() - 1)
    return d.getTime()
  }
  const days = HISTORY_RANGES.find((r) => r.value === range)!.days
  return now - days * DAY
}

/** When a reading was taken, or undefined when its time cannot be read. */
export function takenAt(o: Pick<Observation, 'effectiveDateTime'>): number | undefined {
  const t = Date.parse(o.effectiveDateTime)
  return Number.isNaN(t) ? undefined : t
}

/** The readings taken at or after start; every reading without a start. */
export function readingsSince<T extends Pick<Observation, 'effectiveDateTime'>>(observations: readonly T[], start: number | undefined): T[] {
  if (start === undefined) return [...observations]
  return observations.filter((o) => {
    const t = takenAt(o)
    return t !== undefined && t >= start
  })
}

/**
 * Whether the readings loaded so far hold every reading since start. The
 * API returns them newest first, so once the oldest loaded reading is
 * older than start, or every page is loaded, nothing in the range is left.
 * Without a start, only every page holds every reading.
 */
export function rangeCovered(observations: readonly Pick<Observation, 'effectiveDateTime'>[], start: number | undefined, allLoaded: boolean): boolean {
  if (allLoaded) return true
  if (start === undefined) return false
  let oldest = Infinity
  for (const o of observations) {
    const t = takenAt(o)
    if (t !== undefined && t < oldest) oldest = t
  }
  return oldest < start
}
