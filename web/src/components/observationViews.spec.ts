import { afterEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { api } from '@/api'
import type { Observation, Patient } from '@/api/types'
import { formatDateTime } from '@/lib/format'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import ObservationSummary from './ObservationSummary.vue'
import DateTimeStack from './DateTimeStack.vue'
import ObservationTable from './ObservationTable.vue'
import PatientPicker from './PatientPicker.vue'
import RecordId from './RecordId.vue'
import RelativeTime from './RelativeTime.vue'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  vi.useRealTimers()
})

function patient(id: string, given: string, family: string, birthDate?: string, active = true): Patient {
  return { id, active, name: [{ given: [given], family }], gender: 'unknown', birthDate, createdAt: '', updatedAt: '' }
}

const ID1 = '11111111-1111-4111-8111-111111111111'
const ID2 = '22222222-2222-4222-8222-222222222222'
const ID3 = '33333333-3333-4333-8333-333333333333'
const patients = [patient(ID1, 'Jane', 'Doe', '1984-03-12'), patient(ID2, 'John', 'Smith', '1971-11-02')]

function key(el: HTMLElement, k: string): void {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
}

async function type(input: HTMLInputElement, text: string): Promise<void> {
  input.value = text
  input.dispatchEvent(new Event('input'))
  await flush()
}

