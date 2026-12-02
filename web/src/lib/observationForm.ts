import type {
  CodeableConcept,
  Observation,
  ObservationComponent,
  ObservationInput,
  ObservationStatus,
  ObservationValues,
  Quantity,
  ReferenceRange,
} from '@/api/types'
import { OBSERVATION_STATUSES } from '@/api/types'
import { observationPatientId } from './format'
import { type Errors, isUuid, maxChars } from './validation'

export const CATEGORY_SYSTEM = 'http://terminology.hl7.org/CodeSystem/observation-category'
export const INTERPRETATION_SYSTEM = 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation'
export const UCUM_SYSTEM = 'http://unitsofmeasure.org'
export const LOINC_SYSTEM = 'http://loinc.org'

export const CATEGORIES = [
  { code: 'vital-signs', display: 'Vital Signs' },
  { code: 'laboratory', display: 'Laboratory' },
  { code: 'imaging', display: 'Imaging' },
  { code: 'social-history', display: 'Social History' },
  { code: 'survey', display: 'Survey' },
  { code: 'exam', display: 'Exam' },
  { code: 'procedure', display: 'Procedure' },
  { code: 'therapy', display: 'Therapy' },
  { code: 'activity', display: 'Activity' },
] as const

export const INTERPRETATIONS = [
  { code: 'N', display: 'Normal' },
  { code: 'A', display: 'Abnormal' },
  { code: 'AA', display: 'Critical abnormal' },
  { code: 'H', display: 'High' },
  { code: 'HH', display: 'Critical high' },
  { code: 'L', display: 'Low' },
  { code: 'LL', display: 'Critical low' },
] as const

/** The interpretation field value that keeps a stored interpretation the form does not list. */
export const KEEP_INTERPRETATION = 'keep'

export const COMPARATORS = ['<', '<=', '>=', '>', 'ad'] as const

/** The API's limits: validate:"max=10" on referenceRange and "max=50" on component. */
export const MAX_REFERENCE_RANGES = 10
export const MAX_COMPONENTS = 50

/** Every value[x] element the API accepts. An observation has at most one. */
const VALUE_KEYS = [
  'valueQuantity',
  'valueCodeableConcept',
  'valueString',
  'valueBoolean',
  'valueInteger',
  'valueRange',
  'valueRatio',
  'valueTime',
  'valueDateTime',
  'valuePeriod',
] as const

function isManagedCategory(c: { coding?: { system?: string; code?: string }[] } | undefined): boolean {
  const coding = c?.coding?.[0]
  return coding?.system === CATEGORY_SYSTEM && CATEGORIES.some((x) => x.code === coding.code)
}

export type ValueType = 'none' | 'quantity' | 'string' | 'integer' | 'boolean' | 'other'

/** The value[x] fields the form edits, shared by an observation and its components. */
export interface ValueFields {
  valueType: ValueType
  quantityValue: string
  quantityUnit: string
  quantityComparator: string
  valueString: string
  valueInteger: string
  valueBoolean: 'true' | 'false'
  /** An interpretation code, KEEP_INTERPRETATION, or empty for none. */
  interpretation: string
}

/**
 * One reference range. The form edits its limits, unit and description;
 * who it applies to (type, appliesTo, age) is kept from the stored range.
 */
export interface RangeRow {
  low: string
  high: string
  unit: string
  text: string
  /** The stored range this row came from, if any. */
  base?: ReferenceRange
  /** True when the stored limits are more than the form can edit, such as a comparator or two units. */
  locked?: boolean
}

/** One component, such as the systolic reading of a blood pressure. Its own reference ranges are kept. */
export interface ComponentRow extends ValueFields {
  codeSystem: string
  code: string
  name: string
  base?: ObservationComponent
}

