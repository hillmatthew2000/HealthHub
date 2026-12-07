import type { Observation, Quantity } from '@/api/types'
import { formatValue, isAbnormal, observationTitle } from './format'

// The vital signs summary on the patient record overview: the latest reading
// of each vital sign, with the readings before it for a small trend line.

/** How many vital sign readings the overview asks for. */
export const VITALS_LIMIT = 50
/** A trend line needs at least this many numeric readings. */
export const TREND_MIN_POINTS = 3
/** At most this many readings are drawn in a trend line, the newest. */
export const TREND_MAX_POINTS = 12
/** A change smaller than this share of the average reads as steady. */
const STEADY_SHARE = 0.02

export type Trend = 'rising' | 'falling' | 'steady'

export interface VitalPoint {
  /** Milliseconds since the epoch. */
  at: number
  value: number
}

export interface VitalSeries {
  /** "Systolic" or "Diastolic" for a blood pressure panel, else empty. */
  label: string
  /** Oldest first, at most TREND_MAX_POINTS. */
  points: VitalPoint[]
  /** Set when there are at least TREND_MIN_POINTS points. */
  trend?: Trend
}

export interface VitalSummary {
  key: string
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

function primaryCode(o: Observation): string {
  return o.code.coding?.find((c) => c.code)?.code ?? ''
}

function groupKey(o: Observation): string {
  const c = o.code.coding?.find((x) => x.code)
  return c ? `${c.system ?? ''}|${c.code}` : `text|${observationTitle(o).trim().toLowerCase()}`
}

function unitOf(q: Quantity | undefined): string {
  return q?.unit || q?.code || ''
}

function time(o: Observation): number {
  const t = Date.parse(o.effectiveDateTime)
  return Number.isNaN(t) ? 0 : t
}

function component(o: Observation, code: string): Quantity | undefined {
  return o.component?.find((c) => c.code.coding?.some((x) => x.code === code))?.valueQuantity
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

function series(label: string, points: VitalPoint[]): VitalSeries {
  const shown = points.slice(-TREND_MAX_POINTS)
  return { label, points: shown, trend: trendOf(shown) }
}

function summarize(key: string, readings: Observation[]): VitalSummary {
  const latest = readings[0]!
  const oldestFirst = [...readings].reverse()
  const bp = bloodPressure(latest)
  if (bp) {
    const panels = oldestFirst.flatMap((o) => {
      const r = bloodPressure(o)
      return r && r.unit === bp.unit ? [{ at: time(o), ...r }] : []
    })
    return {
      key,
      name: observationTitle(latest),
      latest,
      value: `${bp.sys}/${bp.dia}`,
      unit: bp.unit,
      abnormal: isAbnormal(latest) || (latest.component ?? []).some(isAbnormal),
      readings: readings.length,
      series: [
        series('Systolic', panels.map((p) => ({ at: p.at, value: p.sys }))),
        series('Diastolic', panels.map((p) => ({ at: p.at, value: p.dia }))),
      ],
    }
  }
  const n = numeric(latest)
  const q = latest.valueQuantity
  const value = q && typeof q.value === 'number' ? `${q.comparator ?? ''}${q.value}` : formatValue(latest)
  const points = n
    ? oldestFirst.flatMap((o) => {
        const r = numeric(o)
        return r && r.unit === n.unit ? [{ at: time(o), value: r.value }] : []
      })
    : []
  return {
    key,
    name: observationTitle(latest),
    latest,
    value,
    unit: q && typeof q.value === 'number' ? unitOf(q) : '',
    abnormal: isAbnormal(latest),
    readings: readings.length,
    series: n ? [series('', points)] : [],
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

/** The whole summary of one vital sign as a sentence, without its name. */
export function vitalSentence(v: VitalSummary, when: string): string {
  // A blood pressure of 142/84 is said "142 over 84".
  const reading = v.series.length === 2 ? v.value.replace('/', ' over ') : v.value
  const value = v.unit ? `${reading} ${spokenUnit(v.unit)}` : reading
  return `${value}, taken ${when}, ${trendText(v)}${v.abnormal ? ', abnormal' : ''}.`
}
