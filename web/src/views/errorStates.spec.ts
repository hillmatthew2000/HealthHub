import { afterEach, describe, expect, it, vi } from 'vitest'
import { h, reactive } from 'vue'
import { RouterView } from 'vue-router'
import { api, ApiError, NETWORK_ERROR } from '@/api'
import type { Patient, UserInfo } from '@/api/types'
import ProblemAlert from '@/components/ProblemAlert.vue'
import { isRetryable } from '@/lib/formErrors'
import { resetUnsavedChanges } from '@/lib/unsavedChanges'
import { useAuthStore } from '@/stores/auth'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import ObservationsView from './ObservationsView.vue'
import PatientFormView from './PatientFormView.vue'
import UserEditView from './UserEditView.vue'
import AuditView from './AuditView.vue'
import UsersView from './UsersView.vue'
import ForbiddenView from './ForbiddenView.vue'
import NotFoundView from './NotFoundView.vue'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  resetUnsavedChanges()
})

const problem = (status: number, title: string, detail: string) =>
  new ApiError({ type: 'about:blank', title, status, code: 'x', detail, requestId: 'req-9' })
const unavailable = problem(503, 'Service Unavailable', 'The service is temporarily unavailable.')
const missing = problem(404, 'Not Found', 'No such record.')

const admin: UserInfo = {
  id: 'a1',
  email: 'avery@example.com',
  firstName: 'Avery',
  lastName: 'Admin',
  roles: ['admin'],
  active: true,
  createdAt: '2026-09-01T00:00:00Z',
}
const parker: UserInfo = { ...admin, id: 'p2', email: 'parker@example.com', firstName: 'Parker', lastName: 'Practitioner', roles: ['practitioner'] }

async function open(path: string) {
  const Shell = { render: () => h(RouterView) }
  mounted = await mount(Shell, {}, {}, [
    { path: '/', component: { render: () => null } },
    { path: '/users', component: UsersView },
    { path: '/users/new', component: { render: () => null } },
    { path: '/users/:id', component: UserEditView, props: true },
    { path: '/observations', component: ObservationsView },
    { path: '/observations/new', component: { render: () => null } },
    { path: '/patients/:id/edit', component: PatientFormView, props: true },
    { path: '/patients/:id', component: { render: () => null } },
    { path: '/audit', component: AuditView },
  ])
  useAuthStore().applySession({ token: 't', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), user: admin })
  await mounted.router.push(path)
  await settle()
  return mounted.el
}

const settle = async () => {
  await new Promise((r) => setTimeout(r, 0))
  await flush()
}

describe('isRetryable', () => {
  it('offers another try for network, timeout, rate limit and server errors only', () => {
    expect(isRetryable(new ApiError({ type: 'about:blank', title: 'Network error', status: 0, code: NETWORK_ERROR }))).toBe(true)
    expect(isRetryable(problem(408, 'Request Timeout', ''))).toBe(true)
    expect(isRetryable(problem(429, 'Too Many Requests', ''))).toBe(true)
    expect(isRetryable(unavailable)).toBe(true)
    expect(isRetryable(new Error('boom'))).toBe(true)
    expect(isRetryable(missing)).toBe(false)
    expect(isRetryable(problem(403, 'Forbidden', ''))).toBe(false)
    expect(isRetryable(problem(422, 'Unprocessable Entity', ''))).toBe(false)
  })
})

