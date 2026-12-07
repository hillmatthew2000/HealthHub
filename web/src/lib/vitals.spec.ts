import { describe, expect, it } from 'vitest'
import type { Observation } from '@/api/types'
import { spokenUnit, summarizeVitals, trendOf, trendText, TREND_MAX_POINTS, vitalSentence } from './vitals'

const LOINC = 'http://loinc.org'
let n = 0
const day = (d: number) => new Date(Date.UTC(2026, 11, 6) - d * 86_400_000).toISOString()
const obs = (code: string, display: string, daysAgo: number, value: number | undefined, unit = '/min', over: Partial<Observation> = {}): Observation => ({
  id: `obs-${++n}`,
  status: 'final',
  code: { coding: [{ system: LOINC, code, display }] },
  subject: { reference: 'Patient/p1' },
  effectiveDateTime: day(daysAgo),
  ...(value === undefined ? {} : { valueQuantity: { value, unit } }),
  createdAt: '',
  updatedAt: '',
  ...over,
})
const bp = (daysAgo: number, sys: number, dia: number, over: Partial<Observation> = {}): Observation =>
  obs('85354-9', 'Blood pressure panel', daysAgo, undefined, '', {
    component: [
      { code: { coding: [{ system: LOINC, code: '8480-6', display: 'Systolic blood pressure' }] }, valueQuantity: { value: sys, unit: 'mm[Hg]' } },
      { code: { coding: [{ system: LOINC, code: '8462-4', display: 'Diastolic blood pressure' }] }, valueQuantity: { value: dia, unit: 'mm[Hg]' } },
    ],
    ...over,
  })

describe('trendOf', () => {
  const pts = (...values: number[]) => values.map((value, i) => ({ at: i, value }))
  it('needs three readings', () => {
    expect(trendOf(pts(60, 70))).toBeUndefined()
    expect(trendOf(pts(60, 65, 70))).toBe('rising')
    expect(trendOf(pts(80, 75, 70))).toBe('falling')
  })
  it('calls a change under 2% steady', () => {
    expect(trendOf(pts(36.8, 37.0, 36.9))).toBe('steady')
    expect(trendOf(pts(0, 0, 0))).toBe('steady')
  })
})

describe('summarizeVitals', () => {
  it('keeps the latest reading of each sign, in chart order', () => {
    const list = [
      obs('29463-7', 'Body weight', 1, 70.6, 'kg'),
      obs('8867-4', 'Heart rate', 3, 70),
      obs('8867-4', 'Heart rate', 0, 72),
      bp(2, 142, 84),
      obs('12345-6', 'Something else', 0, 5, 'mg'),
    ]
    const out = summarizeVitals(list)
    expect(out.map((v) => v.name)).toEqual(['Blood pressure panel', 'Heart rate', 'Body weight', 'Something else'])
    const hr = out[1]!
    expect(hr.value).toBe('72')
    expect(hr.unit).toBe('/min')
    expect(hr.readings).toBe(2)
    expect(hr.latest.effectiveDateTime).toBe(day(0))
    // Oldest first for the line, and no trend from two readings.
    expect(hr.series[0]!.points.map((p) => p.value)).toEqual([70, 72])
    expect(hr.series[0]!.trend).toBeUndefined()
  })

  it('shows a blood pressure panel as systolic/diastolic with a line for each', () => {
    const [v] = summarizeVitals([bp(0, 142, 84, { interpretation: [{ coding: [{ code: 'H' }] }] }), bp(7, 138, 86), bp(14, 130, 84)])
    expect(v!.value).toBe('142/84')
    expect(v!.unit).toBe('mm[Hg]')
    expect(v!.abnormal).toBe(true)
    expect(v!.series.map((s) => s.label)).toEqual(['Systolic', 'Diastolic'])
    expect(v!.series[0]!.points.map((p) => p.value)).toEqual([130, 138, 142])
    expect(v!.series[0]!.trend).toBe('rising')
    expect(v!.series[1]!.trend).toBe('steady')
    expect(trendText(v!)).toBe('systolic rising, diastolic steady over 3 readings')
  })

  it('leaves out readings entered in error, canceled, or with no value', () => {
    const out = summarizeVitals([
      obs('8867-4', 'Heart rate', 0, 140, '/min', { status: 'entered-in-error' }),
      obs('8867-4', 'Heart rate', 1, 72),
      obs('8310-5', 'Body temperature', 0, 37, 'Cel', { status: 'cancelled' }),
      obs('9279-1', 'Respiratory rate', 0, undefined),
    ])
    expect(out).toHaveLength(1)
    expect(out[0]!.value).toBe('72')
    expect(out[0]!.readings).toBe(1)
  })

  it('draws only plain numbers in the latest unit, and at most the newest few', () => {
    const many = Array.from({ length: 20 }, (_, i) => obs('8867-4', 'Heart rate', 20 - i, 60 + i))
    const other = obs('8867-4', 'Heart rate', 30, 1, 'Hz')
    const above = obs('8867-4', 'Heart rate', 31, 0, '/min', { valueQuantity: { value: 200, comparator: '>', unit: '/min' } })
    const [v] = summarizeVitals([...many, other, above])
    expect(v!.readings).toBe(22)
    expect(v!.series[0]!.points).toHaveLength(TREND_MAX_POINTS)
    expect(v!.series[0]!.points[TREND_MAX_POINTS - 1]!.value).toBe(79)
  })

  it('keeps a comparator on the latest value, and text values without a line', () => {
    const [a] = summarizeVitals([obs('8867-4', 'Heart rate', 0, 0, '/min', { valueQuantity: { value: 40, comparator: '<', unit: '/min' } })])
    expect(a!.value).toBe('<40')
    expect(a!.series).toEqual([])
    const [b] = summarizeVitals([obs('x', 'Pain', 0, undefined, '', { valueString: 'Mild' })])
    expect(b!.value).toBe('Mild')
    expect(b!.unit).toBe('')
    expect(b!.series).toEqual([])
  })
})

describe('vital sign sentences', () => {
  it('says the value, the unit, when and the trend', () => {
    const [v] = summarizeVitals([obs('8867-4', 'Heart rate', 0, 72), obs('8867-4', 'Heart rate', 3, 70), obs('8867-4', 'Heart rate', 9, 65)])
    expect(vitalSentence(v!, '2 hours ago')).toBe('72 per minute, taken 2 hours ago, trend rising over 3 readings.')
  })
  it('reads blood pressure as one number over another', () => {
    const [v] = summarizeVitals([bp(0, 142, 84, { interpretation: [{ coding: [{ code: 'H' }] }] })])
    expect(vitalSentence(v!, 'yesterday')).toBe('142 over 84 millimeters of mercury, taken yesterday, one reading, abnormal.')
  })
  it('reads units it does not know as written', () => {
    expect(spokenUnit('Cel')).toBe('degrees Celsius')
    expect(spokenUnit('mmol/L')).toBe('mmol/L')
  })
})
