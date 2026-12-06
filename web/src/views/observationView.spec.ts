import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { RouterView } from 'vue-router'
import { api } from '@/api'
import type { Observation, Patient, Role } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { hasUnsavedChanges, resetUnsavedChanges } from '@/lib/unsavedChanges'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import ObservationFormView from './ObservationFormView.vue'

const PID = '11111111-1111-4111-8111-111111111111'
const OID = '44444444-4444-4444-8444-444444444444'

const jane: Patient = {
  id: PID,
  active: true,
  name: [{ given: ['Jane'], family: 'Doe' }],
  gender: 'female',
  birthDate: '1984-03-12',
  createdAt: '',
  updatedAt: '',
}

const observation: Observation = {
  id: OID,
  status: 'final',
  code: { coding: [{ system: 'http://loinc.org', code: '2345-7', display: 'Glucose' }] },
  subject: { reference: `Patient/${PID}` },
  effectiveDateTime: '2026-11-30T10:00:00Z',
  valueQuantity: { value: 5.4, unit: 'mmol/L' },
  referenceRange: [{ low: { value: 3.9, unit: 'mmol/L' }, high: { value: 5.6, unit: 'mmol/L' } }],
  createdAt: '2026-11-30T10:05:00Z',
  updatedAt: '2026-11-30T10:05:00Z',
}

let mounted: Mounted | undefined

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false
  }
})

beforeEach(() => {
  vi.spyOn(api.observations, 'get').mockResolvedValue(observation)
  vi.spyOn(api.patients, 'list').mockResolvedValue({ data: [jane], page: 1, limit: 100, total: 1, totalPages: 1 })
  vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
})

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  resetUnsavedChanges()
  sessionStorage.clear()
})

async function open(roles: Role[]) {
  const Shell = { render: () => h(RouterView) }
  mounted = await mount(Shell, {}, {}, [
    { path: '/', component: { render: () => null } },
    { path: '/observations/:id', component: ObservationFormView, props: true },
  ])
  useAuthStore().applySession({
    token: 't',
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    user: { id: 'u1', email: 'a@example.com', firstName: 'Avery', lastName: 'Admin', roles, active: true, createdAt: '' },
  })
  await mounted.router.push(`/observations/${OID}`)
  await flush()
  await flush()
  return mounted.el
}

describe('observation page printing', () => {
  it('prints the saved observation as a summary for editors, not the form', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    const el = await open(['admin'])
    expect(el.querySelector('h1')!.textContent).toContain('Edit Glucose')
    expect(el.querySelector('form')!.classList).toContain('print:hidden')

    const printOnly = el.querySelector<HTMLElement>('.print\\:block:not(p)')!
    expect(printOnly.classList).toContain('hidden')
    expect(printOnly.querySelector('input, select, textarea')).toBeNull()
    expect(printOnly.textContent).toContain('5.4 mmol/L')
    expect(printOnly.textContent).toContain('3.9 to 5.6 mmol/L')
    expect(printOnly.textContent).toContain('Jane Doe')

    byText<HTMLButtonElement>(el, 'button', 'Print')!.click()
    await flush()
    expect(print).toHaveBeenCalledOnce()
    // On paper the heading names the observation rather than the editing task.
    expect(el.querySelector('h1')!.textContent?.trim()).toBe('Glucose')
    const banner = el.querySelector('p.print\\:block')!.textContent!.replace(/\s+/g, ' ')
    expect(banner).toContain('HealthHub observation, as last saved, printed')
    expect(banner).toContain('Confidential')
    expect(banner).not.toContain('Unsaved changes')

    window.dispatchEvent(new Event('afterprint'))
    await flush()
    expect(el.querySelector('h1')!.textContent).toContain('Edit Glucose')
  })

  it('says when unsaved edits are left out of the printout', async () => {
    const el = await open(['admin'])
    const value = el.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!
    value.value = '6.1'
    value.dispatchEvent(new Event('input'))
    window.dispatchEvent(new Event('beforeprint'))
    await flush()
    expect(el.querySelector('p.print\\:block')!.textContent).toContain('Unsaved changes are not included.')
  })

  it('shows the observation ID in the form footer as the same chip as the record pages', async () => {
    const el = await open(['admin'])
    const footer = el.querySelector('form [data-observation-footer]')!
    expect(footer.textContent).toContain('Recorded')
    const id = footer.querySelector('[data-record-id]')!
    const chip = id.querySelector(':scope > span')!
    expect(chip.textContent).toBe(OID)
    expect(chip.getAttribute('title')).toBe(OID)
    expect(chip.className.split(/\s+/)).toEqual(expect.arrayContaining(['truncate', 'min-w-0', 'font-mono', 'select-all']))
    expect(id.querySelector('button')!.getAttribute('aria-label')).toBe('Copy observation ID')
    // A visible name for the ID, and room to shrink on a narrow phone.
    expect(id.parentElement!.textContent).toContain('Observation ID')
    expect(id.parentElement!.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-w-0', 'max-w-full']))
    expect(footer.querySelectorAll('[data-record-id]')).toHaveLength(1)
  })

  it('offers Print on the read-only view too, without a second summary', async () => {
    const el = await open(['nurse'])
    expect(el.querySelector('form')).toBeNull()
    expect(byText(el, 'button', 'Print')).toBeTruthy()
    expect(el.querySelectorAll('#obs-result-title')).toHaveLength(1)
    expect(el.querySelector('p.print\\:block')!.textContent).not.toContain('as last saved')
  })
})