describe('ProblemAlert', () => {
  it('leaves out Try again for a record that does not exist, and names it', async () => {
    const props = reactive<{ error: unknown; retry: () => void; notFound?: string }>({ error: missing, retry: vi.fn() })
    mounted = await mount(ProblemAlert, props)
    expect(byText(mounted.el, 'button', 'Try again')).toBeUndefined()
    expect(mounted.el.textContent).toContain('Not Found')

    props.notFound = 'Patient not found'
    await flush()
    expect(mounted.el.querySelector('[role="alert"] p')!.textContent).toBe('Patient not found')

    // The not found name is for 404s only.
    props.error = unavailable
    await flush()
    expect(mounted.el.querySelector('[role="alert"] p')!.textContent).toBe('Service Unavailable')
    expect(byText(mounted.el, 'button', 'Try again')).toBeDefined()
  })

  it('fills a card as a panel, with no boxed alert inside it', async () => {
    mounted = await mount(ProblemAlert, { error: unavailable, retry: vi.fn(), panel: true })
    const alert = mounted.el.querySelector<HTMLElement>('[role="alert"]')!
    expect(alert.className).not.toContain('border')
    expect(alert.className).not.toContain('rounded')
    expect(alert.querySelectorAll('[role="alert"]')).toHaveLength(0)
    expect(alert.textContent).toContain('Service Unavailable')
    expect(alert.textContent).toContain('req-9')
    expect(byText(alert, 'button', 'Try again')!.className).toContain('btn-secondary')
  })

  it('moves focus to the page heading when Try again is used from the keyboard', async () => {
    const title = document.createElement('h1')
    title.id = 'page-title'
    title.tabIndex = -1
    document.body.appendChild(title)
    const retry = vi.fn()
    mounted = await mount(ProblemAlert, { error: unavailable, retry, panel: true })
    const button = byText<HTMLButtonElement>(mounted.el, 'button', 'Try again')!
    button.focus()
    button.click()
    expect(retry).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(title)
    title.remove()
  })
})

describe('list error states', () => {
  it('shows the users list error as the card itself and loads the list on Try again', async () => {
    const list = vi
      .spyOn(api.users, 'list')
      .mockRejectedValueOnce(unavailable)
      .mockResolvedValue({ data: [admin, parker], page: 1, limit: 20, total: 2, totalPages: 1 })
    const el = await open('/users')
    const card = el.querySelector('.table-card')!
    const alert = card.querySelector('[role="alert"]')!
    // The panel is the card's only child: no padded wrapper around a boxed alert.
    expect(alert.parentElement).toBe(card)
    expect(card.querySelector('table')).toBeNull()

    byText<HTMLButtonElement>(alert, 'button', 'Try again')!.click()
    await settle()
    expect(list).toHaveBeenCalledTimes(2)
    expect(card.querySelector('[role="alert"]')).toBeNull()
    expect(byText(card, 'a.link', 'Parker Practitioner')).toBeDefined()
  })

  it('shows the observations list error the same way', async () => {
    vi.spyOn(api.observations, 'list').mockRejectedValue(unavailable)
    const el = await open('/observations')
    const card = el.querySelector('.table-card')!
    expect(card.querySelector('[role="alert"]')!.parentElement).toBe(card)
    expect(byText(card, 'button', 'Try again')).toBeDefined()
  })
})

describe('record load errors', () => {
  it('names a missing user and does not offer Try again', async () => {
    vi.spyOn(api.users, 'get').mockRejectedValue(missing)
    const el = await open('/users/nobody')
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('User not found')
    expect(byText(el, 'button', 'Try again')).toBeUndefined()
  })

  it('reloads a user after a server error', async () => {
    const get = vi.spyOn(api.users, 'get').mockRejectedValueOnce(unavailable).mockResolvedValue(parker)
    const el = await open('/users/p2')
    byText<HTMLButtonElement>(el, 'button', 'Try again')!.click()
    await settle()
    expect(get).toHaveBeenCalledTimes(2)
    expect(el.querySelector('h1')!.textContent).toContain('Parker Practitioner')
  })

  it('offers Try again on the patient edit page and drops the required fields note while it cannot load', async () => {
    const jane: Patient = {
      id: 'j1',
      active: true,
      name: [{ use: 'official', given: ['Jane'], family: 'Doe' }],
      gender: 'female',
      birthDate: '1984-03-12',
      createdAt: '2026-09-01T00:00:00Z',
      updatedAt: '2026-09-01T00:00:00Z',
    }
    const get = vi.spyOn(api.patients, 'get').mockRejectedValueOnce(unavailable).mockResolvedValue(jane)
    const el = await open('/patients/j1/edit')
    expect(el.textContent).not.toContain('Fields marked * are required.')
    byText<HTMLButtonElement>(el, 'button', 'Try again')!.click()
    await settle()
    expect(get).toHaveBeenCalledTimes(2)
    expect(el.querySelector('[role="alert"]')).toBeNull()
    expect(el.textContent).toContain('Fields marked * are required.')
    // The back link names the record it returns to, like the other back links.
    expect(el.querySelector('a.back-link')!.textContent!.trim()).toBe('Jane Doe')
    expect(el.querySelector('form')).not.toBeNull()
  })
})

