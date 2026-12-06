import { describe, expect, it } from 'vitest'
import type { Observation, ObservationComponent, Patient } from '@/api/types'
import { normalizeBaseUrl, readRuntimeConfig } from '@/config'
import { safeRedirect, scrollFor } from '@/router'
import { can } from './permissions'
import { shiftRowKeys } from './fieldValidation'
import { emptyPatientForm, formToPatientInput, parsePatientSearch, patientToForm, validatePatientForm } from './patientForm'
import {
  KEEP_INTERPRETATION,
  emptyComponentRow,
  emptyObservationForm,
  emptyRangeRow,
  formToObservationInput,
  observationToForm,
  validateObservationForm,
} from './observationForm'
import { emailProblem, fieldError, isIsoDate, passwordProblem, sameEmail } from './validation'
import { changeEmailRequest, emptyChangeEmailForm, validateChangeEmailForm } from './emailForm'
import { describeGivenFamily, givenFamilySearch, matchesGivenNames } from './patientSearch'
import {
  addressParts,
  dateTimeParts,
  formatDateTime,
  formatRange,
  formatRelative,
  formatValue,
  isAbnormal,
  observationListValue,
  observationValue,
  patientName,
  referenceRangeQualifiers,
  referenceRangeText,
} from './format'

describe('permissions mirror internal/auth/roles.go', () => {
  it.each([
    ['admin', 'users', 'update', true],
    ['admin', 'audit-log', 'read', true],
    ['admin', 'audit-log', 'delete', false],
    ['practitioner', 'patients', 'update', true],
    ['practitioner', 'patients', 'delete', false],
    ['nurse', 'patients', 'read', true],
    ['nurse', 'observations', 'create', false],
    ['lab-tech', 'observations', 'update', true],
    ['lab-tech', 'patients', 'create', false],
    ['lab-tech', 'users', 'read', false],
  ] as const)('%s %s %s = %s', (role, resource, action, expected) => {
    expect(can([role], resource, action)).toBe(expected)
  })

  it('grants nothing to unknown or missing roles', () => {
    expect(can(['superuser'], 'patients', 'read')).toBe(false)
    expect(can(undefined, 'patients', 'read')).toBe(false)
  })

  it('combines roles', () => {
    expect(can(['nurse', 'lab-tech'], 'observations', 'create')).toBe(true)
  })
})

describe('runtime config', () => {
  it('defaults to same origin', () => {
    expect(readRuntimeConfig(undefined)).toEqual({ apiBaseUrl: '' })
    expect(readRuntimeConfig({})).toEqual({ apiBaseUrl: '' })
  })

  it('trims whitespace and trailing slashes', () => {
    expect(normalizeBaseUrl(' http://192.168.1.96:8081/ ')).toBe('http://192.168.1.96:8081')
    expect(normalizeBaseUrl(42)).toBe('')
  })
})

describe('safeRedirect', () => {
  it('allows in-app paths only', () => {
    expect(safeRedirect('/patients?page=2')).toBe('/patients?page=2')
    expect(safeRedirect('//evil.example')).toBe('/')
    expect(safeRedirect('/\\evil.example')).toBe('/')
    expect(safeRedirect('https://evil.example')).toBe('/')
    expect(safeRedirect(undefined)).toBe('/')
  })
})

describe('scrollFor', () => {
  const at = (path: string, query: Record<string, string> = {}) => ({ path, query })

  it('returns to the saved place on Back and Forward, and starts a new page or page of results at the top', () => {
    expect(scrollFor(at('/patients'), at('/'), { left: 0, top: 640 })).toEqual({ left: 0, top: 640 })
    expect(scrollFor(at('/patients'), at('/'), null)).toEqual({ top: 0 })
    expect(scrollFor(at('/patients', { page: '2' }), at('/patients'), null)).toEqual({ top: 0 })
    expect(scrollFor(at('/patients/p1', { tab: 'observations', page: '2' }), at('/patients/p1', { tab: 'observations' }), null)).toEqual({ top: 0 })
  })

  it('stays put when only a patient record tab changes', () => {
    expect(scrollFor(at('/patients/p1', { tab: 'observations' }), at('/patients/p1'), null)).toBe(false)
    expect(scrollFor(at('/patients/p1'), at('/patients/p1', { tab: 'observations', page: '2' }), null)).toBe(false)
    // Another patient's record starts at the top, whatever its tab.
    expect(scrollFor(at('/patients/p2', { tab: 'observations' }), at('/patients/p1'), null)).toEqual({ top: 0 })
  })
})