describe('PatientPicker', () => {
  async function setup(modelValue = '') {
    const props = reactive({
      modelValue,
      patients,
      'onUpdate:modelValue': vi.fn((id: string) => (props.modelValue = id)),
    })
    mounted = await mount(PatientPicker, props)
    const input = mounted.el.querySelector<HTMLInputElement>('input[role="combobox"]')!
    const listbox = mounted.el.querySelector<HTMLElement>('[role="listbox"]')!
    const options = () => [...listbox.querySelectorAll<HTMLElement>('[role="option"]')]
    return { props, input, listbox, options }
  }

  it('is a labelled-by-id combobox wired to its listbox', async () => {
    const { input, listbox } = await setup()
    expect(input.getAttribute('aria-controls')).toBe(listbox.id)
    expect(input.getAttribute('aria-expanded')).toBe('false')
    expect(input.getAttribute('aria-autocomplete')).toBe('list')
  })

  it('filters by name and birth date as you type and picks with the keyboard', async () => {
    const { props, input, options } = await setup()
    await type(input, 'smi')
    expect(input.getAttribute('aria-expanded')).toBe('true')
    expect(options().map((o) => o.textContent)).toEqual([
      expect.stringContaining('John Smith'),
      expect.stringContaining('Search all patients with the family name "smi"'),
    ])

    await type(input, '1984')
    expect(options().map((o) => o.textContent)).toEqual([expect.stringContaining('Jane Doe')])
    expect(input.getAttribute('aria-activedescendant')).toBe(options()[0]!.id)

    key(input, 'Enter')
    await flush()
    expect(props['onUpdate:modelValue']).toHaveBeenCalledWith(ID1)
    expect(input.value).toBe('Jane Doe')
    expect(input.getAttribute('aria-expanded')).toBe('false')
  })

  it('shows the current choice and marks it selected', async () => {
    const { input, options } = await setup(ID2)
    expect(input.value).toBe('John Smith')
    key(input, 'ArrowDown')
    await flush()
    const selected = options().filter((o) => o.getAttribute('aria-selected') === 'true')
    expect(selected.map((o) => o.textContent)).toEqual([expect.stringContaining('John Smith')])
  })

  it('wraps a long name in its option rather than cutting it off, and keeps keyboard picking', async () => {
    const LONG = '44444444-4444-4444-8444-444444444444'
    const props = reactive({
      modelValue: '',
      patients: [...patients, patient(LONG, 'Maximiliana Alexandra', 'Featherstonehaugh-Placeholder', '1987-04-19')],
      'onUpdate:modelValue': vi.fn((id: string) => (props.modelValue = id)),
    })
    mounted = await mount(PatientPicker, props)
    const input = mounted.el.querySelector<HTMLInputElement>('input[role="combobox"]')!
    await type(input, 'maxi')
    const option = mounted.el.querySelector<HTMLElement>('[role="option"]')!
    const [name, detail] = [...option.querySelectorAll<HTMLElement>('span.block')]
    expect(name!.textContent).toBe('Maximiliana Alexandra Featherstonehaugh-Placeholder')
    for (const line of [name!, detail!]) {
      expect(line.className).toContain('break-words')
      expect(line.className).not.toContain('truncate')
    }
    // The highlighted option keeps its fill, and its outline in forced colors.
    expect(input.getAttribute('aria-activedescendant')).toBe(option.id)
    expect(option.className).toContain('bg-brand-50')
    expect(option.className).toContain('forced-colors:outline-2')
    key(input, 'Enter')
    await flush()
    expect(props['onUpdate:modelValue']).toHaveBeenCalledWith(LONG)
  })

  it('puts the choice back on Escape after an abandoned edit', async () => {
    const { input } = await setup(ID2)
    await type(input, 'zzz')
    key(input, 'Escape')
    await flush()
    expect(input.getAttribute('aria-expanded')).toBe('false')
    key(input, 'Escape')
    await flush()
    expect(input.value).toBe('John Smith')
  })

  it('searches every patient by exact family name only when asked', async () => {
    const list = vi.spyOn(api.patients, 'list').mockResolvedValue({
      data: [patient(ID3, 'Alex', 'Example', undefined, false)],
      page: 1,
      limit: 50,
      total: 1,
      totalPages: 1,
    })
    const { props, input, options } = await setup()
    await type(input, 'Example')
    expect(list).not.toHaveBeenCalled()
    const lookup = options()[options().length - 1]!
    expect(lookup.textContent).toContain('Search all patients with the family name "Example"')

    key(input, 'Enter')
    await flush()
    expect(list).toHaveBeenCalledWith({ family: 'Example', limit: 50 })
    expect(options().map((o) => o.textContent)).toEqual([expect.stringContaining('Alex Example')])
    expect(options()[0]!.textContent).toContain('Inactive')

    key(input, 'Enter')
    await flush()
    expect(props['onUpdate:modelValue']).toHaveBeenCalledWith(ID3)
  })

  it('searches every patient by a family name of several words', async () => {
    const found = patient(ID3, 'Anna', 'van der Berg')
    const list = vi.spyOn(api.patients, 'list').mockResolvedValue({ data: [found], page: 1, limit: 50, total: 1, totalPages: 1 })
    const { props, input, options } = await setup()
    await type(input, '  van  der Berg ')
    expect(list).not.toHaveBeenCalled()
    expect(options().map((o) => o.textContent)).toEqual([
      expect.stringContaining('Search all patients with the family name "van der Berg"'),
      expect.stringContaining('Search all patients with the family name "Berg"'),
    ])
    expect(options()[0]!.textContent).toContain('The whole text as one family name.')
    expect(options()[1]!.textContent).toContain('The last word as the family name')

    key(input, 'Enter')
    await flush()
    // Only the existing family filter, with the spaces tidied.
    expect(list).toHaveBeenCalledWith({ family: 'van der Berg', limit: 50 })
    // The result comes first; the last-word search stays on offer after it.
    expect(options().map((o) => o.textContent)).toEqual([
      expect.stringContaining('Anna van der Berg'),
      expect.stringContaining('Search all patients with the family name "Berg"'),
    ])
    expect(input.getAttribute('aria-activedescendant')).toBe(options()[0]!.id)

    key(input, 'Enter')
    await flush()
    expect(props['onUpdate:modelValue']).toHaveBeenCalledWith(ID3)
    expect(mounted!.el.textContent).toContain('Includes results for the family name "van der Berg".')
  })

  it('offers the last word as the family name for a given and a family name', async () => {
    const found = patient(ID3, 'Ola', 'Nordmann')
    const list = vi
      .spyOn(api.patients, 'list')
      .mockResolvedValueOnce({ data: [], page: 1, limit: 50, total: 0, totalPages: 0 })
      .mockResolvedValueOnce({ data: [found], page: 1, limit: 50, total: 1, totalPages: 1 })
    const { input, options, listbox } = await setup()
    await type(input, 'Ola Nordmann')
    key(input, 'Enter')
    await flush()
    expect(list).toHaveBeenLastCalledWith({ family: 'Ola Nordmann', limit: 50 })
    // Nothing for the whole text, so the remaining search is highlighted.
    expect(options().map((o) => o.textContent)).toEqual([expect.stringContaining('the family name "Nordmann"')])
    expect(input.getAttribute('aria-activedescendant')).toBe(options()[0]!.id)

    key(input, 'Enter')
    await flush()
    expect(list).toHaveBeenLastCalledWith({ family: 'Nordmann', limit: 50 })
    expect(options().map((o) => o.textContent)).toEqual([expect.stringContaining('Ola Nordmann')])

    list.mockResolvedValue({ data: [], page: 1, limit: 50, total: 0, totalPages: 0 })
    await type(input, 'Zed Nobody')
    key(input, 'Enter')
    await flush()
    key(input, 'Enter')
    await flush()
    expect(options()).toHaveLength(0)
    expect(listbox.textContent).toContain(
      'No patients with the family name "Zed Nobody" or the family name "Nobody" and a given name starting "Zed".',
    )
  })

  it('narrows the last word search to the given name typed before it', async () => {
    const anna = { ...patient(ID3, 'Anna', 'Berg'), name: [{ given: ['Anna', 'Maria'], family: 'Berg' }] }
    const erik = patient('44444444-4444-4444-8444-444444444444', 'Erik', 'Berg')
    const list = vi.spyOn(api.patients, 'list').mockResolvedValue({ data: [erik, anna], page: 1, limit: 50, total: 2, totalPages: 1 })
    const { input, options, listbox } = await setup()
    await type(input, 'anna  berg')
    const offer = options().find((o) => o.textContent?.includes('and a given name starting "anna"'))!
    expect(offer.textContent).toContain('Search all patients with the family name "berg" and a given name starting "anna"')
    offer.click()
    await flush()
    expect(list).toHaveBeenLastCalledWith({ family: 'berg', limit: 50 })
    const names = options().filter((o) => !o.textContent?.includes('Search all patients'))
    expect(names.map((o) => o.textContent)).toEqual([expect.stringContaining('Anna Maria Berg')])

    // A middle name and a prefix count too.
    await type(input, 'mar berg')
    options().find((o) => o.textContent?.includes('given name starting "mar"'))!.click()
    await flush()
    expect(options().filter((o) => !o.textContent?.includes('Search all patients')).map((o) => o.textContent)).toEqual([
      expect.stringContaining('Anna Maria Berg'),
    ])

    // A given name nobody has shows the whole family rather than nothing.
    await type(input, 'Ana Berg')
    options().find((o) => o.textContent?.includes('given name starting "Ana"'))!.click()
    await flush()
    expect(listbox.textContent).toContain('No given name starts with "Ana". Showing everyone with the family name "Berg".')
    const shown = options().filter((o) => !o.textContent?.includes('Search all patients'))
    expect(shown.map((o) => o.textContent)).toEqual([expect.stringContaining('Erik Berg'), expect.stringContaining('Anna Maria Berg')])
  })

  it('searches every patient by exact phone number, ignoring its formatting', async () => {
    const found = { ...patient(ID3, 'Alex', 'Example'), telecom: [{ system: 'phone', value: '555-0142' }] }
    const list = vi.spyOn(api.patients, 'list').mockResolvedValue({ data: [found], page: 1, limit: 50, total: 1, totalPages: 1 })
    const { props, input, options } = await setup()
    await type(input, '(555) 01 42')
    expect(list).not.toHaveBeenCalled()
    expect(options().map((o) => o.textContent)).toEqual([expect.stringContaining('Search all patients with the phone number "(555) 01 42"')])
    expect(options()[0]!.textContent).toContain('Spaces, dashes and brackets are ignored.')

    key(input, 'Enter')
    await flush()
    expect(list).toHaveBeenCalledWith({ telecom: '(555) 01 42', limit: 50 })
    // Listed even though the typed text is formatted differently, with the matching number shown.
    expect(options().map((o) => o.textContent)).toEqual([expect.stringContaining('Alex Example')])
    expect(options()[0]!.textContent).toContain('555-0142')

    key(input, 'Enter')
    await flush()
    expect(props['onUpdate:modelValue']).toHaveBeenCalledWith(ID3)
    expect(mounted!.el.textContent).toContain('Includes results for the phone number "(555) 01 42".')
  })

  it('searches by exact birth date and email, and says when nobody matches', async () => {
    const list = vi.spyOn(api.patients, 'list').mockResolvedValue({ data: [], page: 1, limit: 50, total: 0, totalPages: 0 })
    const { input, options, listbox } = await setup()
    await type(input, '1990-07-04')
    expect(options()[options().length - 1]!.textContent).toContain('Search all patients with the birth date')
    key(input, 'Enter')
    await flush()
    expect(list).toHaveBeenLastCalledWith({ birthdate: '1990-07-04', limit: 50 })
    expect(options()).toHaveLength(0)
    expect(listbox.textContent).toContain('No patients with the birth date')

    await type(input, 'Alex@Example.com')
    expect(options()[options().length - 1]!.textContent).toContain('Search all patients with the email address "Alex@Example.com"')
    key(input, 'Enter')
    await flush()
    expect(list).toHaveBeenLastCalledWith({ telecom: 'Alex@Example.com', limit: 50 })
  })

  it('does not offer an exact search the API would reject or that is too vague', async () => {
    const { input, options } = await setup()
    for (const q of ['1990-02-30', '1984', 'Jane 1984', 'not-an-email@']) {
      await type(input, q)
      expect(options().some((o) => o.textContent?.includes('Search all patients'))).toBe(false)
    }
  })

  it('clears the choice', async () => {
    const { props, input } = await setup(ID1)
    mounted!.el.querySelector<HTMLButtonElement>('[aria-label="Clear patient"]')!.click()
    await flush()
    expect(props['onUpdate:modelValue']).toHaveBeenCalledWith('')
    expect(input.value).toBe('')
  })
})