export interface ObservationForm extends ValueFields {
  status: ObservationStatus | ''
  category: string
  codeSystem: string
  code: string
  codeDisplay: string
  codeText: string
  patientId: string
  /** A datetime-local value, in the browser's time zone. */
  effective: string
  note: string
  referenceRange: RangeRow[]
  component: ComponentRow[]
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Formats a timestamp for a datetime-local input in local time. */
export function toLocalInput(iso: string | undefined | Date): string {
  if (!iso) return ''
  const d = iso instanceof Date ? iso : new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function emptyValueFields(valueType: ValueType): ValueFields {
  return {
    valueType,
    quantityValue: '',
    quantityUnit: '',
    quantityComparator: '',
    valueString: '',
    valueInteger: '',
    valueBoolean: 'true',
    interpretation: '',
  }
}

export function emptyObservationForm(patientId = '', now = new Date()): ObservationForm {
  return {
    status: 'final',
    category: 'vital-signs',
    codeSystem: LOINC_SYSTEM,
    code: '',
    codeDisplay: '',
    codeText: '',
    patientId,
    effective: toLocalInput(now),
    ...emptyValueFields('quantity'),
    note: '',
    referenceRange: [],
    component: [],
  }
}

export function emptyRangeRow(unit = ''): RangeRow {
  return { low: '', high: '', unit, text: '' }
}

export function emptyComponentRow(): ComponentRow {
  return { codeSystem: LOINC_SYSTEM, code: '', name: '', ...emptyValueFields('quantity') }
}

function detectValueType(o: ObservationValues): ValueType {
  const present = VALUE_KEYS.filter((k) => o[k] !== undefined && o[k] !== null && o[k] !== '')
  if (present.length === 0) return 'none'
  if (present.length > 1) return 'other'
  switch (present[0]) {
    case 'valueQuantity':
      return 'quantity'
    case 'valueString':
      return 'string'
    case 'valueInteger':
      return 'integer'
    case 'valueBoolean':
      return 'boolean'
    default:
      return 'other'
  }
}

/** The interpretation field for stored interpretations: a listed code, or KEEP_INTERPRETATION for any other. */
function interpretationField(list: CodeableConcept[] | undefined): string {
  if (!list?.length) return ''
  const code = list[0]?.coding?.[0]?.code
  return INTERPRETATIONS.some((i) => i.code === code) ? code! : KEEP_INTERPRETATION
}

function valueFields(v: ObservationValues & { interpretation?: CodeableConcept[] }): ValueFields {
  return {
    valueType: detectValueType(v),
    quantityValue: v.valueQuantity?.value !== undefined ? String(v.valueQuantity.value) : '',
    quantityUnit: v.valueQuantity?.unit ?? '',
    quantityComparator: v.valueQuantity?.comparator ?? '',
    valueString: v.valueString ?? '',
    valueInteger: v.valueInteger !== undefined ? String(v.valueInteger) : '',
    valueBoolean: v.valueBoolean === false ? 'false' : 'true',
    interpretation: interpretationField(v.interpretation),
  }
}

function quantityUnitOf(q: Quantity | undefined): string {
  return q?.unit || q?.code || ''
}

export function rangeToRow(r: ReferenceRange): RangeRow {
  const loUnit = quantityUnitOf(r.low)
  const hiUnit = quantityUnitOf(r.high)
  return {
    low: typeof r.low?.value === 'number' ? String(r.low.value) : '',
    high: typeof r.high?.value === 'number' ? String(r.high.value) : '',
    unit: loUnit || hiUnit,
    text: r.text ?? '',
    base: r,
    locked: !!(r.low?.comparator || r.high?.comparator || (loUnit && hiUnit && loUnit !== hiUnit)) || undefined,
  }
}

export function componentToRow(c: ObservationComponent): ComponentRow {
  const coding = c.code.coding?.[0]
  return {
    codeSystem: coding?.system ?? '',
    code: coding?.code ?? '',
    // A component named only by text is edited through its text.
    name: coding?.display ?? c.code.text ?? '',
    ...valueFields(c),
    base: c,
  }
}

export function observationToForm(o: Observation): ObservationForm {
  const coding = o.code.coding?.[0]
  const firstCategory = o.category?.[0]
  return {
    status: o.status,
    category: isManagedCategory(firstCategory) ? (firstCategory?.coding[0]?.code ?? '') : '',
    codeSystem: coding?.system ?? '',
    code: coding?.code ?? '',
    codeDisplay: coding?.display ?? '',
    codeText: o.code.text ?? '',
    patientId: observationPatientId(o) ?? '',
    effective: toLocalInput(o.effectiveDateTime),
    ...valueFields(o),
    note: o.note?.[0]?.text ?? '',
    referenceRange: (o.referenceRange ?? []).map(rangeToRow),
    component: (o.component ?? []).map(componentToRow),
  }
}

/** True when a row still says what its stored element says, so the element is saved exactly as it was. */
function unchanged<T extends { base?: unknown }>(row: T, from: (b: NonNullable<T['base']>) => T): boolean {
  if (!row.base) return false
  // JSON leaves out the undefined base, so only the edited fields compare.
  const fields = (r: T) => JSON.stringify({ ...r, base: undefined })
  return fields(row) === fields(from(row.base as NonNullable<T['base']>))
}

function quantityWithUnit(unit: string, base: Quantity | undefined): Quantity {
  if (!unit) return {}
  // Keep the stored coding when the unit is the same.
  if (base && quantityUnitOf(base) === unit) {
    const { unit: u, system, code } = base
    return { ...(u ? { unit: u } : {}), ...(system ? { system } : {}), ...(code ? { code } : {}) }
  }
  return { unit, system: UCUM_SYSTEM, code: unit }
}

function rangeFromRow(row: RangeRow): ReferenceRange {
  if (row.locked || unchanged(row, rangeToRow)) return row.base!
  const out: ReferenceRange = { ...(row.base ?? {}) }
  delete out.low
  delete out.high
  delete out.text
  const unit = row.unit.trim()
  if (row.low.trim()) out.low = { value: Number(row.low), ...quantityWithUnit(unit, row.base?.low) }
  if (row.high.trim()) out.high = { value: Number(row.high), ...quantityWithUnit(unit, row.base?.high) }
  if (row.text.trim()) out.text = row.text.trim()
  return out
}

function interpretationsOut(field: string, stored: CodeableConcept[] | undefined): CodeableConcept[] | undefined {
  if (field === KEEP_INTERPRETATION) return stored?.length ? stored : undefined
  const interp = INTERPRETATIONS.find((i) => i.code === field)
  const list = [
    ...(interp ? [{ coding: [{ system: INTERPRETATION_SYSTEM, code: interp.code, display: interp.display }] }] : []),
    ...(stored?.slice(1) ?? []),
  ]
  return list.length ? list : undefined
}

/** Writes the edited value[x] onto out, unless the stored value is one the form keeps as it is. */
function applyValue(out: Record<string, unknown>, f: ValueFields): void {
  if (f.valueType === 'other') return
  for (const k of VALUE_KEYS) delete out[k]
  switch (f.valueType) {
    case 'quantity': {
      const unit = f.quantityUnit.trim()
      out.valueQuantity = {
        value: Number(f.quantityValue),
        ...(f.quantityComparator ? { comparator: f.quantityComparator } : {}),
        ...(unit ? { unit, system: UCUM_SYSTEM, code: unit } : {}),
      }
      break
    }
    case 'string':
      out.valueString = f.valueString
      break
    case 'integer':
      out.valueInteger = Number(f.valueInteger)
      break
    case 'boolean':
      out.valueBoolean = f.valueBoolean === 'true'
      break
  }
}

function componentFromRow(row: ComponentRow): ObservationComponent {
  if (unchanged(row, componentToRow)) return row.base!
  const base = row.base
  const out: Record<string, unknown> = { ...(base ?? {}) }

  const coding = { ...(base?.code.coding?.[0] ?? {}) }
  coding.system = row.codeSystem.trim() || undefined
  coding.code = row.code.trim() || undefined
  // The name is the coding's display, unless the component was named only by text.
  const byText = !!base && !base.code.coding?.[0]?.display && !!base.code.text
  if (!byText) coding.display = row.name.trim() || undefined
  for (const k of Object.keys(coding) as (keyof typeof coding)[]) if (coding[k] === undefined) delete coding[k]
  const codings = [coding, ...(base?.code.coding?.slice(1) ?? [])].filter((c) => c.code || c.display || c.system)
  const text = byText ? row.name.trim() : base?.code.text
  out.code = { ...(codings.length ? { coding: codings } : {}), ...(text ? { text } : {}) }

  applyValue(out, row)
  // A reason for a missing value only applies while there is no value.
  if (row.valueType !== 'none' && row.valueType !== 'other') delete out.dataAbsentReason
  out.interpretation = interpretationsOut(row.interpretation, base?.interpretation)

  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k]
  return out as unknown as ObservationComponent
}

/**
 * Builds the request body. PUT replaces the whole resource, so an edit starts
 * from the stored observation and changes only what the form manages; other
 * FHIR elements are kept, and so is any reference range or component row
 * that was not changed.
 */
export function formToObservationInput(f: ObservationForm, base?: Observation): ObservationInput {
  const out: Record<string, unknown> = { ...(base ?? {}) }
  for (const k of ['id', 'createdAt', 'updatedAt', 'createdBy']) delete out[k]

  out.status = f.status
  out.subject = { ...(base?.subject ?? {}), reference: `Patient/${f.patientId.trim()}` }
  out.effectiveDateTime = new Date(f.effective).toISOString()

  const coding = { ...(base?.code.coding?.[0] ?? {}) }
  coding.system = f.codeSystem.trim() || undefined
  coding.code = f.code.trim() || undefined
  coding.display = f.codeDisplay.trim() || undefined
  const codings = [coding, ...(base?.code.coding?.slice(1) ?? [])].filter((c) => c.code || c.display || c.system)
  out.code = { coding: codings.length ? codings : undefined, text: f.codeText.trim() || undefined }

  // The form manages the first category when it is a standard FHIR one;
  // any other categories are kept as they are.
  const existing = base?.category ?? []
  const kept = isManagedCategory(existing[0]) ? existing.slice(1) : existing
  const cat = CATEGORIES.find((c) => c.code === f.category)
  const categories = [
    ...(cat ? [{ coding: [{ system: CATEGORY_SYSTEM, code: cat.code, display: cat.display }] }] : []),
    ...kept,
  ]
  out.category = categories.length ? categories : undefined

  applyValue(out, f)
  out.interpretation = interpretationsOut(f.interpretation, base?.interpretation)

  const restNotes = base?.note?.slice(1) ?? []
  const notes = [...(f.note.trim() ? [{ ...(base?.note?.[0] ?? {}), text: f.note.trim() }] : []), ...restNotes]
  out.note = notes.length ? notes : undefined

  out.referenceRange = f.referenceRange.length ? f.referenceRange.map(rangeFromRow) : undefined
  out.component = f.component.length ? f.component.map(componentFromRow) : undefined

  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k]
  return out as ObservationInput
}

