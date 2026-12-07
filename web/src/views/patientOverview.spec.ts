import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { RouterView } from 'vue-router'
import { api, ApiError } from '@/api'
import type { Observation, Page, Patient, UserInfo } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import PatientDetailView from './PatientDetailView.vue'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

const ID = '11111111-1111-4111-8111-111111111111'
const jane: Patient = { id: ID, active: true, name: [{ given: ['Jane'], family: 'Doe' }], gender: 'female', createdAt: '', updatedAt: '' }
const user = (roles: UserInfo['roles']): UserInfo => ({
  id: 'u1',
  email: 'avery@example.com',
  firstName: 'Avery',
  lastName: 'Admin',
  roles,
  active: true,
  createdAt: '2026-09-01T00:00:00Z',
})
const page = (total: number, data: Observation[] = [], n = 1): Page<Observation> => ({ data, page: n, limit: 20, total, totalPages: Math.ceil(total / 20) })

const reading = (over: Partial<Observation> = {}): Observation => ({
  id: '22222222-2222-4222-8222-222222222222',
  status: 'final',
  code: { coding: [{ system: 'http://loinc.org', code: '8867-4', display: 'Heart rate' }] },
  subject: { reference: `Patient/${ID}` },
  effectiveDateTime: '2026-12-06T20:48:00Z',
  valueQuantity: { value: 72, unit: '/min' },
  createdAt: '',
  updatedAt: '',
  ...over,
})

const settle = async () => {
  await new Promise((r) => setTimeout(r, 0))
  await flush()
}

async function open(roles: UserInfo['roles'] = ['admin'], path = `/patients/${ID}`) {
  const Shell = { render: () => h(RouterView) }
  mounted = await mount(Shell, {}, {}, [
    { path: '/', component: { render: () => null } },
    { path: '/patients/:id', component: PatientDetailView, props: true },
    { path: '/:rest(.*)*', component: { render: () => null } },
  ])
  useAuthStore().applySession({ token: 't', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), user: user(roles) })
  await mounted.router.push(path)
  await settle()
  return mounted.el
}

const card = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-latest]')!