const observation: Observation = {
  id: '44444444-4444-4444-8444-444444444444',
  status: 'final',
  category: [{ coding: [{ code: 'vital-signs', display: 'Vital Signs' }] }],
  code: { coding: [{ system: 'http://loinc.org', code: '8480-6', display: 'Systolic blood pressure' }] },
  subject: { reference: `Patient/${ID1}` },
  effectiveDateTime: '2026-11-30T10:00:00Z',
  valueQuantity: { value: 148, unit: 'mm[Hg]' },
  interpretation: [{ coding: [{ code: 'H', display: 'High' }] }],
  note: [{ text: 'Taken after exercise.' }],
  referenceRange: [{ high: { value: 130, unit: 'mm[Hg]' }, type: { text: 'Normal range' } }],
  performer: [{ reference: 'Practitioner/1' }],
  createdAt: '2026-11-30T10:05:00Z',
  updatedAt: '2026-11-30T10:05:00Z',
}

describe('ObservationSummary', () => {
  it('shows the result, coding, notes and patient without any form controls', async () => {
    mounted = await mount(ObservationSummary, { observation, patientName: 'Jane Doe', canOpenPatient: true })
    const text = mounted.el.textContent!.replace(/\s+/g, ' ')
    expect(text).toContain('148 mm[Hg]')
    expect(text).toContain('Abnormal')
    expect(text).toContain('High')
    expect(text).toContain('Vital Signs')
    expect(text).toContain('8480-6')
    expect(text).toContain('Taken after exercise.')
    expect(text).toContain('Up to 130 mm[Hg]')
    expect(text).toContain('Normal range')
    expect(text).toMatch(/Also recorded ?Performer/)
    expect(text).not.toContain('Reference Range')
    expect(mounted.el.querySelector('input, select, textarea, fieldset')).toBeNull()
    expect(byText(mounted.el, 'a', 'Jane Doe')?.getAttribute('href')).toBe(`/patients/${ID1}`)
  })

  it('gives the patient and observation IDs as chips that stay on one line', async () => {
    mounted = await mount(ObservationSummary, { observation, patientName: 'Jane Doe', canOpenPatient: true })
    const ids = [...mounted.el.querySelectorAll('[data-record-id]')]
    expect(ids.map((i) => i.querySelector('span')!.textContent)).toEqual([ID1, observation.id])
    expect(ids.map((i) => i.querySelector('button')!.getAttribute('aria-label'))).toEqual(['Copy patient ID', 'Copy observation ID'])
  })

  it('shows when the record was made as it shows the last update: how long ago, then the date and time', async () => {
    mounted = await mount(ObservationSummary, { observation, patientName: 'Jane Doe', canOpenPatient: true })
    const card = mounted.el.querySelector('#obs-record-title')!.closest('section')!
    const value = (term: string) => [...card.querySelectorAll('dt')].find((d) => d.textContent!.trim() === term)!.nextElementSibling!
    for (const term of ['Recorded', 'Last updated']) {
      const time = value(term).querySelector('time')!
      expect(time.getAttribute('datetime'), term).toBe(observation.createdAt)
      expect(time.lastElementChild!.className, term).toContain('text-muted block text-xs')
    }
  })

  it('does not link to the patient for viewers who cannot open it', async () => {
    mounted = await mount(ObservationSummary, { observation, canOpenPatient: false })
    expect(mounted.el.querySelector(`a[href="/patients/${ID1}"]`)).toBeNull()
    expect(mounted.el.textContent).toContain('Patient 11111111')
  })

  it('shows the components of a multi-part observation, each with its own range', async () => {
    const panel: Observation = {
      ...observation,
      valueQuantity: undefined,
      referenceRange: undefined,
      interpretation: undefined,
      performer: undefined,
      component: [
        {
          code: { coding: [{ code: '8480-6', display: 'Systolic blood pressure' }] },
          valueQuantity: { value: 148, unit: 'mm[Hg]' },
          interpretation: [{ coding: [{ code: 'H', display: 'High' }] }],
          referenceRange: [{ high: { value: 130, unit: 'mm[Hg]' } }],
        },
        {
          code: { text: 'Diastolic blood pressure' },
          dataAbsentReason: { text: 'Not performed' },
        },
      ],
    }
    mounted = await mount(ObservationSummary, { observation: panel })
    const table = byText(mounted.el, 'section', 'Components')!.querySelector('table')!
    expect(table.getAttribute('role')).toBe('table')
    const rows = [...table.querySelectorAll('tbody tr')].map((r) => r.textContent!.replace(/\s+/g, ' ').trim())
    expect(rows[0]).toContain('Systolic blood pressure')
    expect(rows[0]).toContain('148 mm[Hg]')
    expect(rows[0]).toContain('Abnormal')
    expect(rows[0]).toContain('Up to 130 mm[Hg]')
    expect(rows[1]).toContain('No value: Not performed')
    // The result points to the components rather than saying nothing was recorded.
    expect(mounted.el.textContent).toContain('Recorded in 2 components, listed below')
    expect(mounted.el.textContent).not.toContain('No value recorded')
    expect(mounted.el.textContent).not.toContain('None recorded')
    expect(mounted.el.textContent).not.toContain('Also recorded')
  })
})

