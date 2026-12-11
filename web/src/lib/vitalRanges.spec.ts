import { describe, expect, it } from 'vitest'
import type { Observation, ReferenceRange } from '@/api/types'
import { edgeLabelSpot, niceTicks, tickLabels, trianglePath, valueExtent } from './chart'
import {
  historySummary,
  outOfRange,
  outsideBySide,
  outsideCount,
  rangeText,
  rangeWords,
  summarizeVitals,
  usableRange,
  vitalCodeOf,
  vitalHistory,
  vitalHistoryPath,
  vitalSentence,
} from './vitals'

const LOINC = 'http://loinc.org'
let n = 0
const day = (d: number) => new Date(Date.UTC(2026, 11, 6, 12) - d * 86_400_000).toISOString()
const range = (low?: number, high?: number, unit = '/min', over: Partial<ReferenceRange> = {}): ReferenceRange => ({
  ...(low !== undefined ? { low: { value: low, unit } } : {}),
  ...(high !== undefined ? { high: { value: high, unit } } : {}),
  ...over,
})
const heart = (daysAgo: number, value: number, over: Partial<Observation> = {}): Observation => ({
  id: `hr-${++n}`,
  status: 'final',
  category: [{ coding: [{ code: 'vital-signs' }] }],
  code: { coding: [{ system: LOINC, code: '8867-4', display: 'Heart rate' }] },
  subject: { reference: 'Patient/p1' },
  effectiveDateTime: day(daysAgo),
  valueQuantity: { value, unit: '/min' },
  createdAt: '',
  updatedAt: '',
  ...over,
})
const bp = (daysAgo: number, sys: number, dia: number, ranges = true): Observation => ({
  ...heart(daysAgo, 0),
  code: { coding: [{ system: LOINC, code: '85354-9', display: 'Blood pressure panel' }] },
  valueQuantity: undefined,
  component: [
    {
      code: { coding: [{ system: LOINC, code: '8480-6' }] },
      valueQuantity: { value: sys, unit: 'mm[Hg]' },
      ...(ranges ? { referenceRange: [range(undefined, 130, 'mm[Hg]')] } : {}),
    },
    {
      code: { coding: [{ system: LOINC, code: '8462-4' }] },
      valueQuantity: { value: dia, unit: 'mm[Hg]' },
      ...(ranges ? { referenceRange: [range(undefined, 85, 'mm[Hg]')] } : {}),
    },
  ],
})
const normal = [range(60, 100)]

describe('usableRange', () => {
  it('takes numeric limits in the same unit, either end open', () => {
    expect(usableRange([range(60, 100)], '/min')).toEqual({ low: 60, high: 100 })
    expect(usableRange([range(undefined, 130, 'mm[Hg]')], 'mm[Hg]')).toEqual({ high: 130 })
    expect(usableRange([range(95, undefined, '%')], '%')).toEqual({ low: 95 })
    // A limit with no unit is taken as the reading's.
    expect(usableRange([{ low: { value: 60 }, high: { value: 100 } }], '/min')).toEqual({ low: 60, high: 100 })
  })

  it('skips what a line cannot shade, and assumes nothing without a range', () => {
    expect(usableRange(undefined, '/min')).toBeUndefined()
    expect(usableRange([], '/min')).toBeUndefined()
    expect(usableRange([{ text: 'Normal for age' }], '/min')).toBeUndefined()
    expect(usableRange([range(60, 100, 'Hz')], '/min')).toBeUndefined()
    expect(usableRange([range(100, 60)], '/min')).toBeUndefined()
    expect(usableRange([range(60, 100, '/min', { appliesTo: [{ text: 'Female' }] })], '/min')).toBeUndefined()
    expect(usableRange([range(60, 100, '/min', { age: { low: { value: 18, unit: 'a' } } })], '/min')).toBeUndefined()
    expect(usableRange([range(60, 100, '/min', { type: { coding: [{ code: 'treatment' }] } })], '/min')).toBeUndefined()
    expect(usableRange([{ low: { value: 60, comparator: '>=', unit: '/min' } }], '/min')).toBeUndefined()
  })

  it('takes the first range that fits, including one typed normal', () => {
    const ranges = [range(1, 2, 'Hz'), range(55, 95, '/min', { type: { coding: [{ code: 'normal' }] } }), range(60, 100)]
    expect(usableRange(ranges, '/min')).toEqual({ low: 55, high: 95 })
  })
})

