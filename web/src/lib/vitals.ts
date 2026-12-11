import type { Observation, Quantity, ReferenceRange } from '@/api/types'
import { formatDate, formatValue, isAbnormal, observationTitle } from './format'

// The vital signs summary on the patient record overview: the latest reading
// of each vital sign, with the readings before it for a small trend line.
// Also the full history of one sign, for its own page.

/** How many vital sign readings the overview asks for. */
export const VITALS_LIMIT = 50
/** A trend line needs at least this many numeric readings. */
export const TREND_MIN_POINTS = 3
/** At most this many readings are drawn in a trend line, the newest. */
export const TREND_MAX_POINTS = 12
/** A change smaller than this share of the average reads as steady. */
const STEADY_SHARE = 0.02

export type Trend = 'rising' | 'falling' | 'steady'

/** Which side of the normal range a reading falls, when it is outside it. */
export type OutOfRange = 'low' | 'high'

/**
 * The normal range a trend line shades, from a reading's own reference
 * range. Either end may be open, as in "up to 130".
 */
export interface VitalRange {
  low?: number
  high?: number
}

export interface VitalPoint {
  /** Milliseconds since the epoch. */
  at: number
  value: number
  /** Set when the series has a range and the reading is outside it. */
  out?: OutOfRange
}

export interface VitalSeries {
  /** "Systolic" or "Diastolic" for a blood pressure panel, else empty. */
  label: string
  /** Oldest first, at most TREND_MAX_POINTS on the overview. */
  points: VitalPoint[]
  /** Set when there are at least TREND_MIN_POINTS points. */
  trend?: Trend
  /** The normal range, from the newest reading that records one this series can use. */
  range?: VitalRange
}

export interface VitalSummary {
  key: string
  /** The code its history page filters on, when the sign is coded. */
  code?: VitalCode
  name: string
  latest: Observation
  /** The latest value without its unit, such as "72" or "142/84". */
  value: string
  unit: string
  abnormal: boolean
  /** How many readings of this sign the summary saw. */
  readings: number
  /** One series, or two (systolic, diastolic) for blood pressure. Empty when not numeric. */
  series: VitalSeries[]
}

export interface VitalCode {
  system?: string
  code: string
}

const LOINC_SYSTOLIC = '8480-6'
const LOINC_DIASTOLIC = '8462-4'
const BP_PANELS = new Set(['85354-9', '55284-4', '35094-2'])

// The usual order of vital signs on a chart; anything else follows, newest first.
const ORDER = [
  ...BP_PANELS,
  '8867-4', // heart rate
  '9279-1', // respiratory rate
  '8310-5', // body temperature
  '59408-5', // oxygen saturation by pulse oximetry
  '2708-6', // oxygen saturation
  LOINC_SYSTOLIC,
  LOINC_DIASTOLIC,
  '29463-7', // body weight
  '8302-2', // body height
  '39156-5', // body mass index
]

// Readings that were never valid are left out.
const EXCLUDED = new Set(['entered-in-error', 'cancelled'])

function primaryCoding(o: Observation): VitalCode | undefined {
  const c = o.code.coding?.find((x) => x.code)
  return c?.code ? { ...(c.system ? { system: c.system } : {}), code: c.code } : undefined
}

function primaryCode(o: Observation): string {
  return primaryCoding(o)?.code ?? ''
}

function groupKey(o: Observation): string {
  const c = primaryCoding(o)
  return c ? `${c.system ?? ''}|${c.code}` : `text|${observationTitle(o).trim().toLowerCase()}`
}

function unitOf(q: Quantity | undefined): string {
  return q?.unit || q?.code || ''
}

function time(o: Observation): number {
  const t = Date.parse(o.effectiveDateTime)
  return Number.isNaN(t) ? 0 : t
}

function componentOf(o: Observation, code: string) {
  return o.component?.find((c) => c.code.coding?.some((x) => x.code === code))
}

function component(o: Observation, code: string): Quantity | undefined {
  return componentOf(o, code)?.valueQuantity
}