describe('observation form reference ranges and components', () => {
  function field(root: ParentNode, label: string, nth = 0): HTMLInputElement | HTMLSelectElement {
    const labels = [...root.querySelectorAll('label')].filter((l) => l.textContent?.replace('*', '').trim() === label)
    return document.getElementById(labels[nth]!.htmlFor) as HTMLInputElement | HTMLSelectElement
  }

  function set(el: HTMLInputElement | HTMLSelectElement, value: string): void {
    el.value = value
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'))
  }

  function section(el: HTMLElement, title: string): HTMLElement {
    return byText<HTMLElement>(el, 'h2', title)!.closest('section')!
  }

  it('lets editors change a reference range and saves it', async () => {
    const update = vi.spyOn(api.observations, 'update').mockImplementation(async (_id, o) => ({ ...observation, ...o }) as Observation)
    const el = await open(['admin'])
    expect(el.textContent).not.toContain('cannot be edited here')
    const ranges = section(el, 'Reference range')
    expect((field(ranges, 'Low limit') as HTMLInputElement).value).toBe('3.9')
    expect((field(ranges, 'Unit') as HTMLInputElement).value).toBe('mmol/L')
    expect(hasUnsavedChanges()).toBe(false)

    set(field(ranges, 'High limit'), '6')
    await flush()
    expect(hasUnsavedChanges()).toBe(true)

    el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await flush()
    expect(update).toHaveBeenCalledOnce()
    expect(update.mock.calls[0]![1].referenceRange).toEqual([
      { low: { value: 3.9, unit: 'mmol/L' }, high: { value: 6, unit: 'mmol/L' } },
    ])
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('stops a zero limit, which the API would drop, before saving', async () => {
    const update = vi.spyOn(api.observations, 'update')
    const el = await open(['admin'])
    const ranges = section(el, 'Reference range')
    set(field(ranges, 'Low limit'), '0')
    el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await flush()
    expect(update).not.toHaveBeenCalled()
    const low = field(ranges, 'Low limit')
    expect(low.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(low)
    expect(ranges.textContent).toContain('Low limit cannot be 0 yet, as the API drops it.')
  })

  it('adds and removes rows, moving focus to where the user is working', async () => {
    const el = await open(['admin'])
    const ranges = section(el, 'Reference range')
    byText<HTMLButtonElement>(ranges, 'button', 'Add range')!.click()
    await flush()
    // The new range starts in the result's unit, with focus on its first field.
    expect(document.activeElement).toBe(field(ranges, 'Low limit', 1))
    expect((field(ranges, 'Unit', 1) as HTMLInputElement).value).toBe('mmol/L')

    ranges.querySelector<HTMLButtonElement>('[aria-label="Remove reference range 1"]')!.click()
    await flush()
    expect(ranges.querySelectorAll('fieldset')).toHaveLength(1)
    expect(document.activeElement).toBe(field(ranges, 'Low limit'))
    expect(ranges.querySelector('[role="status"]')!.textContent).toBe('Reference range 1 removed.')

    ranges.querySelector<HTMLButtonElement>('[aria-label="Remove reference range 1"]')!.click()
    await flush()
    expect(ranges.textContent).toContain('No reference range.')
    expect(document.activeElement).toBe(byText(ranges, 'button', 'Add range'))

    const components = section(el, 'Components')
    expect(components.textContent).toContain('No components.')
    byText<HTMLButtonElement>(components, 'button', 'Add component')!.click()
    await flush()
    const name = field(components, 'Name')
    expect(document.activeElement).toBe(name)
    set(name, 'Systolic blood pressure')
    await flush()
    expect(components.querySelector('[aria-label="Remove component 1, Systolic blood pressure"]')).toBeTruthy()
  })
})

describe('observation rows checked on leaving a field', () => {
  function field(root: ParentNode, label: string, nth = 0): HTMLInputElement {
    const labels = [...root.querySelectorAll('label')].filter((l) => l.textContent?.replace('*', '').trim() === label)
    return document.getElementById(labels[nth]!.htmlFor) as HTMLInputElement
  }
  function section(el: HTMLElement, title: string): HTMLElement {
    return byText<HTMLElement>(el, 'h2', title)!.closest('section')!
  }
  /** Types as a user would: input events, staying in the field. */
  async function type(input: HTMLInputElement, value: string): Promise<void> {
    input.focus()
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await flush()
  }
  /** Leaves a field for another, as Tab would. */
  async function leave(input: HTMLInputElement, to: Element | null = null): Promise<void> {
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: to }))
    await flush()
  }
  const invalid = (input: HTMLInputElement) => input.getAttribute('aria-invalid') === 'true'

  it('flags a zero limit on leaving it, not while typing, and clears it once fixed', async () => {
    const update = vi.spyOn(api.observations, 'update')
    const el = await open(['admin'])
    const ranges = section(el, 'Reference range')
    const low = field(ranges, 'Low limit')
    await type(low, '0')
    expect(invalid(low)).toBe(false)
    await leave(low, field(ranges, 'High limit'))
    expect(invalid(low)).toBe(true)
    expect(ranges.textContent).toContain('Low limit cannot be 0 yet, as the API drops it.')
    expect(update).not.toHaveBeenCalled()
    // Fixed: the error goes without waiting for the user to leave again.
    await type(low, '0.5')
    expect(invalid(low)).toBe(false)
  })

  it('flags a high limit below the low one, and settles it when the low limit changes', async () => {
    const el = await open(['admin'])
    const ranges = section(el, 'Reference range')
    const high = field(ranges, 'High limit')
    await type(high, '2')
    await leave(high, field(ranges, 'Unit'))
    expect(ranges.textContent).toContain('High limit must not be lower than the low limit')
    const low = field(ranges, 'Low limit')
    await type(low, '1')
    await leave(low, high)
    expect(invalid(high)).toBe(false)
  })

  it('says nothing for a new range the user only tabbed through, and asks for a limit once one was cleared', async () => {
    const el = await open(['admin'])
    const ranges = section(el, 'Reference range')
    byText<HTMLButtonElement>(ranges, 'button', 'Add range')!.click()
    await flush()
    const low = field(ranges, 'Low limit', 1)
    await leave(low, field(ranges, 'High limit', 1))
    expect(invalid(low)).toBe(false)
    await type(low, '4')
    await type(low, '')
    await leave(low, field(ranges, 'High limit', 1))
    expect(ranges.textContent).toContain('Low limit or high limit is required, or add a description')
    // A description is enough: leaving it settles the limit's error.
    const description = field(ranges, 'Description', 1)
    await type(description, 'Target')
    await leave(description)
    expect(invalid(low)).toBe(false)
  })

  it('checks component values on leaving them', async () => {
    const el = await open(['admin'])
    const components = section(el, 'Components')
    byText<HTMLButtonElement>(components, 'button', 'Add component')!.click()
    await flush()
    await type(field(components, 'Name'), 'Systolic blood pressure')
    const value = field(components, 'Value')
    await type(value, 'abc')
    await leave(value, field(components, 'Unit'))
    expect(invalid(value)).toBe(true)
    expect(components.textContent).toContain('Value must be a number')
    await type(value, '142')
    expect(invalid(value)).toBe(false)
  })

  it('keeps each error with its row when a row above it is removed', async () => {
    const el = await open(['admin'])
    const ranges = section(el, 'Reference range')
    byText<HTMLButtonElement>(ranges, 'button', 'Add range')!.click()
    await flush()
    const low = field(ranges, 'Low limit', 1)
    await type(low, '0')
    await leave(low, field(ranges, 'High limit', 1))
    expect(invalid(field(ranges, 'Low limit', 0))).toBe(false)
    expect(invalid(field(ranges, 'Low limit', 1))).toBe(true)

    ranges.querySelector<HTMLButtonElement>('[aria-label="Remove reference range 1"]')!.click()
    await flush()
    expect(ranges.querySelectorAll('fieldset')).toHaveLength(1)
    const left = field(ranges, 'Low limit')
    expect(left.value).toBe('0')
    expect(invalid(left)).toBe(true)
  })
})