function validateValue(e: Errors, p: string, f: ValueFields): void {
  switch (f.valueType) {
    case 'quantity':
      if (f.quantityValue.trim() === '' || !Number.isFinite(Number(f.quantityValue))) e[`${p}valueQuantity`] = 'must be a number'
      if (f.quantityComparator && !(COMPARATORS as readonly string[]).includes(f.quantityComparator))
        e[`${p}valueQuantity`] = 'has an invalid comparator'
      break
    case 'string':
      if (!f.valueString.trim()) e[`${p}valueString`] = 'is required'
      maxChars(e, `${p}valueString`, f.valueString, 10000)
      break
    case 'integer':
      if (!/^-?\d+$/.test(f.valueInteger.trim())) e[`${p}valueInteger`] = 'must be a whole number'
      break
  }
}

// The API drops a quantity value of exactly 0 when it saves (the Go model
// marks it omitempty), so a zero limit would silently disappear.
const ZERO_LIMIT = 'cannot be 0 yet, as the API drops it. Leave it blank.'

function validateLimit(e: Errors, field: string, value: string): number | undefined {
  const s = value.trim()
  if (!s) return undefined
  const n = Number(s)
  if (!Number.isFinite(n)) e[field] = 'must be a number'
  else if (n === 0) e[field] = ZERO_LIMIT
  else return n
  return undefined
}