describe('outOfRange', () => {
  it('says which side, and nothing inside or without a range', () => {
    expect(outOfRange(59, { low: 60, high: 100 })).toBe('low')
    expect(outOfRange(101, { low: 60, high: 100 })).toBe('high')
    // Both ends are inclusive.
    expect(outOfRange(60, { low: 60, high: 100 })).toBeUndefined()
    expect(outOfRange(100, { low: 60, high: 100 })).toBeUndefined()
    expect(outOfRange(500, { low: 60 })).toBeUndefined()
    expect(outOfRange(500, undefined)).toBeUndefined()
  })
})

describe('trend lines with a normal range', () => {
  it('uses the newest reading that records a range, and marks readings outside it', () => {
    const [v] = summarizeVitals([
      heart(0, 72, { referenceRange: normal }),
      heart(1, 104),
      heart(2, 58, { referenceRange: [range(50, 120)] }),
      heart(3, 70),
    ])
    const s = v!.series[0]!
    expect(s.range).toEqual({ low: 60, high: 100 })
    expect(s.points.map((p) => p.out)).toEqual([undefined, 'low', 'high', undefined])
    expect(outsideBySide(v!.series)).toEqual({ high: 1, low: 1 })
    expect(outsideCount(v!.series)).toEqual({ outside: 2, of: 4 })
  })

  it('has no range or marks when no reading records one', () => {
    const [v] = summarizeVitals([heart(0, 72), heart(1, 140), heart(2, 30)])
    expect(v!.series[0]!.range).toBeUndefined()
    expect(v!.series[0]!.points.every((p) => !p.out)).toBe(true)
    expect(rangeText(v!.series)).toBe('')
  })

  it('takes blood pressure ranges from the systolic and diastolic components', () => {
    const [v] = summarizeVitals([bp(0, 142, 84), bp(1, 128, 88, false), bp(2, 120, 80, false)])
    expect(v!.series.map((s) => s.range)).toEqual([{ high: 130 }, { high: 85 }])
    expect(v!.series[0]!.points.map((p) => p.out)).toEqual([undefined, undefined, 'high'])
    expect(v!.series[1]!.points.map((p) => p.out)).toEqual([undefined, 'high', undefined])
    // A reading counts once even with both out; here each is out on one side.
    expect(outsideCount(v!.series)).toEqual({ outside: 2, of: 3 })
    expect(rangeText(v!.series)).toBe('systolic up to 130, diastolic up to 85')
    expect(rangeText(v!.series, 'mm[Hg]')).toBe('systolic up to 130, diastolic up to 85 mm[Hg]')
  })

  it('puts the range in words', () => {
    expect(rangeWords({ low: 60, high: 100 })).toBe('60 to 100')
    expect(rangeWords({ high: 130 }, 'mm[Hg]')).toBe('up to 130 mm[Hg]')
    expect(rangeWords({ low: 95 }, '%')).toBe('at least 95 %')
  })

  it('tells screen readers the range and how many readings fall outside it', () => {
    const [v] = summarizeVitals([heart(0, 72, { referenceRange: normal }), heart(1, 104), heart(2, 70)])
    expect(vitalSentence(v!, 'just now')).toBe(
      '72 per minute, taken just now, trend rising over 3 readings, normal range 60 to 100 per minute, 1 of 3 readings outside it.',
    )
    const [w] = summarizeVitals([heart(0, 72, { referenceRange: normal })])
    expect(vitalSentence(w!, 'just now')).toBe('72 per minute, taken just now, one reading, normal range 60 to 100 per minute.')
  })
})