describe('validation', () => {
  it('enforces 12 to 72 characters and at most 72 bytes', () => {
    expect(passwordProblem('short')).toMatch(/at least 12/)
    expect(passwordProblem('a'.repeat(12))).toBeUndefined()
    expect(passwordProblem('a'.repeat(72))).toBeUndefined()
    expect(passwordProblem('a'.repeat(73))).toMatch(/at most 72 characters/)
    expect(passwordProblem('é'.repeat(40))).toMatch(/bytes/)
  })

  it('checks email addresses like the API', () => {
    expect(emailProblem('')).toBe('is required')
    expect(emailProblem('   ')).toBe('is required')
    expect(emailProblem('not-an-email')).toMatch(/valid email/)
    expect(emailProblem('a'.repeat(250) + '@example.org')).toMatch(/valid email/)
    expect(emailProblem(' a@example.org ')).toBeUndefined()
    expect(sameEmail(' A@Example.ORG', 'a@example.org')).toBe(true)
    expect(sameEmail('a@example.org', 'b@example.org')).toBe(false)
  })

  it('checks real calendar dates', () => {
    expect(isIsoDate('2024-02-29')).toBe(true)
    expect(isIsoDate('2023-02-29')).toBe(false)
    expect(isIsoDate('2023-2-1')).toBe(false)
  })

  it('matches errors reported on child fields', () => {
    expect(fieldError({ 'name[0].given[1]': 'is required' }, 'name[0].given')).toBe('is required')
    expect(fieldError({ 'name[0].givenX': 'x' }, 'name[0].given')).toBeUndefined()
  })
})

describe('patient search', () => {
  it('maps the search box to exact-match filters', () => {
    expect(parsePatientSearch('  ')).toEqual({})
    expect(parsePatientSearch('1980-05-17')).toEqual({ birthdate: '1980-05-17' })
    expect(parsePatientSearch('jane@example.org')).toEqual({ telecom: 'jane@example.org' })
    expect(parsePatientSearch('+1 (555) 010-2000')).toEqual({ telecom: '+1 (555) 010-2000' })
    expect(parsePatientSearch('van der Berg')).toEqual({ family: 'van der Berg' })
  })
})

const patient: Patient = {
  id: 'p1',
  active: true,
  gender: 'female',
  birthDate: '1980-05-17',
  name: [
    { use: 'official', family: 'Doe', given: ['Jane', 'Q'], prefix: ['Dr'] },
    { use: 'maiden', family: 'Smith', given: ['Jane'] },
  ],
  telecom: [{ system: 'phone', value: '555-0100', use: 'mobile' }],
  address: [{ use: 'home', line: ['1 Main St', 'Apt 2'], city: 'Springfield', period: { start: '2020-01-01T00:00:00Z' } }],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}

