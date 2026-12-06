import type {
  CodeableConcept,
  HumanName,
  Observation,
  ObservationValues,
  Patient,
  Period,
  Quantity,
  ReferenceRange,
  UserInfo,
} from '@/api/types'

export function formatName(n: HumanName | undefined): string {
  if (!n) return ''
  return [...(n.prefix ?? []), ...(n.given ?? []), n.family, ...(n.suffix ?? [])].filter(Boolean).join(' ')
}

export function patientName(p: Pick<Patient, 'name'> | undefined): string {
  return formatName(p?.name?.[0]) || 'Unnamed patient'
}

export function userName(u: Pick<UserInfo, 'firstName' | 'lastName' | 'email'> | undefined): string {
  if (!u) return ''
  return `${u.firstName} ${u.lastName}`.trim() || u.email
}

export function initials(text: string): string {
  const parts = text.trim().split(/\s+/).filter(Boolean)
  const first = parts[0]?.[0] ?? ''
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : ''
  return (first + last).toUpperCase() || '?'
}

const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const dateTimeFmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const timeFmt = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' })

/** Formats a YYYY-MM-DD date without shifting it through the local time zone. */
export function formatDate(value: string | undefined): string {
  if (!value) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (m) return dateFmt.format(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? value : dateFmt.format(d)
}

export function formatDateTime(value: string | undefined): string {
  if (!value) return ''
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? value : dateTimeFmt.format(d)
}

/**
 * A date and time as two pieces, such as "Dec 2, 2026" and "3:21 PM", so a
 * table cell can show the time on a line of its own under the date. Joined
 * with ", " they read as formatDateTime does. Returns undefined for a
 * missing or unreadable value.
 */
export function dateTimeParts(value: string | undefined): { date: string; time: string } | undefined {
  if (!value) return undefined
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return undefined
  return { date: dateFmt.format(d), time: timeFmt.format(d) }
}

/** The time of day alone, such as "3:21 PM". */
export function formatTime(value: string | number | Date | undefined): string {
  if (value === undefined) return ''
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '' : timeFmt.format(d)
}

/** Age in whole years from a YYYY-MM-DD birth date. */
export function age(birthDate: string | undefined, now = new Date()): number | undefined {
  const m = birthDate && /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate)
  if (!m) return undefined
  const y = Number(m[1])
  const mo = Number(m[2]) - 1
  const d = Number(m[3])
  let years = now.getFullYear() - y
  if (now.getMonth() < mo || (now.getMonth() === mo && now.getDate() < d)) years--
  return years >= 0 ? years : undefined
}

export function conceptText(cc: CodeableConcept | undefined): string {
  if (!cc) return ''
  const c = cc.coding?.find((x) => x.display || x.code)
  return cc.text || c?.display || c?.code || ''
}

export function observationTitle(o: Observation): string {
  return conceptText(o.code) || 'Unknown'
}

function quantityUnit(q: Quantity | undefined): string {
  return q?.unit || q?.code || ''
}

/** A measured amount such as "5.4 mmol/L" or "<0.1 mg/L". */
export function formatQuantity(q: Quantity | undefined): string {
  if (!q || typeof q.value !== 'number') return ''
  const unit = quantityUnit(q)
  return `${q.comparator ?? ''}${q.value}${unit ? ` ${unit}` : ''}`
}

/**
 * A low to high range such as "3.5 to 5.0 mmol/L", "Up to 130 mm[Hg]" or "At
 * least 60 mL/min". Both ends are inclusive, as in FHIR.
 */
export function formatRange(low: Quantity | undefined, high: Quantity | undefined): string {
  const lo = formatQuantity(low)
  const hi = formatQuantity(high)
  if (lo && hi) {
    const unit = quantityUnit(low)
    return unit && unit === quantityUnit(high) && !low?.comparator ? `${low!.value} to ${hi}` : `${lo} to ${hi}`
  }
  if (hi) return `Up to ${hi}`
  if (lo) return `At least ${lo}`
  return ''
}

export function formatPeriod(p: Period | undefined): string {
  const start = formatDateTime(p?.start)
  const end = formatDateTime(p?.end)
  if (start && end) return `${start} to ${end}`
  if (start) return `From ${start}`
  if (end) return `Until ${end}`
  return ''
}