describe('vitalHistory', () => {
  it('lists every reading newest first, with how each sits against the range', () => {
    const h = vitalHistory([
      heart(2, 104),
      heart(0, 72, { referenceRange: normal, interpretation: [{ coding: [{ code: 'N' }] }] }),
      heart(1, 58, { interpretation: [{ coding: [{ code: 'L' }] }] }),
      heart(3, 0, { valueQuantity: undefined, dataAbsentReason: { text: 'Not performed' } }),
      heart(4, 1, { valueQuantity: { value: 1, unit: 'Hz' } }),
      heart(5, 200, { status: 'entered-in-error' }),
      heart(6, 200, { status: 'cancelled' }),
    ])
    expect(h.name).toBe('Heart rate')
    expect(h.unit).toBe('/min')
    expect(h.excluded).toBe(2)
    expect(h.readings.map((r) => r.value)).toEqual(['72', '58', '104', '', '1'])
    expect(h.readings.map((r) => r.unit)).toEqual(['/min', '/min', '/min', '', 'Hz'])
    expect(h.readings.map((r) => r.outside)).toEqual([[], [{ label: '', side: 'low' }], [{ label: '', side: 'high' }], undefined, undefined])
    expect(h.readings.map((r) => r.abnormal)).toEqual([false, true, false, false, false])
    // The chart has every numeric reading in the newest unit, oldest first.
    expect(h.series[0]!.points.map((p) => p.value)).toEqual([104, 58, 72])
  })

  it('keeps every reading on the chart, not only the newest twelve', () => {
    const h = vitalHistory(Array.from({ length: 30 }, (_, i) => heart(i, 60 + i)))
    expect(h.series[0]!.points).toHaveLength(30)
    expect(h.readings).toHaveLength(30)
  })

  it('names each blood pressure reading that is out', () => {
    const h = vitalHistory([bp(0, 142, 90), bp(1, 120, 80)])
    expect(h.readings[0]!.value).toBe('142/90')
    expect(h.readings[0]!.outside).toEqual([
      { label: 'Systolic', side: 'high' },
      { label: 'Diastolic', side: 'high' },
    ])
    expect(h.readings[1]!.outside).toEqual([])
  })

  it('does not compare readings when no range is recorded', () => {
    const h = vitalHistory([heart(0, 72), heart(1, 140)])
    expect(h.readings.every((r) => r.outside === undefined)).toBe(true)
  })

  it('is empty, with the count left out, when every reading was withdrawn', () => {
    const h = vitalHistory([heart(0, 72, { status: 'entered-in-error' })])
    expect(h).toEqual({ name: '', unit: '', series: [], readings: [], excluded: 1 })
    expect(historySummary(h)).toEqual([])
  })

  it('describes the chart in words', () => {
    const h = vitalHistory([heart(0, 72, { referenceRange: normal }), heart(10, 104), heart(20, 58), heart(30, 80)])
    const text = historySummary(h).join(' ')
    expect(text).toMatch(/^4 readings from .+ to .+\. Values 58 to 104 \/min\. Trend falling\. /)
    expect(text).toContain('Normal range 60 to 100 /min: 1 above it, 1 below it.')
    const bph = vitalHistory([bp(0, 120, 80), bp(5, 122, 81)])
    expect(historySummary(bph).join(' ')).toContain('Systolic 120 to 122, diastolic 80 to 81 mm[Hg].')
    expect(historySummary(bph).join(' ')).toContain('every reading within it')
    expect(historySummary(vitalHistory([heart(0, 72)]))[0]).toMatch(/^One reading, on /)
  })
})

