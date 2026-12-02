import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { RouterView } from 'vue-router'
import { api } from '@/api'
import type { Observation, Patient, Role } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { resetUnsavedChanges } from '@/lib/unsavedChanges'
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

  it('offers Print on the read-only view too, without a second summary', async () => {
    const el = await open(['nurse'])
    expect(el.querySelector('form')).toBeNull()
    expect(byText(el, 'button', 'Print')).toBeTruthy()
    expect(el.querySelectorAll('#obs-result-title')).toHaveLength(1)
    expect(el.querySelector('p.print\\:block')!.textContent).not.toContain('as last saved')
  })
})