/** The systolic and diastolic readings of a blood pressure panel, when both are plain numbers in one unit. */
function bloodPressure(o: Observation): { sys: number; dia: number; unit: string } | undefined {
  const sys = component(o, LOINC_SYSTOLIC)
  const dia = component(o, LOINC_DIASTOLIC)
  if (typeof sys?.value !== 'number' || typeof dia?.value !== 'number' || sys.comparator || dia.comparator) return undefined
  if (unitOf(sys) !== unitOf(dia)) return undefined
  return { sys: sys.value, dia: dia.value, unit: unitOf(sys) }
}

/** A plain numeric quantity, the kind a trend line can show. */
function numeric(o: Observation): { value: number; unit: string } | undefined {
  const q = o.valueQuantity
  if (typeof q?.value !== 'number' || q.comparator || !Number.isFinite(q.value)) return undefined
  return { value: q.value, unit: unitOf(q) }
}

/**
 * The first reference range a trend line can shade for values in unit: a
 * normal range (or one of no stated type) for everyone, with at least one
 * numeric limit in that unit. A range for a sex or an age group is skipped,
 * as the line cannot tell which applies. Nothing is assumed when there is
 * none: the app has no default ranges of its own.
 */
export function usableRange(ranges: readonly ReferenceRange[] | undefined, unit: string): VitalRange | undefined {
  for (const r of ranges ?? []) {
    if (r.appliesTo?.length || r.age) continue
    const type = r.type?.coding?.find((c) => c.code)?.code
    if (type && type !== 'normal') continue
    const limit = (q: Quantity | undefined): number | undefined | false => {
      if (!q || typeof q.value !== 'number') return undefined
      if (!Number.isFinite(q.value) || q.comparator || (unitOf(q) && unitOf(q) !== unit)) return false
      return q.value
    }
    const low = limit(r.low)
    const high = limit(r.high)
    if (low === false || high === false) continue
    if (low === undefined && high === undefined) continue
    if (low !== undefined && high !== undefined && low > high) continue
    return { ...(low !== undefined ? { low } : {}), ...(high !== undefined ? { high } : {}) }
  }
  return undefined
}

/** Whether value is below or above range; undefined when inside it, or with no range. */
export function outOfRange(value: number, range: VitalRange | undefined): OutOfRange | undefined {
  if (!range) return undefined
  if (range.low !== undefined && value < range.low) return 'low'
  if (range.high !== undefined && value > range.high) return 'high'
  return undefined
}

/**
 * Rising, falling or steady, from the oldest to the newest point shown. A
 * change under 2% of the average of the two counts as steady, so a
 * temperature of 36.8 then 36.9 does not read as rising.
 */
export function trendOf(points: readonly VitalPoint[]): Trend | undefined {
  if (points.length < TREND_MIN_POINTS) return undefined
  const first = points[0]!.value
  const last = points[points.length - 1]!.value
  const scale = Math.max(Math.abs((first + last) / 2), Number.EPSILON)
  const change = (last - first) / scale
  if (Math.abs(change) < STEADY_SHARE) return 'steady'
  return change > 0 ? 'rising' : 'falling'
}

interface RawPoint {
  at: number
  value: number
  ranges: readonly ReferenceRange[] | undefined
}

/** A series from readings oldest first, keeping the newest max of them. */
function series(label: string, raw: readonly RawPoint[], unit: string, max: number): VitalSeries {
  let range: VitalRange | undefined
  for (let i = raw.length - 1; i >= 0 && !range; i--) range = usableRange(raw[i]!.ranges, unit)
  const shown = raw.slice(-max).map(({ at, value }) => {
    const out = outOfRange(value, range)
    return out ? { at, value, out } : { at, value }
  })
  return { label, points: shown, trend: trendOf(shown), ...(range ? { range } : {}) }
}

interface Analysis {
  name: string
  value: string
  unit: string
  abnormal: boolean
  series: VitalSeries[]
}