describe('ObservationTable', () => {
  it('keeps table roles so stacked rows still read as a table', async () => {
    mounted = await mount(ObservationTable, { observations: [observation], showPatient: true })
    const table = mounted.el.querySelector('table')!
    expect(table.getAttribute('role')).toBe('table')
    expect([...table.querySelectorAll('thead, tbody')].every((g) => g.getAttribute('role') === 'rowgroup')).toBe(true)
    expect([...table.querySelectorAll('tr')].every((r) => r.getAttribute('role') === 'row')).toBe(true)
    expect([...table.querySelectorAll('th')].every((c) => c.getAttribute('role') === 'columnheader')).toBe(true)
    expect([...table.querySelectorAll('td')].every((c) => c.getAttribute('role') === 'cell')).toBe(true)
  })

  it('folds the category under the name below xl so the table fits laptop widths', async () => {
    mounted = await mount(ObservationTable, { observations: [observation], showPatient: true })
    const table = mounted.el.querySelector('table')!
    // The Category column shows only on extra wide screens...
    const header = byText(table, 'th', 'Category')!
    expect(header.className).toContain('hidden')
    expect(header.className).toContain('xl:table-cell')
    expect(table.querySelector('td[data-label="Category"]')!.className).toContain('xl:table-cell')
    // ...and narrower ones read it beside the code instead.
    const subline = table.querySelector('[data-subline]')!
    expect(subline.textContent!.replace(/\s+/g, ' ').trim()).toBe('8480-6 · Vital Signs')
    expect(subline.querySelector('[data-category]')!.className).toContain('xl:hidden')
  })

  it('shows the time as a muted line under the date, and lets the Abnormal badge wrap rather than widen the table', async () => {
    mounted = await mount(ObservationTable, { observations: [observation] })
    const effective = mounted.el.querySelector('td[data-label="Effective"]')!
    expect(effective.className).not.toContain('whitespace-nowrap')
    const time = effective.querySelector('time')!
    expect(time.getAttribute('datetime')).toBe(observation.effectiveDateTime)
    // Screen readers and the phone card read one date and time.
    expect(time.textContent).toBe(formatDateTime(observation.effectiveDateTime))
    const date = time.querySelector('[data-date]')!
    const clock = time.querySelector('[data-time]')!
    for (const part of [date, clock]) expect(part.className.split(/\s+/)).toEqual(expect.arrayContaining(['whitespace-nowrap', 'md:block']))
    expect(clock.className.split(/\s+/)).toEqual(expect.arrayContaining(['md:text-xs', 'md:text-slate-500', 'md:dark:text-slate-400']))
    // The comma between them is heard but not seen once they stack.
    expect(date.nextElementSibling!.textContent).toBe(', ')
    expect(date.nextElementSibling!.className).toBe('md:sr-only')
    const value = mounted.el.querySelector('td[data-label="Value"]')!
    expect(value.className).not.toContain('whitespace-nowrap')
    expect(value.querySelector('.flex-wrap')!.textContent).toContain('Abnormal')
  })

  it('names the category alone when there is no code', async () => {
    const uncoded = { ...observation, code: { text: 'Pain score' } }
    mounted = await mount(ObservationTable, { observations: [uncoded] })
    expect(mounted.el.querySelector('[data-subline]')!.textContent!.trim()).toBe('Vital Signs')
  })
})

