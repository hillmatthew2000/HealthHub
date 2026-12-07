import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import type { Observation, Patient, UserInfo } from '@/api/types'
import { resetHealth } from '@/lib/health'
import { useAuthStore } from '@/stores/auth'
import { admin, openInLayout, pageOf, settle, wait } from '@/test/layout'
import { byText, flush, type Mounted } from '@/test/mount'
import AuditView from './AuditView.vue'
import ObservationsView from './ObservationsView.vue'
import PatientDetailView from './PatientDetailView.vue'
import PatientsView from './PatientsView.vue'
import UsersView from './UsersView.vue'

let mounted: Mounted | undefined

// The search icon's path, as AppIcon draws it.
const searchIcon = 'm21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z'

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

describe('first run and no match', () => {
  const nurse: UserInfo = { ...admin, id: 'n1', roles: ['nurse'] }

  it('draws a blank record for a list with nothing in it yet, and says what to do next', async () => {
    vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf<Patient>([]))
    vi.spyOn(api.observations, 'list').mockResolvedValue(pageOf<Observation>([]))
    vi.spyOn(api.users, 'list').mockResolvedValue(pageOf<UserInfo>([]))
    vi.spyOn(api.audit, 'list').mockResolvedValue(pageOf([]))
    const pages = [
      ['/patients', PatientsView, 'Patient records appear here once they are created. Create the first one to get started.', 'New patient'],
      ['/observations', ObservationsView, 'Results recorded for patients appear here. Record the first one to get started.', 'New observation'],
      ['/users', UsersView, 'Staff accounts appear here once they are created. Create one for each person who needs to sign in.', 'New user'],
      ['/audit', AuditView, 'Sign ins, record views and changes appear here as staff use HealthHub.', undefined],
    ] as const
    for (const [path, page, text, action] of pages) {
      mounted = await openInLayout(path, { [path.slice(1)]: page })
      const card = mounted.el.querySelector('.table-card')!
      const art = card.querySelector('[data-illustration]')!
      expect(art, path).not.toBeNull()
      expect(art.getAttribute('aria-hidden'), path).toBe('true')
      expect(card.textContent!.replace(/\s+/g, ' '), path).toContain(text)
      if (action) expect(byText(card, 'a.btn-primary', action), path).toBeTruthy()
      else expect(card.querySelector('.btn-primary'), path).toBeNull()
      mounted.unmount()
      mounted = undefined
    }
  })

  it('keeps the plain search icon, without the drawing, when a search or filter matched nothing', async () => {
    vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf<Patient>([]))
    vi.spyOn(api.observations, 'list').mockResolvedValue(pageOf<Observation>([]))
    vi.spyOn(api.audit, 'list').mockResolvedValue(pageOf([]))
    for (const [path, page] of [
      ['/patients?q=Nobody', PatientsView],
      ['/observations?status=final', ObservationsView],
      ['/audit?resourceType=user', AuditView],
    ] as const) {
      mounted = await openInLayout(path, { [path.slice(1, path.indexOf('?'))]: page })
      const card = mounted.el.querySelector('.table-card')!
      expect(card.textContent, path).toContain('No matching')
      expect(card.querySelector('[data-illustration]'), path).toBeNull()
      expect(card.querySelector('svg path')!.getAttribute('d'), path).toBe(searchIcon)
      mounted.unmount()
      mounted = undefined
    }
  })

  it('offers no next step to a role that cannot take it', async () => {
    vi.spyOn(api.observations, 'list').mockResolvedValue(pageOf<Observation>([]))
    mounted = await openInLayout('/observations', { observations: ObservationsView })
    useAuthStore().applySession({ token: 't', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), user: nurse })
    await flush()
    const card = mounted.el.querySelector('.table-card')!
    expect(card.textContent).toContain('Results recorded for patients appear here.')
    expect(card.textContent).not.toContain('Record the first one')
    expect(card.querySelector('a.btn-primary')).toBeNull()
  })

  it('draws the same blank record on the patient record Observations tab', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(pageOf<Observation>([]))
    mounted = await openInLayout(`/patients/${ID}?tab=observations`, { 'patients/:id': PatientDetailView })
    await settle()
    const panel = mounted.el.querySelector('#panel-observations')!
    expect(panel.querySelector('[data-illustration]')).not.toBeNull()
    expect(panel.textContent!.replace(/\s+/g, ' ')).toContain('Results recorded for Jane Doe appear here. Record the first one to get started.')
  })
})