/** The value of an observation or component, whichever value[x] element it has. */
export function formatValue(v: ObservationValues): string {
  if (v.valueQuantity) return formatQuantity(v.valueQuantity)
  if (v.valueString) return v.valueString
  if (typeof v.valueBoolean === 'boolean') return v.valueBoolean ? 'Yes' : 'No'
  if (typeof v.valueInteger === 'number') return String(v.valueInteger)
  if (v.valueCodeableConcept) return conceptText(v.valueCodeableConcept)
  if (v.valueRange) return formatRange(v.valueRange.low, v.valueRange.high)
  if (v.valueRatio) {
    const { numerator, denominator } = v.valueRatio
    const n = formatQuantity(numerator)
    const d = formatQuantity(denominator)
    if (!n || !d) return n
    // A titer such as 1:64 has no units; anything else reads as a fraction.
    return quantityUnit(numerator) || quantityUnit(denominator) ? `${n} / ${d}` : `${n}:${d}`
  }
  if (v.valueDateTime) return formatDateTime(v.valueDateTime)
  if (v.valueTime) return formatDateTime(v.valueTime)
  if (v.valuePeriod) return formatPeriod(v.valuePeriod)
  return ''
}

export function observationValue(o: Observation): string {
  return formatValue(o)
}

const LOINC_SYSTOLIC = '8480-6'
const LOINC_DIASTOLIC = '8462-4'

/**
 * A one-line value for lists. A panel such as a blood pressure reading keeps
 * its values in components, so it reads "142/84 mm[Hg]" for systolic and
 * diastolic readings in the same unit, or else "3 components". Empty when
 * there is nothing to show.
 */
export function observationListValue(o: Observation): string {
  const own = formatValue(o)
  if (own) return own
  const components = o.component ?? []
  if (!components.some((c) => formatValue(c))) return ''
  const reading = (code: string) =>
    components.find((c) => c.code.coding?.some((x) => x.code === code))?.valueQuantity
  const sys = reading(LOINC_SYSTOLIC)
  const dia = reading(LOINC_DIASTOLIC)
  if (
    typeof sys?.value === 'number' &&
    typeof dia?.value === 'number' &&
    !sys.comparator &&
    !dia.comparator &&
    quantityUnit(sys) === quantityUnit(dia)
  ) {
    const unit = quantityUnit(sys)
    return `${sys.value}/${dia.value}${unit ? ` ${unit}` : ''}`
  }
  const n = components.length
  return `${n} ${n === 1 ? 'component' : 'components'}`
}

/** The main line of a reference range: its limits, or else its text. */
export function referenceRangeText(r: ReferenceRange): string {
  return formatRange(r.low, r.high) || r.text?.trim() || ''
}

// UCUM time units used for ages in reference ranges.
const AGE_UNITS: Record<string, string> = { a: 'years', mo: 'months', wk: 'weeks', d: 'days' }

function ageQuantity(q: Quantity | undefined): Quantity | undefined {
  const unit = quantityUnit(q)
  return q && AGE_UNITS[unit] ? { ...q, unit: AGE_UNITS[unit] } : q
}

/** Who or what a reference range applies to, such as "Normal range, Female, Age 18 to 65 years". */
export function referenceRangeQualifiers(r: ReferenceRange): string[] {
  const out = [conceptText(r.type), ...(r.appliesTo ?? []).map(conceptText)]
  const ageRange = formatRange(ageQuantity(r.age?.low), ageQuantity(r.age?.high))
  if (ageRange) out.push(`Age ${ageRange.charAt(0).toLowerCase()}${ageRange.slice(1)}`)
  // Text that adds to the limits is shown too; text alone is the main line.
  if (formatRange(r.low, r.high) && r.text?.trim()) out.push(r.text.trim())
  return out.filter(Boolean)
}

const abnormalCodes = new Set(['A', 'AA', 'HH', 'LL', 'H', 'L'])

/** Matches Observation.IsAbnormal in the Go models. Works for components too. */
export function isAbnormal(o: { interpretation?: CodeableConcept[] }): boolean {
  return (o.interpretation ?? []).some((i) => (i.coding ?? []).some((c) => c.code && abnormalCodes.has(c.code)))
}

export function observationPatientId(o: Pick<Observation, 'subject'>): string | undefined {
  const ref = o.subject?.reference
  return ref?.startsWith('Patient/') ? ref.slice('Patient/'.length) || undefined : undefined
}

export function categoryCodes(o: Observation): string[] {
  return (o.category ?? []).flatMap((c) => c.coding.map((x) => x.display || x.code || '').filter(Boolean))
}

