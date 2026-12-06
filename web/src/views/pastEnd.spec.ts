import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import type { AuditEvent, Observation, Patient, UserInfo } from '@/api/types'
import { describeResults, isPastEnd, lastPageOf } from '@/lib/format'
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

const PID = '11111111-1111-4111-8111-111111111111'
const jane: Patient = { id: PID, active: true, name: [{ given: ['Jane'], family: 'Doe' }], gender: 'female', createdAt: '', updatedAt: '' }
const glucose: Observation = {
  id: '44444444-4444-4444-8444-444444444444',
  status: 'final',
  code: { text: 'Glucose' },
  subject: { reference: `Patient/${PID}` },
  effectiveDateTime: '2026-11-30T10:00:00Z',
  createdAt: '',
  updatedAt: '',
}

/** Waits for a list to reload after a button changed its page. */
async function reloaded(): Promise<void> {
  await wait(20)
  await flush()
  await settle()
}

describe('pages past the end of a list', () => {
  it('describes where the records are, for the panel and for screen readers', () => {
    const past = pageOf<number>([], 12, 5, 20)
    expect(isPastEnd(past)).toBe(true)
    expect(isPastEnd(pageOf<number>([], 0))).toBe(false)
    expect(isPastEnd(pageOf([1], 12, 1, 20))).toBe(false)
    expect(isPastEnd(null)).toBe(false)
    expect(lastPageOf(past)).toBe(1)
    expect(lastPageOf(pageOf<number>([], 45, 9, 20))).toBe(3)
    expect(describeResults(past, ['patient', 'patients'])).toBe('There is no page 5. All 12 patients are on page 1.')
    expect(describeResults(pageOf<number>([], 45, 9, 20), ['observation', 'observations'], true)).toBe(
      'There is no page 9. All 45 matching observations are on pages 1 to 3.',
    )
    expect(describeResults(pageOf<number>([], 1, 2, 20), ['user', 'users'])).toBe('There is no page 2. The only user is on page 1.')
  })

  it('says a patient page is past the end, not that there are no patients, and goes back from the keyboard', async () => {
    const list = vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf<Patient>([], 12, 5, 20))
    mounted = await openInLayout('/patients?page=5', { patients: PatientsView })
    const card = mounted.el.querySelector<HTMLElement>('[data-results]')!
    expect(card.textContent).toContain('There is no page 5')
    expect(card.textContent).toContain('All 12 patients are on page 1.')
    expect(card.textContent).not.toContain('No patients yet')
    // "Showing 81 to 12 of 12" and "Page 5 of 1" made no sense: the paging bar goes.
    expect(card.querySelector('nav[aria-label="Pagination"]')).toBeNull()
    // Said on arrival, as the heading alone does not explain the empty page.
    expect(mounted.el.querySelector('[data-list-status]')!.textContent).toBe('There is no page 5. All 12 patients are on page 1.')
    expect(byText(card, 'button', 'Go to page 1')).toBeTruthy()
    expect(card.querySelectorAll('[data-past-end] button')).toHaveLength(1)

    list.mockResolvedValue(pageOf([jane], 12, 1, 20))
    const back = byText<HTMLButtonElement>(card, 'button', 'Go to page 1')!
    back.focus()
    back.click()
    await reloaded()
    expect(mounted.router.currentRoute.value.query.page).toBeUndefined()
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }))
    // The button went with the message: focus moves to the first result, not the page body.
    expect(document.activeElement).toBe(byText(card, 'a', 'Jane Doe'))
    expect(card.querySelector('nav[aria-label="Pagination"]')).not.toBeNull()
  })

  it('offers the last page and the first when there are several, keeping the filters', async () => {
    const list = vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf<Patient>([], 12, 4, 10))
    mounted = await openInLayout('/patients?active=true&limit=10&page=4', { patients: PatientsView })
    const card = mounted.el.querySelector<HTMLElement>('[data-results]')!
    expect(card.textContent).toContain('All 12 matching patients are on pages 1 to 2.')
    expect(byText(card, 'button', 'Go to page 1')).toBeTruthy()

    list.mockResolvedValue(pageOf([jane], 12, 2, 10))
    byText<HTMLButtonElement>(card, 'button', 'Go to page 2')!.click()
    await reloaded()
    expect(mounted.router.currentRoute.value.query).toEqual({ active: 'true', limit: '10', page: '2' })
  })

  it('does the same on the observation, user and audit lists', async () => {
    vi.spyOn(api.observations, 'list').mockResolvedValue(pageOf<Observation>([], 30, 9, 20))
    vi.spyOn(api.users, 'list').mockResolvedValue(pageOf<UserInfo>([], 6, 4, 20))
    vi.spyOn(api.audit, 'list').mockResolvedValue(pageOf<AuditEvent>([], 24, 9, 50))
    const pages = [
      ['/observations?page=9', 'observations', ObservationsView, 'All 30 observations are on pages 1 to 2.', 'No observations yet'],
      ['/users?page=4', 'users', UsersView, 'All 6 users are on page 1.', 'No users yet'],
      ['/audit?resourceType=user&page=9', 'audit', AuditView, 'All 24 matching audit events are on page 1.', 'No matching audit events'],
    ] as const
    for (const [path, route, page, where, wrong] of pages) {
      mounted = await openInLayout(path, { [route]: page })
      const card = mounted.el.querySelector<HTMLElement>('[data-results]')!
      expect(card.textContent, path).toContain(where)
      expect(card.textContent, path).not.toContain(wrong)
      expect(card.querySelector('nav[aria-label="Pagination"]'), path).toBeNull()
      mounted.unmount()
      mounted = undefined
    }
  })

  it('catches a patient record tab left past the end when observations go', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const obs = vi.spyOn(api.patients, 'observations').mockResolvedValue(pageOf([glucose], 21, 1, 20))
    mounted = await openInLayout(`/patients/${PID}`, { 'patients/:id': PatientDetailView })
    mounted.el.querySelector<HTMLButtonElement>('#tab-observations')!.click()
    await settle()
    const panel = mounted.el.querySelector<HTMLElement>('#panel-observations')!

    // Someone removes observations while page 2 is being asked for.
    obs.mockResolvedValue(pageOf<Observation>([], 3, 2, 20))
    panel.querySelector<HTMLButtonElement>('[aria-label="Next page"]')!.click()
    await reloaded()
    expect(panel.textContent).toContain('There is no page 2')
    expect(panel.textContent).toContain('All 3 observations are on page 1.')
    expect(panel.textContent).not.toContain('No observations yet')

    obs.mockResolvedValue(pageOf([glucose], 3, 1, 20))
    byText<HTMLButtonElement>(panel, 'button', 'Go to page 1')!.click()
    await reloaded()
    expect(obs).toHaveBeenLastCalledWith(PID, { page: 1, limit: 20 })
    expect(document.activeElement).toBe(byText(panel, 'a', 'Glucose'))
  })
})