describe('patient record latest observation', () => {
  it('shows the newest observation from the page that counts them, with no extra request', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const list = vi.spyOn(api.patients, 'observations').mockResolvedValue(page(7, [reading({ interpretation: [{ coding: [{ code: 'H' }] }] })]))
    const el = await open()
    expect(list).toHaveBeenCalledTimes(1)
    const c = card(el)
    expect(c.closest('#panel-overview')).not.toBeNull()
    expect(c.querySelector('h2')!.textContent).toBe('Latest observation')
    expect(c.getAttribute('aria-labelledby')).toBe('latest-title')
    const link = byText<HTMLAnchorElement>(c, 'a', 'Heart rate')!
    expect(link.getAttribute('href')).toBe('/observations/22222222-2222-4222-8222-222222222222')
    expect(c.querySelector('[data-latest-value]')!.textContent).toBe('72 /min')
    expect(c.textContent).toContain('Abnormal')
    expect(c.textContent).toContain('Final')
    // How long ago, with the exact date and time under it, as on the Record card.
    const time = c.querySelector('time')!
    expect(time.getAttribute('datetime')).toBe('2026-12-06T20:48:00Z')
    expect(time.lastElementChild!.className).toContain('text-muted block text-xs')
  })

  it('reads a blood pressure panel as systolic over diastolic', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const panel = reading({
      code: { text: 'Blood pressure panel' },
      valueQuantity: undefined,
      component: [
        { code: { coding: [{ code: '8480-6' }] }, valueQuantity: { value: 142, unit: 'mm[Hg]' } },
        { code: { coding: [{ code: '8462-4' }] }, valueQuantity: { value: 84, unit: 'mm[Hg]' } },
      ],
    })
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page(1, [panel]))
    const el = await open()
    expect(card(el).querySelector('[data-latest-value]')!.textContent).toBe('142/84 mm[Hg]')
    // One observation: nothing more to see on the tab.
    expect(byText(card(el), 'button', 'See all')).toBeUndefined()
  })

  it('opens the Observations tab from See all, with focus on the tab, and names the count for screen readers', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page(7, [reading()]))
    const el = await open()
    const all = [...card(el).querySelectorAll('button')].find((b) => b.textContent!.includes('See all'))!
    expect(all.textContent!.replace(/\s+/g, ' ').trim()).toBe('See all 7 observations')
    expect(all.querySelector('.sr-only')!.textContent).toBe(' 7 observations')
    all.click()
    await settle()
    expect(el.querySelector('#tab-observations')!.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement?.id).toBe('tab-observations')
    expect(mounted!.router.currentRoute.value.query).toEqual({ tab: 'observations' })
  })

  it('says when the patient has no observations', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page(0))
    const el = await open()
    expect(card(el).textContent).toContain('No observations recorded yet.')
    expect(card(el).querySelector('button')).toBeNull()
  })

  it('says when it could not be read, and tries again', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const list = vi
      .spyOn(api.patients, 'observations')
      .mockRejectedValueOnce(new ApiError({ type: 'about:blank', title: 'Service Unavailable', status: 503, code: 'x', detail: '' }))
      .mockResolvedValue(page(2, [reading()]))
    const el = await open()
    expect(card(el).textContent).toContain('The latest observation could not be loaded.')
    byText<HTMLButtonElement>(card(el), 'button', 'Try again')!.click()
    await settle()
    expect(list).toHaveBeenCalledTimes(2)
    expect(card(el).querySelector('[data-latest-value]')!.textContent).toBe('72 /min')
    expect(el.querySelector('#tab-observations [data-count]')!.textContent).toContain('2')
  })

  it('holds its place while it loads, and keeps in step with the first page of the tab', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    let answer: (p: Page<Observation>) => void = () => {}
    const list = vi.spyOn(api.patients, 'observations').mockReturnValueOnce(new Promise((r) => (answer = r)))
    const el = await open()
    expect(card(el).querySelector('[aria-busy="true"]')!.getAttribute('aria-label')).toBe('Loading latest observation')
    answer(page(1, [reading()]))
    await settle()
    expect(card(el).querySelector('[aria-busy]')).toBeNull()

    // A newer reading recorded since shows once the tab's first page arrives.
    list.mockResolvedValue(page(2, [reading({ id: '33333333-3333-4333-8333-333333333333', valueQuantity: { value: 80, unit: '/min' } }), reading()]))
    el.querySelector<HTMLButtonElement>('#tab-observations')!.click()
    await settle()
    expect(card(el).querySelector('[data-latest-value]')!.textContent).toBe('80 /min')
  })

  it('holds a placeholder for the card while the record loads', async () => {
    vi.spyOn(api.patients, 'get').mockReturnValue(new Promise(() => {}))
    vi.spyOn(api.patients, 'observations').mockReturnValue(new Promise(() => {}))
    const el = await open()
    expect(el.querySelector('[data-panel-skeleton="overview"] [data-latest-skeleton]')).not.toBeNull()
  })

  it('fits a narrow screen: a long title and value wrap rather than run past the card', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(
      page(1, [reading({ code: { text: 'Hemoglobin A1c/Hemoglobin.total in Blood by HPLC' }, valueQuantity: undefined, valueString: 'Specimen hemolyzed, repeat requested' })]),
    )
    const el = await open()
    const c = card(el)
    expect(c.querySelector('a.link')!.className.split(/\s+/)).toContain('break-words')
    expect(c.querySelector('[data-latest-value]')!.className.split(/\s+/)).toContain('break-words')
    // The overview's right column stacks the cards in one column.
    expect(c.parentElement!.className.split(/\s+/)).toEqual(expect.arrayContaining(['space-y-6', 'self-start']))
  })
})