export function shortId(id: string | undefined): string {
  return id ? id.slice(0, 8) : ''
}

/**
 * An IP address split after each run of colons, such as "2001:", "db8:",
 * "85a3::" and "1", for a line that may only wrap between groups. An IPv4
 * address has no colons and stays whole.
 */
export function addressParts(ip: string): string[] {
  return ip.split(/(?<=:)(?!:)/)
}

// Codes that read as acronyms, kept upper case in labels.
const ACRONYMS: Record<string, string> = { sms: 'SMS', url: 'URL' }

/**
 * A code such as "entered-in-error" as a sentence case label, "Entered in
 * error", the way the app writes every other label. Known acronyms such as
 * "sms" stay upper case.
 */
export function sentenceCase(s: string): string {
  const text = s
    .split(/[-\s]+/)
    .filter(Boolean)
    .map((w) => ACRONYMS[w.toLowerCase()] ?? w)
    .join(' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * An observation status as the app shows it. The value stays the FHIR code
 * the API sends and reads, such as "cancelled"; only the label uses
 * American spelling.
 */
export function observationStatusLabel(status: string): string {
  return status === 'cancelled' ? 'Canceled' : sentenceCase(status)
}

const relativeFmt = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
const relativeSteps: [Intl.RelativeTimeFormatUnit, number][] = [
  ['second', 60],
  ['minute', 60],
  ['hour', 24],
  ['day', 7],
  ['week', 4.35],
  ['month', 12],
  ['year', Infinity],
]

/** A short relative time such as "2 hours ago", "yesterday" or "in 3 days". */
export function formatRelative(value: string | Date | undefined, now: Date | number = Date.now()): string {
  if (!value) return ''
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return typeof value === 'string' ? value : ''
  let amount = (d.getTime() - Number(now)) / 1000
  if (Math.abs(amount) < 45) return 'just now'
  for (const [unit, size] of relativeSteps) {
    // Compare the rounded amount, so 59.6 minutes reads "1 hour ago" rather
    // than "60 minutes ago".
    if (Math.abs(Math.round(amount)) < size) return relativeFmt.format(Math.round(amount), unit)
    amount /= size
  }
  return formatDateTime(d.toISOString())
}

/** The paging figures of a list response, all describeResults needs. */
export interface ResultsPage {
  page: number
  limit: number
  total: number
  totalPages: number
}

/**
 * A short sentence for what a list now shows, for screen readers: "No
 * matching patients.", "3 patients found." or "Showing 21 to 40 of 45
 * observations, page 2 of 3.". Filtered lists say "found" and "matching".
 */
export function describeResults(p: ResultsPage, [one, many]: readonly [string, string], filtered = false): string {
  if (p.total === 0) return filtered ? `No matching ${many}.` : `No ${many}.`
  if (p.page > Math.max(p.totalPages, 1)) return `There is no page ${p.page}. ${whereResultsAre(p, [one, many], filtered)}`
  const noun = p.total === 1 ? one : many
  if (p.totalPages <= 1) return `${p.total.toLocaleString()} ${noun}${filtered ? ' found' : ''}.`
  const first = (p.page - 1) * p.limit + 1
  const last = Math.min(p.page * p.limit, p.total)
  return `Showing ${first.toLocaleString()} to ${last.toLocaleString()} of ${p.total.toLocaleString()} ${filtered ? 'matching ' : ''}${many}, page ${p.page} of ${p.totalPages}.`
}

/**
 * Whether a list page is past the end: there are records, but none on this
 * page. An old link or bookmark, or records removed since, can land here.
 */
export function isPastEnd(p: (ResultsPage & { data: readonly unknown[] }) | null | undefined): boolean {
  return !!p && p.total > 0 && p.data.length === 0
}

/** The last page that has records, for a page past the end. */
export function lastPageOf(p: ResultsPage): number {
  return Math.max(1, Math.min(p.totalPages, p.page - 1))
}

/** Where a list's records are, for a page past the end: "All 12 patients are on page 1." */
export function whereResultsAre(p: ResultsPage, [one, many]: readonly [string, string], filtered = false): string {
  const matching = filtered ? 'matching ' : ''
  const last = lastPageOf(p)
  const pages = last === 1 ? 'page 1' : `pages 1 to ${last}`
  if (p.total === 1) return `The only ${matching}${one} is on page 1.`
  return `All ${p.total.toLocaleString()} ${matching}${many} are on ${pages}.`
}
