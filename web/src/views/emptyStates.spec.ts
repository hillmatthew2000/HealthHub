import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import type { Observation, Patient, UserInfo } from '@/api/types'
import { resetHealth } from '@/lib/health'
import { openInLayout, pageOf, settle, wait } from '@/test/layout'
import { byText, flush, type Mounted } from '@/test/mount'
import AuditView from './AuditView.vue'
import ObservationsView from './ObservationsView.vue'
import PatientDetailView from './PatientDetailView.vue'
import PatientsView from './PatientsView.vue'
import UsersView from './UsersView.vue'

let mounted: Mounted | undefined

beforeEach(() => {
  vi.spyOn(api.health, 'ready').mockResolvedValue({ ok: true, status: 'ready' })
})

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  resetHealth()
})

const ID = '11111111-1111-4111-8111-111111111111'
const jane: Patient = { id: ID, active: true, name: [{ given: ['Jane'], family: 'Doe' }], gender: 'female', createdAt: '', updatedAt: '' }

describe('list empty states', () => {
  it('names what a patient search looked for, offers New patient, and drops the empty table', async () => {
    const list = vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf<Patient>([]))
    mounted = await openInLayout('/patients?q=Nobody', { patients: PatientsView })
    const el = mounted.el
    const card = el.querySelector('.table-card')!
    expect(el.querySelector('table')).toBeNull()
    expect(card.textContent).toContain('No matching patients')
    expect(card.textContent).toContain('No patient has the family name "Nobody".')
    expect(byText(card, 'button', 'Clear search')).toBeTruthy()
    expect(byText(card, 'a', 'New patient')).toBeTruthy()

    // Clear search goes with the empty state: focus moves to the search box.
    list.mockResolvedValue(pageOf([jane]))
    const clear = byText<HTMLButtonElement>(card, 'button', 'Clear search')!
    clear.focus()
    clear.click()
    await wait(250)
    await flush()
    expect(document.activeElement?.id).toBe('patient-search')
    expect(el.querySelector('table')).not.toBeNull()
  })

  it('says a birth date search found nobody born that day', async () => {
    vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf<Patient>([]))
    mounted = await openInLayout('/patients?q=1990-06-21&active=true', { patients: PatientsView })
    expect(mounted.el.textContent).toContain('No patient was born on')
    expect(mounted.el.textContent).toContain('The gender or status filter may also be hiding a match.')
  })

  it('shows no table headings over an empty list of observations, users or audit events', async () => {
    vi.spyOn(api.observations, 'list').mockResolvedValue(pageOf<Observation>([]))
    vi.spyOn(api.users, 'list').mockResolvedValue(pageOf<UserInfo>([]))
    vi.spyOn(api.audit, 'list').mockResolvedValue(pageOf([]))
    const pages = [
      ['/observations', ObservationsView, 'No observations yet'],
      ['/users', UsersView, 'No users yet'],
      ['/audit', AuditView, 'No audit events yet'],
    ] as const
    for (const [path, page, title] of pages) {
      mounted = await openInLayout(path, { [path.slice(1)]: page })
      expect(mounted.el.querySelector('table'), path).toBeNull()
      expect(mounted.el.textContent, path).toContain(title)
      mounted.unmount()
      mounted = undefined
    }
  })
})

describe('patient record Observations tab', () => {
  it('is empty with no table headings, naming the patient, with a New observation action', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(pageOf<Observation>([]))
    mounted = await openInLayout(`/patients/${ID}`, { 'patients/:id': PatientDetailView })
    mounted.el.querySelector<HTMLButtonElement>('#tab-observations')!.click()
    await settle()
    const panel = mounted.el.querySelector('#panel-observations')!
    expect(panel.querySelector('table')).toBeNull()
    expect(panel.textContent).toContain('No observations yet')
    expect(panel.textContent).toContain('Results recorded for Jane Doe appear here.')
    expect(byText(panel, 'a', 'New observation')).toBeTruthy()
  })
})