/** One sign's readings, newest first, as a value, a unit and trend series. */
function analyze(readings: readonly Observation[], max: number): Analysis {
  const latest = readings[0]!
  const oldestFirst = [...readings].reverse()
  const bp = bloodPressure(latest)
  if (bp) {
    const panels = oldestFirst.flatMap((o) => {
      const r = bloodPressure(o)
      return r && r.unit === bp.unit ? [{ o, at: time(o), ...r }] : []
    })
    return {
      name: observationTitle(latest),
      value: `${bp.sys}/${bp.dia}`,
      unit: bp.unit,
      abnormal: isAbnormal(latest) || (latest.component ?? []).some(isAbnormal),
      series: [
        series('Systolic', panels.map((p) => ({ at: p.at, value: p.sys, ranges: componentOf(p.o, LOINC_SYSTOLIC)?.referenceRange })), bp.unit, max),
        series('Diastolic', panels.map((p) => ({ at: p.at, value: p.dia, ranges: componentOf(p.o, LOINC_DIASTOLIC)?.referenceRange })), bp.unit, max),
      ],
    }
  }
  const n = numeric(latest)
  const points = n
    ? oldestFirst.flatMap((o) => {
        const r = numeric(o)
        return r && r.unit === n.unit ? [{ at: time(o), value: r.value, ranges: o.referenceRange }] : []
      })
    : []
  return {
    name: observationTitle(latest),
    ...readingValue(latest),
    abnormal: isAbnormal(latest),
    series: n ? [series('', points, n.unit, max)] : [],
  }
}

/** A reading's value without its unit ("72", "<40", "142/84", "Mild"), and its unit. */
function readingValue(o: Observation): { value: string; unit: string } {
  const bp = bloodPressure(o)
  if (bp) return { value: `${bp.sys}/${bp.dia}`, unit: bp.unit }
  const q = o.valueQuantity
  if (q && typeof q.value === 'number') return { value: `${q.comparator ?? ''}${q.value}`, unit: unitOf(q) }
  return { value: formatValue(o), unit: '' }
}

function summarize(key: string, readings: Observation[]): VitalSummary {
  const latest = readings[0]!
  const a = analyze(readings, TREND_MAX_POINTS)
  const code = primaryCoding(latest)
  return {
    key,
    ...(code ? { code } : {}),
    name: a.name,
    latest,
    value: a.value,
    unit: a.unit,
    abnormal: a.abnormal,
    readings: readings.length,
    series: a.series,
  }
}

/**
 * The latest reading of each vital sign in a list of observations, in the
 * usual chart order. Readings entered in error or canceled are left out, as
 * are readings with no value. The list may come in any order.
 */
export function summarizeVitals(observations: readonly Observation[]): VitalSummary[] {
  const groups = new Map<string, Observation[]>()
  for (const o of observations) {
    if (EXCLUDED.has(o.status)) continue
    if (!formatValue(o) && !bloodPressure(o)) continue
    const key = groupKey(o)
    const list = groups.get(key)
    if (list) list.push(o)
    else groups.set(key, [o])
  }
  const out = [...groups].map(([key, list]) => summarize(key, list.sort((a, b) => time(b) - time(a))))
  const rank = (v: VitalSummary) => {
    const i = ORDER.indexOf(primaryCode(v.latest))
    return i === -1 ? ORDER.length : i
  }
  return out.sort((a, b) => rank(a) - rank(b) || time(b.latest) - time(a.latest))
}

// Units as a screen reader should say them. Anything else is read as written.
const SPOKEN_UNITS: Record<string, string> = {
  '/min': 'per minute',
  'mm[Hg]': 'millimeters of mercury',
  mmHg: 'millimeters of mercury',
  Cel: 'degrees Celsius',
  '[degF]': 'degrees Fahrenheit',
  '%': 'percent',
  kg: 'kilograms',
  g: 'grams',
  '[lb_av]': 'pounds',
  cm: 'centimeters',
  m: 'meters',
  '[in_i]': 'inches',
  'kg/m2': 'kilograms per square meter',
}

export function spokenUnit(unit: string): string {
  return SPOKEN_UNITS[unit] ?? unit
}

/**
 * What a sighted reader takes from the trend line, in words: "trend rising
 * over 5 readings", or for blood pressure "systolic rising, diastolic steady
 * over 5 readings". Without a trend, how many readings there were.
 */
export function trendText(v: Pick<VitalSummary, 'series' | 'readings'>): string {
  const withTrend = v.series.filter((s) => s.trend)
  if (withTrend.length) {
    const n = withTrend[0]!.points.length
    const parts = withTrend.map((s) => (s.label ? `${s.label.toLowerCase()} ${s.trend}` : `trend ${s.trend}`))
    return `${parts.join(', ')} over ${n} readings`
  }
  return v.readings === 1 ? 'one reading' : `${v.readings} readings`
}