describe('history links', () => {
  it('points at the sign by code, with its system', () => {
    const [v] = summarizeVitals([heart(0, 72)])
    expect(vitalHistoryPath('p 1', v!)).toEqual({ path: '/patients/p%201/vitals/8867-4', query: { system: LOINC } })
    expect(vitalHistoryPath('p1', { code: { code: '8867-4' } })).toEqual({ path: '/patients/p1/vitals/8867-4', query: {} })
  })

  it('has none for a sign known only by its text', () => {
    const [v] = summarizeVitals([heart(0, 72, { code: { text: 'Pulse' } })])
    expect(v!.code).toBeUndefined()
    expect(vitalHistoryPath('p1', v!)).toBeUndefined()
  })

  it('knows a vital sign reading from its category', () => {
    expect(vitalCodeOf(heart(0, 72))).toEqual({ system: LOINC, code: '8867-4' })
    expect(vitalCodeOf({ ...heart(0, 72), category: [{ coding: [{ code: 'laboratory' }] }] })).toBeUndefined()
    expect(vitalCodeOf({ ...heart(0, 72), category: undefined })).toBeUndefined()
  })
})

describe('chart helpers', () => {
  it('picks round ticks that cover the values', () => {
    expect(niceTicks(58, 104)).toEqual([40, 60, 80, 100, 120])
    expect(niceTicks(36.6, 37.4)).toEqual([36.6, 36.8, 37, 37.2, 37.4])
    expect(niceTicks(72, 72).length).toBeGreaterThan(1)
    expect(niceTicks(Number.NaN, 1)).toEqual([])
  })

  it('labels ticks with matching decimals', () => {
    expect(tickLabels([36.8, 37, 37.2])).toEqual(['36.8', '37.0', '37.2'])
    expect(tickLabels([40, 60])).toEqual(['40', '60'])
  })

  it('fits the values and both ends of a range', () => {
    expect(valueExtent([{ label: '', points: [{ at: 0, value: 70 }], range: { low: 60, high: 100 } }])).toEqual([60, 100])
    expect(valueExtent([{ label: '', points: [] }])).toBeUndefined()
  })

  it('points the triangle the way the reading is out', () => {
    expect(trianglePath('high', 10, 10, 5)).toBe('M10 5L15 14.5L5 14.5Z')
    expect(trianglePath('low', 10, 10, 5)).toBe('M10 15L15 5.5L5 5.5Z')
  })
})

describe('range edge labels', () => {
  const plot = { left: 40, right: 640, top: 10, bottom: 230 }
  const label = 'Systolic 130' // about 74 pixels wide

  it('sits above the edge at the right when nothing is drawn there', () => {
    const flat = [{ x: 40, y: 200 }, { x: 640, y: 200 }]
    expect(edgeLabelSpot(label, 100, plot, [flat])).toEqual({ x: 636, y: 96, anchor: 'end' })
  })

  it('moves to the left when a line runs under the words at the right', () => {
    // Rising through the edge near the right end, as a systolic line that crosses its limit.
    const rising = [{ x: 40, y: 200 }, { x: 560, y: 120 }, { x: 640, y: 80 }]
    expect(edgeLabelSpot(label, 100, plot, [rising])).toEqual({ x: 44, y: 96, anchor: 'start' })
  })

  it('goes below the edge when the lines run just above it at both ends', () => {
    const above = [{ x: 40, y: 92 }, { x: 640, y: 92 }]
    expect(edgeLabelSpot(label, 100, plot, [above])).toEqual({ x: 636, y: 113, anchor: 'end' })
  })

  it('keeps a reading clear of the words, not only the line between readings', () => {
    const dot = [{ x: 600, y: 96 }]
    expect(edgeLabelSpot(label, 100, plot, [dot]).anchor).toBe('start')
  })

  it('stays inside the plot, and falls back to the right when nowhere is clear', () => {
    // An edge at the very top has no room above it.
    expect(edgeLabelSpot(label, 12, plot, [])).toEqual({ x: 636, y: 25, anchor: 'end' })
    const busy = [{ x: 40, y: 96 }, { x: 640, y: 96 }, { x: 640, y: 113 }, { x: 40, y: 113 }]
    expect(edgeLabelSpot(label, 100, plot, [busy])).toEqual({ x: 636, y: 96, anchor: 'end' })
  })
})
