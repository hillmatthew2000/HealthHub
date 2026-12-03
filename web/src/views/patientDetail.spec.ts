import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { RouterView } from 'vue-router'
import { api, ApiError } from '@/api'
import type { Observation, Page, Patient, UserInfo } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { flush, mount, type Mounted } from '@/test/mount'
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
const page = (total: number, data: Observation[] = []): Page<Observation> => ({ data, page: 1, limit: 20, total, totalPages: Math.ceil(total / 20) })

const settle = async () => {
  await new Promise((r) => setTimeout(r, 0))
  await flush()
}

async function open(roles: UserInfo['roles'] = ['admin']) {
  const Shell = { render: () => h(RouterView) }
  mounted = await mount(Shell, {}, {}, [
    { path: '/', component: { render: () => null } },
    { path: '/patients/:id', component: PatientDetailView, props: true },
    { path: '/:rest(.*)*', component: { render: () => null } },
  ])
  useAuthStore().applySession({ token: 't', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), user: user(roles) })
  await mounted.router.push(`/patients/${ID}`)
  await settle()
  return mounted.el
}

const tab = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('#tab-observations')!

describe('patient record tabs', () => {
  it('counts observations with a one item page before the tab is opened', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const list = vi.spyOn(api.patients, 'observations').mockResolvedValue(page(7))
    const el = await open()
    expect(list).toHaveBeenCalledTimes(1)
    expect(list).toHaveBeenCalledWith(ID, { limit: 1 })
    expect(tab(el).getAttribute('aria-selected')).toBe('false')
    expect(tab(el).querySelector('[data-count]')!.textContent).toBe(' (7)')
    // Screen readers hear "Observations (7)" rather than "Observations7".
    expect(tab(el).textContent!.trim()).toBe('Observations (7)')
  })

  it('keeps the count in step with the list once the tab is opened', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const list = vi.spyOn(api.patients, 'observations').mockResolvedValueOnce(page(7)).mockResolvedValue(page(8))
    const el = await open()
    tab(el).click()
    await settle()
    expect(list).toHaveBeenLastCalledWith(ID, { page: 1, limit: 20 })
    expect(tab(el).querySelector('[data-count]')!.textContent).toContain('8')
  })

  it('leaves the count off when it cannot be read', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockRejectedValue(
      new ApiError({ type: 'about:blank', title: 'Service Unavailable', status: 503, code: 'x', detail: '' }),
    )
    const el = await open()
    expect(tab(el).textContent!.trim()).toBe('Observations')
    expect(tab(el).querySelector('.skeleton')).toBeNull()
  })

  it('holds the space for the count while it loads, so the tab does not jump', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    let answer: (p: Page<Observation>) => void = () => {}
    vi.spyOn(api.patients, 'observations').mockReturnValue(new Promise((r) => (answer = r)))
    const el = await open()
    const placeholder = tab(el).querySelector('.skeleton')!
    expect(placeholder.getAttribute('aria-hidden')).toBe('true')
    expect(tab(el).textContent!.trim()).toBe('Observations')
    answer(page(3))
    await settle()
    expect(tab(el).querySelector('.skeleton')).toBeNull()
    expect(tab(el).textContent!.trim()).toBe('Observations (3)')
  })
})

describe('patient record while it loads', () => {
  it('holds the header buttons and tabs this role will see, so nothing moves when it arrives', async () => {
    vi.spyOn(api.patients, 'get').mockReturnValue(new Promise(() => {}))
    vi.spyOn(api.patients, 'observations').mockReturnValue(new Promise(() => {}))
    const el = await open()
    const header = el.querySelector('[data-header-skeleton]')!
    // New observation ("New" on phones), Edit, Print (not on phones) and Delete for an administrator.
    expect([...header.lastElementChild!.children].map((b) => b.className.replace('skeleton h-10 rounded-lg ', ''))).toEqual([
      'w-20 sm:w-40',
      'w-20',
      'w-21 max-sm:hidden',
      'w-24',
    ])
    const tabs = el.querySelector('[data-tabs-skeleton]')!
    expect(tabs.children).toHaveLength(2)
    expect([...tabs.children].every((t) => t.className.includes('min-h-11'))).toBe(true)
  })

  it('holds only the Print button for a role that cannot change patients', async () => {
    vi.spyOn(api.patients, 'get').mockReturnValue(new Promise(() => {}))
    vi.spyOn(api.patients, 'observations').mockReturnValue(new Promise(() => {}))
    const el = await open(['nurse'])
    const header = el.querySelector('[data-header-skeleton]')!
    expect(header.lastElementChild!.children).toHaveLength(1)
  })
})

describe('patient record header', () => {
  it('labels the primary button "New observation", shortened to "New" on phones but not for screen readers', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page(0))
    const el = await open()
    const link = [...el.querySelectorAll<HTMLAnchorElement>('header a')].find((a) => a.textContent!.includes('New'))!
    expect(link.textContent!.replace(/\s+/g, ' ').trim()).toBe('New observation')
    // One span for the label, so the button's gap does not open up between the words.
    expect(link.querySelector('span > span')!.className).toBe('max-sm:sr-only')
  })
})