/** A range in words: "60 to 100", "up to 130" or "at least 60", then unit if given. */
export function rangeWords(r: VitalRange, unit = ''): string {
  const u = unit ? ` ${unit}` : ''
  if (r.low !== undefined && r.high !== undefined) return `${r.low} to ${r.high}${u}`
  if (r.high !== undefined) return `up to ${r.high}${u}`
  return `at least ${r.low}${u}`
}

/**
 * The normal range of each series that has one, such as "60 to 100", or
 * "systolic up to 130, diastolic up to 85" for blood pressure, with unit
 * once at the end. Empty when no series has a range.
 */
export function rangeText(series: readonly VitalSeries[], unit = ''): string {
  const ranged = series.filter((s) => s.range)
  return ranged
    .map((s, i) => `${s.label ? `${s.label.toLowerCase()} ` : ''}${rangeWords(s.range!, i === ranged.length - 1 ? unit : '')}`)
    .join(', ')
}

/**
 * How many of the readings drawn fall outside a normal range, out of how
 * many. A blood pressure reading counts once, whether its systolic, its
 * diastolic or both are outside.
 */
export function outsideCount(series: readonly VitalSeries[]): { outside: number; of: number } {
  const of = Math.max(0, ...series.map((s) => s.points.length))
  let outside = 0
  for (let i = 0; i < of; i++) if (series.some((s) => s.points[i]?.out)) outside++
  return { outside, of }
}

/** How many of the readings drawn are above and below a normal range. */
export function outsideBySide(series: readonly VitalSeries[]): Record<OutOfRange, number> {
  const out = { high: 0, low: 0 }
  const n = Math.max(0, ...series.map((s) => s.points.length))
  for (let i = 0; i < n; i++) {
    const sides = new Set(series.map((s) => s.points[i]?.out).filter((x) => x !== undefined))
    for (const side of sides) out[side]++
  }
  return out
}

/** The normal range and how many readings fall outside it, as a clause; empty with no range. */
function rangeClause(series: readonly VitalSeries[], unit: string): string {
  const text = rangeText(series, spokenUnit(unit))
  if (!text) return ''
  const { outside, of } = outsideCount(series)
  const count = outside ? `, ${outside} of ${of} ${of === 1 ? 'reading' : 'readings'} outside it` : ''
  return `, normal range ${text}${count}`
}

/** The whole summary of one vital sign as a sentence, without its name. */
export function vitalSentence(v: VitalSummary, when: string): string {
  // A blood pressure of 142/84 is said "142 over 84".
  const reading = v.series.length === 2 ? v.value.replace('/', ' over ') : v.value
  const value = v.unit ? `${reading} ${spokenUnit(v.unit)}` : reading
  return `${value}, taken ${when}, ${trendText(v)}${rangeClause(v.series, v.unit)}${v.abnormal ? ', abnormal' : ''}.`
}

// The history of one vital sign.

/** Where a series' reading falls against its normal range: "Systolic" and "high", say. */
export interface ReadingOutside {
  /** The series label, empty unless blood pressure. */
  label: string
  side: OutOfRange
}

export interface VitalReading {
  observation: Observation
  /** Without its unit, as on the overview; empty when there is none. */
  value: string
  unit: string
  /** Undefined when the reading cannot be compared with a range; empty when inside every one. */
  outside?: ReadingOutside[]
  abnormal: boolean
}

export interface VitalHistory {
  /** The newest reading's name, or empty when there are no readings. */
  name: string
  /** The unit the chart is drawn in. */
  unit: string
  /** Every plain numeric reading in that unit, oldest first. */
  series: VitalSeries[]
  /** Every reading, newest first, including any with no value. */
  readings: VitalReading[]
  /** Readings left out: entered in error or canceled. */
  excluded: number
}

/**
 * The full history of one vital sign from its readings, in any order: every
 * reading for the table, and the numeric ones in the newest unit for the
 * chart, shaded with the normal range where one is recorded. Readings
 * entered in error or canceled are left out and counted.
 */