describe('observation filters', () => {
  it('lays the filters out in rows of four on wide screens, with the actions closing the last row', async () => {
    vi.spyOn(api.observations, 'list').mockResolvedValue({ data: [], page: 1, limit: 20, total: 0, totalPages: 1 })
    const el = await open('/observations')
    const grid = el.querySelector('#observation-filters > .grid')!
    expect(grid.className).toContain('xl:grid-cols-4')
    expect(grid.className).not.toMatch(/grid-cols-6/)
    const labels = [...grid.querySelectorAll('label')].map((l) => l.textContent)
    expect(labels).toEqual(['Status', 'Category', 'Code', 'Patient ID', 'From', 'To'])
    expect(grid.lastElementChild!.querySelector('button[type="submit"]')!.textContent).toContain('Apply filters')
  })
})

describe('audit filters', () => {
  it('uses the observation filter grid: rows of three on wide screens, the actions closing the last row', async () => {
    vi.spyOn(api.users, 'list').mockResolvedValue({ data: [admin, parker], page: 1, limit: 100, total: 2, totalPages: 1 })
    vi.spyOn(api.audit, 'list').mockResolvedValue({ data: [], page: 1, limit: 50, total: 0, totalPages: 1 })
    const el = await open('/audit?resourceType=patient')
    const grid = el.querySelector('#audit-filters > .grid')!
    expect(grid.className).toContain('sm:grid-cols-2')
    expect(grid.className).toContain('xl:grid-cols-3')
    expect(grid.className).not.toMatch(/grid-cols-5/)
    const labels = [...grid.querySelectorAll('label')].map((l) => l.textContent)
    expect(labels).toEqual(['Actor', 'Resource type', 'Record ID', 'From', 'To'])
    const actions = grid.lastElementChild!
    expect(actions.classList).toContain('form-actions')
    expect([...actions.querySelectorAll('button')].map((b) => b.textContent!.trim())).toEqual(['Clear filters', 'Apply filters'])
    // Nothing sits outside the grid, so the actions line up with the inputs.
    expect(el.querySelector('#audit-filters')!.children).toHaveLength(1)
  })
})

describe('user record while it loads', () => {
  it('holds the status, name and email lines of the header so the form does not move', async () => {
    vi.spyOn(api.users, 'get').mockReturnValue(new Promise(() => {}))
    const el = await open('/users/p2')
    const header = el.querySelector('[data-header-skeleton]')!
    expect(header.firstElementChild!.children).toHaveLength(3)
    // No buttons on this page's header, so none are held.
    expect(header.children).toHaveLength(1)
  })
})

describe('not found and no access pages', () => {
  it.each([
    [NotFoundView, 'Page not found', 'Check the address'],
    [ForbiddenView, 'You do not have access to this page', 'ask an administrator'],
  ])('uses the visible title as the one page heading', async (view, title, hint) => {
    mounted = await mount(view)
    const headings = mounted.el.querySelectorAll('h1')
    expect(headings).toHaveLength(1)
    expect(headings[0]!.id).toBe('page-title')
    expect(headings[0]!.textContent!.trim()).toBe(title)
    expect(headings[0]!.className).not.toContain('sr-only')
    expect(mounted.el.textContent).toContain(hint)
    expect(byText<HTMLAnchorElement>(mounted.el, 'a', 'Go to dashboard')!.getAttribute('href')).toBe('/')
  })
})