describe('observation page while it loads', () => {
  it('holds the status badge and the buttons this role will see, then swaps in the real ones', async () => {
    let answer: (o: Observation) => void = () => {}
    vi.spyOn(api.observations, 'get').mockReturnValue(new Promise((r) => (answer = r)))
    const el = await open(['admin'])
    const header = el.querySelector('header')!
    // The eyebrow row has a fixed height, so the badge arriving moves nothing.
    const eyebrow = header.querySelector('[class~="mb-1.5"]')!
    expect(eyebrow.className).toContain('h-5')
    expect(eyebrow.querySelector('.skeleton')!.getAttribute('aria-hidden')).toBe('true')
    // Patient, Print (not on phones) and Delete.
    const placeholders = [...header.querySelectorAll('.skeleton.h-10')]
    expect(placeholders).toHaveLength(3)
    expect(placeholders[1]!.className).toContain('max-sm:hidden')

    answer(observation)
    await flush()
    await flush()
    expect(header.querySelector('.skeleton')).toBeNull()
    expect(eyebrow.textContent).toContain('Final')
    expect(byText(header, 'button', 'Delete')).toBeTruthy()
  })

  it('holds no Delete placeholder for a read only role', async () => {
    vi.spyOn(api.observations, 'get').mockReturnValue(new Promise(() => {}))
    const el = await open(['nurse'])
    expect(el.querySelectorAll('header .skeleton.h-10')).toHaveLength(2)
  })
})

