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

  it('marks the selected tab in Windows high contrast, where every underline is drawn', async () => {
    // The unselected tabs' transparent underline is drawn in the text colour
    // there, so the selected tab takes a thicker Highlight underline and the
    // others a thin one that merges with the line under the tabs.
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page(2))
    const el = await open()
    const check = () => {
      for (const t of el.querySelectorAll<HTMLButtonElement>('[role="tab"]')) {
        const cls = t.className.split(/\s+/)
        if (t.getAttribute('aria-selected') === 'true') {
          expect(cls).toEqual(expect.arrayContaining(['forced-colors:border-b-[3px]', 'forced-colors:border-b-[color:Highlight]']))
        } else {
          expect(cls).toContain('forced-colors:border-b')
          expect(t.className).not.toContain('Highlight')
        }
      }
    }
    check()
    tab(el).click()
    await settle()
    expect(tab(el).getAttribute('aria-selected')).toBe('true')
    check()
    // The observation count chip loses its fill, so it gets an outline.
    expect(tab(el).querySelector('[data-count]')!.className.split(/\s+/)).toEqual(
      expect.arrayContaining(['bg-slate-100', 'forced-colors:outline', 'forced-colors:-outline-offset-1']),
    )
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

describe('patient record observations page in the address', () => {
  const glucose: Observation = {
    id: '44444444-4444-4444-8444-444444444444',
    status: 'final',
    code: { text: 'Glucose' },
    subject: { reference: `Patient/${ID}` },
    effectiveDateTime: '2026-11-30T10:00:00Z',
    createdAt: '',
    updatedAt: '',
  }
  const pageOf = (n: number, limit = 20, total = 45): Page<Observation> => ({ data: [glucose], page: n, limit, total, totalPages: Math.ceil(total / limit) })
  const query = () => mounted!.router.currentRoute.value.query

  it('opens on the tab and page the address names, as after a reload', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const list = vi.spyOn(api.patients, 'observations').mockImplementation(async (_id, q) => pageOf(q?.page ?? 1, q?.limit ?? 20))
    await open()
    await mounted!.router.push(`/patients/${ID}?tab=observations&page=2&limit=10`)
    await settle()
    expect(tab(mounted!.el).getAttribute('aria-selected')).toBe('true')
    expect(list).toHaveBeenLastCalledWith(ID, { page: 2, limit: 10 })
  })

  it('records the tab, page and rows per page as they change, and drops them on the overview', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const list = vi.spyOn(api.patients, 'observations').mockImplementation(async (_id, q) => pageOf(q?.page ?? 1, q?.limit ?? 20))
    const el = await open()
    tab(el).click()
    await settle()
    expect(query()).toEqual({ tab: 'observations' })

    el.querySelector<HTMLButtonElement>('#panel-observations [aria-label="Next page"]')!.click()
    await settle()
    expect(query()).toEqual({ tab: 'observations', page: '2' })
    expect(list).toHaveBeenLastCalledWith(ID, { page: 2, limit: 20 })

    el.querySelector<HTMLButtonElement>('#tab-overview')!.click()
    await settle()
    expect(query()).toEqual({})
    // The page shown last comes back with the tab.
    tab(el).click()
    await settle()
    expect(query()).toEqual({ tab: 'observations', page: '2' })

    const rows = el.querySelector<HTMLSelectElement>('#panel-observations select')!
    rows.value = '50'
    rows.dispatchEvent(new Event('change'))
    await settle()
    expect(query()).toEqual({ tab: 'observations', limit: '50' })
    expect(list).toHaveBeenLastCalledWith(ID, { page: 1, limit: 50 })
  })

  it('returns to the same page on Back from another page', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const list = vi.spyOn(api.patients, 'observations').mockImplementation(async (_id, q) => pageOf(q?.page ?? 1, q?.limit ?? 20))
    const el = await open()
    tab(el).click()
    await settle()
    el.querySelector<HTMLButtonElement>('#panel-observations [aria-label="Next page"]')!.click()
    await settle()
    // Opening an observation leaves the record, and Back returns to it.
    await mounted!.router.push('/observations/44444444-4444-4444-8444-444444444444')
    await settle()
    mounted!.router.back()
    await new Promise((r) => setTimeout(r, 20))
    await settle()
    expect(mounted!.router.currentRoute.value.fullPath).toBe(`/patients/${ID}?tab=observations&page=2`)
    expect(tab(mounted!.el).getAttribute('aria-selected')).toBe('true')
    expect(list).toHaveBeenLastCalledWith(ID, { page: 2, limit: 20 })
  })

  it('opens on the overview for an address with an unknown tab or a bad page', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const list = vi.spyOn(api.patients, 'observations').mockImplementation(async (_id, q) => pageOf(q?.page ?? 1, q?.limit ?? 20))
    const el = await open()
    await mounted!.router.push(`/patients/${ID}?tab=notes&page=2`)
    await settle()
    expect(tab(el).getAttribute('aria-selected')).toBe('false')
    expect(list).toHaveBeenCalledTimes(1)
    await mounted!.router.push(`/patients/${ID}?tab=observations&page=0&limit=9999`)
    await settle()
    expect(list).toHaveBeenLastCalledWith(ID, { page: 1, limit: 20 })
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

  it('holds the overview cards on the overview, and the observations table on that tab', async () => {
    vi.spyOn(api.patients, 'get').mockReturnValue(new Promise(() => {}))
    vi.spyOn(api.patients, 'observations').mockReturnValue(new Promise(() => {}))
    let el = await open()
    expect(el.querySelector('[data-panel-skeleton="overview"]')).not.toBeNull()
    expect(el.querySelector('[data-panel-skeleton="observations"]')).toBeNull()
    mounted!.unmount()

    el = await open(['admin'], `/patients/${ID}?tab=observations`)
    expect(el.querySelector('[data-panel-skeleton="overview"]')).toBeNull()
    const table = el.querySelector<HTMLElement>('[data-panel-skeleton="observations"]')!
    // The same columns as the loaded tab, with placeholder rows, hidden
    // from screen readers, which hear "Loading patient" instead.
    expect([...table.querySelectorAll('th')].map((t) => t.textContent!.trim())).toEqual(['Observation', 'Value', 'Category', 'Effective', 'Status'])
    expect(table.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(0)
    expect(table.getAttribute('aria-hidden')).toBe('true')
    expect(table.closest('[aria-busy="true"]')!.getAttribute('aria-label')).toBe('Loading patient')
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

describe('patient record card', () => {
  it('shows when the record was created as it shows the last update: how long ago, then the date and time', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue({ ...jane, createdAt: '2026-10-27T22:59:00Z', updatedAt: '2026-12-01T18:59:00Z' })
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page(0))
    const el = await open()
    const card = el.querySelector('#record-title')!.closest('section')!
    const value = (term: string) => [...card.querySelectorAll('dt')].find((d) => d.textContent!.trim() === term)!.nextElementSibling!
    for (const [term, iso] of [['Created', '2026-10-27T22:59:00Z'], ['Last updated', '2026-12-01T18:59:00Z']] as const) {
      const time = value(term).querySelector('time')!
      expect(time.getAttribute('datetime'), term).toBe(iso)
      expect(time.children, term).toHaveLength(2)
      expect(time.lastElementChild!.className, term).toContain('text-muted block text-xs')
    }
  })

  it('keeps the patient ID on one line in a chip that cuts it short only on screen', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page(0))
    const el = await open()
    const card = el.querySelector('#record-title')!.closest('section')!
    const id = card.querySelector('[data-record-id]')!
    const chip = id.querySelector('span')!
    expect(chip.textContent).toBe(jane.id)
    expect(chip.title).toBe(jane.id)
    expect(chip.className.split(/\s+/)).toContain('truncate')
    expect(id.querySelector('button')!.getAttribute('aria-label')).toBe('Copy patient ID')
  })
})