function validateRange(e: Errors, i: number, r: RangeRow): void {
  if (r.locked && unchanged(r, rangeToRow)) return
  const p = `referenceRange[${i}]`
  if (!r.low.trim() && !r.high.trim() && !r.text.trim()) {
    e[`${p}.low`] = 'or high limit is required, or add a description'
    return
  }
  const lo = validateLimit(e, `${p}.low`, r.low)
  const hi = validateLimit(e, `${p}.high`, r.high)
  if (lo !== undefined && hi !== undefined && lo > hi) e[`${p}.high`] = 'must not be lower than the low limit'
}

/** Validates the form against internal/models/observation.go and the handler's extra rules. */
export function validateObservationForm(f: ObservationForm): Errors {
  const e: Errors = {}
  if (!f.status) e.status = 'is required'
  else if (!(OBSERVATION_STATUSES as readonly string[]).includes(f.status)) e.status = 'is not a valid status'
  if (!f.code.trim() && !f.codeText.trim()) e.code = 'must contain a coding with a code, or text'
  maxChars(e, 'code.text', f.codeText.trim(), 1000)
  if (!f.patientId.trim()) e['subject.reference'] = 'is required'
  else if (!isUuid(f.patientId)) e['subject.reference'] = 'must be Patient/<patient id>'
  if (!f.effective) e.effectiveDateTime = 'is required'
  else if (Number.isNaN(new Date(f.effective).getTime())) e.effectiveDateTime = 'is not a valid date and time'

  validateValue(e, '', f)

  if (f.referenceRange.length > MAX_REFERENCE_RANGES) e.referenceRange = `must have at most ${MAX_REFERENCE_RANGES} items`
  f.referenceRange.forEach((r, i) => validateRange(e, i, r))

  if (f.component.length > MAX_COMPONENTS) e.component = `must have at most ${MAX_COMPONENTS} items`
  f.component.forEach((c, i) => {
    if (unchanged(c, componentToRow)) return
    const p = `component[${i}].`
    if (!c.name.trim() && !c.code.trim()) e[`${p}code`] = 'or name is required'
    validateValue(e, p, c)
  })
  return e
}