describe('new observation back link', () => {
  async function openNew(query: string) {
    const Shell = { render: () => h(RouterView) }
    mounted = await mount(Shell, {}, {}, [
      { path: '/', component: { render: () => null } },
      { path: '/observations', component: { render: () => null } },
      { path: '/observations/new', component: ObservationFormView },
      { path: '/patients/:id', component: { render: () => null } },
    ])
    useAuthStore().applySession({
      token: 't',
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      user: { id: 'u1', email: 'a@example.com', firstName: 'Avery', lastName: 'Admin', roles: ['admin'], active: true, createdAt: '' },
    })
    await mounted.router.push(`/observations/new${query}`)
    await flush()
    await flush()
    return mounted.el.querySelector<HTMLAnchorElement>('a.back-link')!
  }

  it('names the patient it came from, like every other back link names its page', async () => {
    const link = await openNew(`?patient=${PID}`)
    expect(link.textContent!.trim()).toBe('Jane Doe')
    expect(link.getAttribute('href')).toBe(`/patients/${PID}`)
  })

  it('goes back to Observations otherwise', async () => {
    const link = await openNew('')
    expect(link.textContent!.trim()).toBe('Observations')
    expect(link.getAttribute('href')).toBe('/observations')
  })
})

describe('observation comparator, value and unit on phones', () => {
  function resultRow(el: HTMLElement): HTMLElement {
    const result = byText<HTMLElement>(el, 'h2', 'Result')!.closest('section')!
    return result.querySelector<HTMLElement>('[data-quantity-row]')!
  }
  const field = (row: HTMLElement, label: string) =>
    document.getElementById([...row.querySelectorAll('label')].find((l) => l.textContent!.replace('*', '').trim() === label)!.htmlFor) as HTMLInputElement

  it('keeps comparator, value and unit together, on one row where the card has room, as component rows do', async () => {
    const el = await open(['admin'])
    const row = resultRow(el)
    const labels = [...row.querySelectorAll('label')].map((l) => l.textContent!.replace('*', '').trim())
    expect(labels).toEqual(['Comparator', 'Value', 'Unit'])
    // Three columns on phones once the card is 16rem wide, stacked below
    // that. From sm up Value type takes two of the six columns and the row
    // the other four: from 640 to 767 pixels the row keeps the phone
    // columns there, as a sixth each left Comparator and Value narrower than
    // on a phone, and from md up a subgrid gives each its own place.
    expect(row.className).toContain('max-sm:@min-[16rem]:grid-cols-[5.5rem_minmax(0,1fr)_minmax(0,1fr)]')
    expect(row.className).toContain('sm:col-span-4')
    expect(row.className).toContain('sm:max-md:grid-cols-[5.5rem_minmax(0,1fr)_minmax(0,1fr)]')
    expect(row.className).toContain('md:grid-cols-subgrid')
    expect(row.className.split(/\s+/)).not.toContain('sm:grid-cols-subgrid')
    expect(row.parentElement!.className).toContain('@container')
    for (const input of row.querySelectorAll('input, select')) expect(row.querySelector(`label[for="${input.id}"]`)).not.toBeNull()
    expect(field(row, 'Comparator').tagName).toBe('SELECT')

    // The hint spans the row on phones and from 640 to 767 pixels, sits
    // under Unit from md up, and still describes the Unit field.
    const unit = field(row, 'Unit')
    expect(unit.value).toBe('mmol/L')
    const hint = document.getElementById(unit.getAttribute('aria-describedby')!)!
    expect(hint.textContent).toBe('A UCUM unit, such as mmol/L.')
    expect(hint.parentElement).toBe(row)
    expect(hint.className).toContain('max-sm:@min-[16rem]:col-span-3')
    expect(hint.className).toContain('sm:max-md:col-span-3')
    expect(hint.className).toContain('md:col-start-3')
    // Unit spans two of the six columns only once the subgrid applies.
    const unitCell = [...row.children].find((c) => c.querySelector('label')?.textContent?.trim() === 'Unit')!
    expect(unitCell.className).toContain('md:col-span-2')
    expect(unitCell.className.split(/\s+/)).not.toContain('sm:col-span-2')
  })

  it('names a value error under Value and keeps the hint for Unit', async () => {
    const el = await open(['admin'])
    const row = resultRow(el)
    const value = field(row, 'Value')
    value.value = 'abc'
    value.dispatchEvent(new Event('input'))
    value.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    await flush()
    const error = document.getElementById(value.getAttribute('aria-describedby')!)!
    expect(error.textContent).toContain('Value')
    expect(error.closest('[data-field="valueQuantity"]')).not.toBeNull()
    expect(document.getElementById(field(row, 'Unit').getAttribute('aria-describedby')!)!.textContent).toBe('A UCUM unit, such as mmol/L.')
  })

  it('still saves the comparator chosen in the row', async () => {
    const update = vi.spyOn(api.observations, 'update').mockImplementation(async (_id, o) => ({ ...observation, ...o }) as Observation)
    const el = await open(['admin'])
    const comparator = field(resultRow(el), 'Comparator') as unknown as HTMLSelectElement
    expect([...comparator.options].map((o) => o.textContent)).toContain('<')
    comparator.value = '<'
    comparator.dispatchEvent(new Event('change'))
    await flush()
    el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await flush()
    expect(update).toHaveBeenCalledOnce()
    expect(update.mock.calls[0]![1].valueQuantity).toMatchObject({ value: 5.4, unit: 'mmol/L', comparator: '<' })
  })

  it('leaves the row out for a value that is not a quantity', async () => {
    const el = await open(['admin'])
    const result = byText<HTMLElement>(el, 'h2', 'Result')!.closest('section')!
    const type = [...result.querySelectorAll('label')].find((l) => l.textContent!.trim() === 'Value type')!
    const select = document.getElementById(type.htmlFor) as HTMLSelectElement
    select.value = 'string'
    select.dispatchEvent(new Event('change'))
    await flush()
    expect(result.querySelector('[data-quantity-row]')).toBeNull()
  })
})