describe('patient form', () => {
  it('round-trips a patient without losing fields it does not edit', () => {
    const input = formToPatientInput(patientToForm(patient))
    expect(input).toEqual({
      active: true,
      gender: 'female',
      birthDate: '1980-05-17',
      name: patient.name,
      telecom: patient.telecom,
      address: patient.address,
    })
    expect(patientName(patient)).toBe('Dr Jane Q Doe')
  })

  it('reports the same field paths as the API', () => {
    const f = emptyPatientForm()
    f.telecom.push({ system: 'email', value: '', use: '', rank: '-1' })
    f.address.push({ use: 'home', type: '', lines: '', city: 'x'.repeat(101), district: '', state: '', postalCode: '', country: '', text: '' })
    const e = validatePatientForm(f)
    expect(e).toMatchObject({
      gender: 'is required',
      'name[0].family': 'is required',
      'name[0].given': 'is required',
      'telecom[0].value': 'is required',
      'telecom[0].rank': expect.any(String),
      'address[0].city': 'must have at most 100 characters',
    })
  })

  it('accepts a minimal valid patient', () => {
    const f = emptyPatientForm()
    f.gender = 'unknown'
    f.family = 'Doe'
    f.given = 'John'
    expect(validatePatientForm(f)).toEqual({})
    expect(formToPatientInput(f)).toEqual({ active: true, gender: 'unknown', name: [{ use: 'official', family: 'Doe', given: ['John'] }] })
  })

  it('rejects birth dates in the future', () => {
    const f = { ...emptyPatientForm(), gender: 'male' as const, family: 'A', given: 'B', birthDate: '2999-01-01' }
    expect(validatePatientForm(f).birthDate).toBe('cannot be in the future')
  })
})

const PID = '0b6f2b36-1f0e-4a43-9d39-3f1f5cfa1a11'
const observation: Observation = {
  id: 'o1',
  status: 'final',
  category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'laboratory', display: 'Laboratory' }] }],
  code: { coding: [{ system: 'http://loinc.org', code: '2345-7', display: 'Glucose' }, { system: 'local', code: 'GLU' }] },
  subject: { reference: `Patient/${PID}` },
  effectiveDateTime: '2026-11-20T08:30:00.000Z',
  valueQuantity: { value: 7.2, unit: 'mmol/L', system: 'http://unitsofmeasure.org', code: 'mmol/L' },
  interpretation: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation', code: 'H', display: 'High' }] }],
  referenceRange: [{ low: { value: 3.9 }, high: { value: 5.6 } }],
  createdAt: '2026-11-20T08:31:00Z',
  updatedAt: '2026-11-20T08:31:00Z',
  createdBy: 'u1',
}