describe('DateTimeStack', () => {
  it('leaves an unreadable value as recorded and a missing one empty', async () => {
    mounted = await mount(DateTimeStack, { value: 'sometime' })
    expect(mounted.el.querySelector('time')).toBeNull()
    expect(mounted.el.textContent).toBe('sometime')
    mounted.unmount()
    mounted = await mount(DateTimeStack, { value: undefined })
    expect(mounted.el.textContent).toBe('')
  })
})

describe('RecordId', () => {
  it('keeps a long ID on one line, cutting only the display, with the whole ID to hover, read and copy', async () => {
    mounted = await mount(RecordId, { value: observation.id, label: 'Copy observation ID' })
    const chip = mounted.el.querySelector('[data-record-id] > span')!
    const cls = chip.className.split(/\s+/)
    expect(cls).toEqual(expect.arrayContaining(['truncate', 'min-w-0', 'font-mono', 'select-all']))
    expect(cls).not.toContain('break-words')
    // The whole ID is in the text, so screen readers read all of it.
    expect(chip.textContent).toBe(observation.id)
    expect(chip.getAttribute('aria-hidden')).toBeNull()
    expect(chip.getAttribute('title')).toBe(observation.id)
    // Paper shows all of it, wrapped.
    expect(cls).toEqual(expect.arrayContaining(['print:whitespace-normal', 'print:overflow-visible', 'print:break-all']))
    expect(mounted.el.querySelector('button')!.getAttribute('aria-label')).toBe('Copy observation ID')
  })
})

describe('RelativeTime', () => {
  it('shows a relative time with the exact time on hover and for screen readers', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T12:00:00Z'))
    mounted = await mount(RelativeTime, { value: '2026-12-01T10:00:00Z' })
    const time = mounted.el.querySelector('time')!
    expect(time.getAttribute('datetime')).toBe('2026-12-01T10:00:00Z')
    expect(time.textContent).toContain('2 hours ago')
    expect(time.title).toBeTruthy()
    expect(time.querySelector('.sr-only')?.textContent).toContain(time.title)
    // Paper gets the exact time instead, since "2 hours ago" goes stale.
    expect(byText(time, 'span', '2 hours ago')!.classList).toContain('print:hidden')
    expect(byText(time, '[class~="print:inline"]', time.title)).toBeTruthy()
  })
})