export function vitalHistory(observations: readonly Observation[]): VitalHistory {
  const kept = observations.filter((o) => !EXCLUDED.has(o.status)).sort((a, b) => time(b) - time(a))
  const excluded = observations.length - kept.length
  const valued = kept.filter((o) => formatValue(o) || bloodPressure(o))
  const a = valued.length ? analyze(valued, Infinity) : undefined
  const series = a?.series ?? []
  const unit = a?.unit ?? ''
  const isBp = series.length === 2
  const readings = kept.map((o): VitalReading => {
    const { value, unit: u } = readingValue(o)
    const abnormal = isAbnormal(o) || (o.component ?? []).some(isAbnormal)
    let values: number[] | undefined
    if (isBp) {
      const bp = bloodPressure(o)
      if (bp && bp.unit === unit) values = [bp.sys, bp.dia]
    } else if (series.length) {
      const n = numeric(o)
      if (n && n.unit === unit) values = [n.value]
    }
    const ranged = values && series.some((s) => s.range)
    const outside = ranged
      ? values!.flatMap((v, i) => {
          const side = outOfRange(v, series[i]!.range)
          return side ? [{ label: series[i]!.label, side }] : []
        })
      : undefined
    return { observation: o, value, unit: u, abnormal, ...(outside ? { outside } : {}) }
  })
  return { name: kept[0] ? observationTitle(kept[0]) : '', unit, series, readings, excluded }
}

/**
 * What the history chart shows, in words, for its caption: how many
 * readings over what dates, their spread, the trend, and the normal range
 * with how many readings fall outside it. Empty without a chart.
 */
export function historySummary(h: { series: readonly VitalSeries[]; unit: string }): string[] {
  const drawn = h.series.filter((s) => s.points.length)
  if (!drawn.length) return []
  const points = drawn[0]!.points
  const n = points.length
  const first = formatDate(new Date(points[0]!.at).toISOString())
  const last = formatDate(new Date(points[n - 1]!.at).toISOString())
  const u = h.unit ? ` ${h.unit}` : ''
  const out = [n === 1 ? `One reading, on ${first}.` : first === last ? `${n} readings, all on ${first}.` : `${n} readings from ${first} to ${last}.`]
  const spread = drawn.map((s, i) => {
    const values = s.points.map((p) => p.value)
    const lo = Math.min(...values)
    const hi = Math.max(...values)
    const label = i ? s.label.toLowerCase() : s.label
    return `${label ? `${label} ` : ''}${lo === hi ? lo : `${lo} to ${hi}`}`
  })
  out.push(drawn.length > 1 ? `${spread.join(', ')}${u}.` : `Values ${spread[0]}${u}.`)
  const trends = drawn.filter((s) => s.trend).map((s) => (s.label ? `${s.label.toLowerCase()} ${s.trend}` : `trend ${s.trend}`))
  if (trends.length) out.push(`${trends.join(', ').replace(/^./, (c) => c.toUpperCase())}.`)
  const range = rangeText(drawn, h.unit)
  if (range) {
    const { high, low } = outsideBySide(drawn)
    const parts = [...(high ? [`${high} above it`] : []), ...(low ? [`${low} below it`] : [])]
    out.push(`Normal range ${range}: ${parts.length ? parts.join(', ') : 'every reading within it'}.`)
  }
  return out
}

/** The code of a vital sign reading, for its history page; undefined for other categories or with no code. */
export function vitalCodeOf(o: Pick<Observation, 'category' | 'code'>): VitalCode | undefined {
  const vital = o.category?.some((c) => c.coding?.some((x) => x.code === 'vital-signs'))
  return vital ? primaryCoding(o as Observation) : undefined
}

/** Where a vital sign's history page is, or undefined when the sign has no code to look it up by. */
export function vitalHistoryPath(patientId: string, v: Pick<VitalSummary, 'code'>): { path: string; query: Record<string, string> } | undefined {
  if (!v.code) return undefined
  return {
    path: `/patients/${encodeURIComponent(patientId)}/vitals/${encodeURIComponent(v.code.code)}`,
    query: v.code.system ? { system: v.code.system } : {},
  }
}