describe('observation form', () => {
  it('keeps elements the editor does not manage on update', () => {
    const input = formToObservationInput(observationToForm(observation), observation)
    expect(input).not.toHaveProperty('id')
    expect(input).not.toHaveProperty('createdBy')
    expect(input.referenceRange).toEqual(observation.referenceRange)
    expect(input.code.coding).toEqual(observation.code.coding)
    expect(input.category).toEqual(observation.category)
    expect(input.valueQuantity).toEqual(observation.valueQuantity)
    expect(input.interpretation).toEqual(observation.interpretation)
    expect(input.subject).toEqual({ reference: `Patient/${PID}` })
    expect(input.effectiveDateTime).toBe('2026-11-20T08:30:00.000Z')
    expect(isAbnormal(observation)).toBe(true)
    expect(observationValue(observation)).toBe('7.2 mmol/L')
  })

  it('replaces the value when the value type changes', () => {
    const f = observationToForm(observation)
    f.valueType = 'string'
    f.valueString = 'Positive'
    const input = formToObservationInput(f, observation)
    expect(input.valueString).toBe('Positive')
    expect(input).not.toHaveProperty('valueQuantity')
  })

  it('edits reference ranges, keeping who a range applies to and its unit coding', () => {
    const female = {
      low: { value: 12, unit: 'g/dL', system: 'http://unitsofmeasure.org', code: 'g/dL' },
      high: { value: 15.5, unit: 'g/dL', system: 'http://unitsofmeasure.org', code: 'g/dL' },
      appliesTo: [{ text: 'Female' }],
      age: { low: { value: 18, unit: 'a' } },
    }
    const comparator = { low: { value: 1, comparator: '>' }, high: { value: 9, unit: 'g/dL' } }
    const stored = { ...observation, referenceRange: [female, comparator] }
    const f = observationToForm(stored)
    expect(f.referenceRange.map(({ low, high, unit, text, locked }) => ({ low, high, unit, text, locked }))).toEqual([
      { low: '12', high: '15.5', unit: 'g/dL', text: '', locked: undefined },
      { low: '1', high: '9', unit: 'g/dL', text: '', locked: true },
    ])
    f.referenceRange[0]!.high = '16'
    f.referenceRange.push({ ...emptyRangeRow('mmol/L'), low: '-2', text: 'Adult' })
    const input = formToObservationInput(f, stored)
    expect(input.referenceRange).toEqual([
      { ...female, high: { ...female.high, value: 16 } },
      comparator,
      { low: { value: -2, unit: 'mmol/L', system: 'http://unitsofmeasure.org', code: 'mmol/L' }, text: 'Adult' },
    ])

    f.referenceRange = []
    expect(formToObservationInput(f, stored)).not.toHaveProperty('referenceRange')
  })

  it('checks reference range limits, including the zero the API drops', () => {
    const f = observationToForm(observation)
    f.referenceRange = [
      emptyRangeRow(),
      { ...emptyRangeRow(), low: '0', high: '5' },
      { ...emptyRangeRow(), low: '9', high: '3' },
      { ...emptyRangeRow(), low: 'abc' },
      { ...emptyRangeRow(), text: 'Negative' },
    ]
    const e = validateObservationForm(f)
    expect(e['referenceRange[0].low']).toBe('or high limit is required, or add a description')
    expect(e['referenceRange[1].low']).toBe('cannot be 0 yet, as the API drops it. Leave it blank.')
    expect(e['referenceRange[2].high']).toBe('must not be lower than the low limit')
    expect(e['referenceRange[3].low']).toBe('must be a number')
    expect(Object.keys(e).some((k) => k.startsWith('referenceRange[4]'))).toBe(false)
    f.referenceRange = Array.from({ length: 11 }, () => ({ ...emptyRangeRow(), text: 'x' }))
    expect(validateObservationForm(f).referenceRange).toBe('must have at most 10 items')
  })

  it('edits components and keeps what each one does not show', () => {
    const systolic: ObservationComponent = {
      code: { coding: [{ system: 'http://loinc.org', code: '8480-6', display: 'Systolic' }] },
      valueQuantity: { value: 148, unit: 'mm[Hg]', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' },
      interpretation: [{ coding: [{ code: 'POS' }], text: 'Positive' }],
      referenceRange: [{ high: { value: 130, unit: 'mm[Hg]' } }],
    }
    const diastolic: ObservationComponent = {
      code: { text: 'Diastolic' },
      dataAbsentReason: { text: 'Not measured' },
    }
    const stored = { ...observation, component: [systolic, diastolic] }
    const f = observationToForm(stored)
    // An interpretation the form does not list is kept rather than lost.
    expect(f.component[0]).toMatchObject({ name: 'Systolic', code: '8480-6', quantityValue: '148', interpretation: KEEP_INTERPRETATION })
    expect(f.component[1]).toMatchObject({ name: 'Diastolic', valueType: 'none' })
    expect(formToObservationInput(f, stored).component).toEqual([systolic, diastolic])

    f.component[0]!.quantityValue = '150'
    f.component[1]!.name = 'Diastolic blood pressure'
    f.component[1]!.valueType = 'quantity'
    f.component[1]!.quantityValue = '91'
    f.component[1]!.quantityUnit = 'mm[Hg]'
    f.component[1]!.interpretation = 'H'
    f.component.push({ ...emptyComponentRow(), name: 'Position', valueType: 'string', valueString: 'Sitting' })
    const [s, d, p] = formToObservationInput(f, stored).component!
    expect(s).toEqual({ ...systolic, valueQuantity: { value: 150, unit: 'mm[Hg]', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' } })
    expect(d).toEqual({
      code: { text: 'Diastolic blood pressure' },
      valueQuantity: { value: 91, unit: 'mm[Hg]', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' },
      interpretation: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation', code: 'H', display: 'High' }] }],
    })
    expect(p).toEqual({ code: { coding: [{ system: 'http://loinc.org', display: 'Position' }] }, valueString: 'Sitting' })
  })

  it('checks each changed component', () => {
    const f = observationToForm(observation)
    f.component = [emptyComponentRow(), { ...emptyComponentRow(), name: 'Pulse', valueType: 'integer', valueInteger: '7.5' }]
    const e = validateObservationForm(f)
    expect(e['component[0].code']).toBe('or name is required')
    expect(e['component[0].valueQuantity']).toBe('must be a number')
    expect(e['component[1].valueInteger']).toBe('must be a whole number')
  })

  it('keeps an observation interpretation the form does not list', () => {
    const stored = { ...observation, interpretation: [{ coding: [{ code: 'POS', display: 'Positive' }] }] }
    const f = observationToForm(stored)
    expect(f.interpretation).toBe(KEEP_INTERPRETATION)
    expect(formToObservationInput(f, stored).interpretation).toEqual(stored.interpretation)
    f.interpretation = ''
    expect(formToObservationInput(f, stored)).not.toHaveProperty('interpretation')
  })

  it('applies the handler rules for code and subject', () => {
    const f = emptyObservationForm()
    f.patientId = 'not-a-uuid'
    expect(validateObservationForm(f)).toMatchObject({
      code: 'must contain a coding with a code, or text',
      'subject.reference': 'must be Patient/<patient id>',
      valueQuantity: 'must be a number',
    })
    f.patientId = PID
    f.codeText = 'Heart rate'
    f.quantityValue = '72'
    expect(validateObservationForm(f)).toEqual({})
    const input = formToObservationInput(f)
    expect(input).toMatchObject({ status: 'final', subject: { reference: `Patient/${PID}` }, code: { text: 'Heart rate' }, valueQuantity: { value: 72 } })
  })
})

describe('change email form', () => {
  const current = 'nora@example.org'
  const filled = { currentPassword: 'correct horse battery', newEmail: 'Nora.New@Example.org', confirmEmail: 'nora.new@example.org' }

  it('starts empty and requires every field', () => {
    expect(validateChangeEmailForm(emptyChangeEmailForm(), current)).toEqual({
      currentPassword: 'is required',
      newEmail: 'is required',
    })
  })

  it('accepts a valid change, comparing the confirmation case-insensitively', () => {
    expect(validateChangeEmailForm(filled, current)).toEqual({})
  })

  it('rejects an invalid address', () => {
    expect(validateChangeEmailForm({ ...filled, newEmail: 'nora', confirmEmail: 'nora' }, current)).toEqual({
      newEmail: 'must be a valid email address',
    })
  })

  it('rejects the current address in any case', () => {
    expect(validateChangeEmailForm({ ...filled, newEmail: ' NORA@example.org', confirmEmail: 'nora@example.org' }, current)).toEqual({
      newEmail: 'must differ from the current email address',
    })
  })

  it('rejects a confirmation that does not match', () => {
    expect(validateChangeEmailForm({ ...filled, confirmEmail: 'other@example.org' }, current)).toEqual({
      confirmEmail: 'does not match the new email address',
    })
  })

  it('builds the request with the API field names and a trimmed address', () => {
    expect(changeEmailRequest({ ...filled, newEmail: ' Nora.New@Example.org ' })).toEqual({
      currentPassword: 'correct horse battery',
      newEmail: 'Nora.New@Example.org',
    })
  })
})

describe('addressParts', () => {
  it('splits an address after each run of colons', () => {
    expect(addressParts('2001:db8:85a3::8a2e:370:7334')).toEqual(['2001:', 'db8:', '85a3::', '8a2e:', '370:', '7334'])
    expect(addressParts('::1')).toEqual(['::', '1'])
    expect(addressParts('::ffff:192.0.2.1')).toEqual(['::', 'ffff:', '192.0.2.1'])
    expect(addressParts('192.0.2.10')).toEqual(['192.0.2.10'])
  })
})

describe('dateTimeParts', () => {
  it('splits a date and time so a cell can show the time under the date', () => {
    const value = '2026-11-30T10:00:00Z'
    const parts = dateTimeParts(value)!
    // The date stands alone on its line, so it carries no trailing comma...
    expect(parts.date.endsWith(',')).toBe(false)
    // ...and the two joined with a comma read as the full date and time.
    expect(`${parts.date}, ${parts.time}`).toBe(formatDateTime(value))
  })

  it('returns nothing for missing and unreadable values', () => {
    expect(dateTimeParts(undefined)).toBeUndefined()
    expect(dateTimeParts('not a date')).toBeUndefined()
  })
})

describe('formatRelative', () => {
  const now = new Date('2026-12-01T12:00:00Z')

  it.each([
    ['2026-12-01T11:59:30Z', 'just now'],
    ['2026-12-01T11:55:00Z', '5 minutes ago'],
    ['2026-12-01T10:00:00Z', '2 hours ago'],
    ['2026-11-30T12:00:00Z', 'yesterday'],
    ['2026-11-24T12:00:00Z', 'last week'],
    ['2026-09-01T12:00:00Z', '3 months ago'],
    ['2024-12-01T12:00:00Z', '2 years ago'],
    ['2026-12-01T15:00:00Z', 'in 3 hours'],
    // Amounts that round up to the next unit read in that unit.
    ['2026-12-01T11:00:25Z', '1 hour ago'],
    ['2026-12-01T12:59:40Z', 'in 1 hour'],
    ['2026-11-30T12:20:00Z', 'yesterday'],
  ])('%s is %s', (value, expected) => {
    expect(formatRelative(value, now)).toBe(expected)
  })

  it('handles missing and invalid values', () => {
    expect(formatRelative(undefined, now)).toBe('')
    expect(formatRelative('not a date', now)).toBe('not a date')
  })
})

describe('observation values and reference ranges', () => {
  it('formats every value type the API stores', () => {
    expect(formatValue({ valueQuantity: { value: 5.4, unit: 'mmol/L' } })).toBe('5.4 mmol/L')
    expect(formatValue({ valueQuantity: { value: 0.1, comparator: '<', code: 'mg/L' } })).toBe('<0.1 mg/L')
    expect(formatValue({ valueRange: { low: { value: 2, unit: 'h' }, high: { value: 4, unit: 'h' } } })).toBe('2 to 4 h')
    expect(formatValue({ valueRatio: { numerator: { value: 1 }, denominator: { value: 64 } } })).toBe('1:64')
    expect(formatValue({ valueRatio: { numerator: { value: 2, unit: 'mg' }, denominator: { value: 1, unit: 'mL' } } })).toBe('2 mg / 1 mL')
    expect(formatValue({ valueBoolean: false })).toBe('No')
    expect(formatValue({ valuePeriod: {} })).toBe('')
    expect(formatValue({})).toBe('')
  })

  it('describes open and closed ranges', () => {
    expect(formatRange({ value: 3.5, unit: 'mmol/L' }, { value: 5, unit: 'mmol/L' })).toBe('3.5 to 5 mmol/L')
    expect(formatRange({ value: 1, unit: 'g' }, { value: 2, unit: 'kg' })).toBe('1 g to 2 kg')
    expect(formatRange(undefined, { value: 130, unit: 'mm[Hg]' })).toBe('Up to 130 mm[Hg]')
    expect(formatRange({ value: 60, unit: 'mL/min' }, undefined)).toBe('At least 60 mL/min')
    expect(formatRange(undefined, undefined)).toBe('')
  })

  it('reads a reference range and who it applies to', () => {
    const range = {
      low: { value: 12, unit: 'g/dL' },
      high: { value: 15.5, unit: 'g/dL' },
      type: { text: 'Normal range' },
      appliesTo: [{ coding: [{ code: 'female', display: 'Female' }] }],
      age: { low: { value: 18, unit: 'a' }, high: { value: 65, unit: 'a' } },
      text: 'Adult reference',
    }
    expect(referenceRangeText(range)).toBe('12 to 15.5 g/dL')
    expect(referenceRangeQualifiers(range)).toEqual(['Normal range', 'Female', 'Age 18 to 65 years', 'Adult reference'])
    expect(referenceRangeText({ text: 'Negative' })).toBe('Negative')
    expect(referenceRangeQualifiers({ text: 'Negative' })).toEqual([])
  })
})

describe('observationListValue', () => {
  const comp = (code: string, value: number, unit = 'mm[Hg]'): ObservationComponent => ({
    code: { coding: [{ system: 'http://loinc.org', code }] },
    valueQuantity: { value, unit },
  })
  const panel = (component: ObservationComponent[]): Observation => ({ ...observation, valueQuantity: undefined, component })

  it('uses the observation value when it has one', () => {
    expect(observationListValue(observation)).toBe('7.2 mmol/L')
  })

  it('reads a blood pressure panel as systolic over diastolic', () => {
    expect(observationListValue(panel([comp('8480-6', 142), comp('8462-4', 84), comp('8867-4', 76, '/min')]))).toBe('142/84 mm[Hg]')
  })

  it('counts the components of any other panel', () => {
    expect(observationListValue(panel([comp('8480-6', 142), comp('8867-4', 76, '/min')]))).toBe('2 components')
    expect(observationListValue(panel([comp('8480-6', 142, 'mm[Hg]'), comp('8462-4', 11, 'kPa')]))).toBe('2 components')
    expect(observationListValue(panel([comp('8867-4', 76, '/min')]))).toBe('1 component')
  })

  it('is empty when nothing has a value', () => {
    expect(observationListValue(panel([]))).toBe('')
    expect(observationListValue(panel([{ code: { text: 'Pending' }, dataAbsentReason: { text: 'Not performed' } }]))).toBe('')
  })
})

describe('given and family name search', () => {
  it('reads several words as given names then a family name', () => {
    expect(givenFamilySearch('  Anna   Maria Berg ')).toEqual({ family: 'Berg', given: ['Anna', 'Maria'] })
    expect(givenFamilySearch('Anna van der Berg')).toEqual({ family: 'Berg', given: ['Anna', 'van', 'der'] })
  })

  it('does not apply to one word, contacts, dates or a trailing initial', () => {
    for (const q of ['', 'Berg', 'Anna 1984', 'anna@example.com x', 'Anna B']) expect(givenFamilySearch(q)).toBeNull()
  })

  it('matches given names by prefix, in any order, not case sensitive', () => {
    const p = { name: [{ given: ['Anna', 'Maria'], family: 'Berg' }, { given: ['Annie'], family: 'Berg', use: 'nickname' as const }] }
    expect(matchesGivenNames(p, ['anna'])).toBe(true)
    expect(matchesGivenNames(p, ['MAR', 'ann'])).toBe(true)
    expect(matchesGivenNames(p, ['annie'])).toBe(true)
    // Both words must match the same name entry.
    expect(matchesGivenNames(p, ['annie', 'maria'])).toBe(false)
    expect(matchesGivenNames(p, ['erik'])).toBe(false)
    expect(matchesGivenNames({ name: [{ given: ['Mary Ann'], family: 'Lee' }] }, ['ann'])).toBe(true)
    expect(matchesGivenNames({ name: [] }, ['ann'])).toBe(false)
    expect(matchesGivenNames({ name: [] }, [])).toBe(true)
  })

  it('describes the search', () => {
    expect(describeGivenFamily({ family: 'Berg', given: ['Anna'] })).toBe('the family name "Berg" and a given name starting "Anna"')
    expect(describeGivenFamily({ family: 'Berg', given: ['Anna', 'M'] })).toBe('the family name "Berg" and given names starting "Anna M"')
  })
})

describe('shiftRowKeys', () => {
  it('drops the removed row and moves the later rows up, leaving other keys alone', () => {
    const errors = {
      code: 'is required',
      referenceRange: 'must have at most 10 items',
      'referenceRange[0].low': 'a',
      'referenceRange[1].low': 'b',
      'referenceRange[2].high': 'c',
      'component[1].code': 'd',
    }
    expect(shiftRowKeys(errors, 'referenceRange', 1)).toEqual({
      code: 'is required',
      referenceRange: 'must have at most 10 items',
      'referenceRange[0].low': 'a',
      'referenceRange[1].high': 'c',
      'component[1].code': 'd',
    })
    expect(shiftRowKeys({ 'telecom[0].value': 'x', 'telecomX[1]': 'y' }, 'telecom', 0)).toEqual({ 'telecomX[1]': 'y' })
  })
})
