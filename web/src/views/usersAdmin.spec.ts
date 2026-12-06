import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { RouterView } from 'vue-router'
import { api, ApiError } from '@/api'
import type { UserInfo } from '@/api/types'
import { formatDateTime } from '@/lib/format'
import { resetUnsavedChanges } from '@/lib/unsavedChanges'
import { useAuthStore } from '@/stores/auth'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import UserEditView from './UserEditView.vue'
import UsersView from './UsersView.vue'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  resetUnsavedChanges()
})

const admin: UserInfo = {
  id: 'a1',
  email: 'avery@example.com',
  firstName: 'Avery',
  lastName: 'Admin',
  roles: ['admin'],
  active: true,
  createdAt: '2026-09-01T00:00:00Z',
}
const parker: UserInfo = {
  id: 'p2',
  email: 'parker@example.com',
  firstName: 'Parker',
  lastName: 'Practitioner',
  roles: ['practitioner'],
  active: true,
  createdAt: '2026-09-01T00:00:00Z',
  lastLoginAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
}

async function open(path: string) {
  const Shell = { render: () => h(RouterView) }
  mounted = await mount(Shell, {}, {}, [
    { path: '/', component: { render: () => null } },
    { path: '/users', component: UsersView },
    { path: '/users/new', component: { render: () => null } },
    { path: '/users/:id', component: UserEditView, props: true },
  ])
  useAuthStore().applySession({ token: 't', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), user: admin })
  await mounted.router.push(path)
  await flush()
  return mounted.el
}

const settle = async () => {
  await new Promise((r) => setTimeout(r, 0))
  await flush()
}

describe('users list', () => {
  it('links each name to its edit page and shows the last sign in on every screen size', async () => {
    vi.spyOn(api.users, 'list').mockResolvedValue({ data: [admin, parker], page: 1, limit: 20, total: 2, totalPages: 1 })
    const el = await open('/users')
    expect(byText<HTMLAnchorElement>(el, 'a.link', 'Parker Practitioner')!.getAttribute('href')).toBe('/users/p2')
    const lastSignIn = el.querySelectorAll('td[data-label="Last sign in"]')
    expect(lastSignIn[1]!.className).not.toContain('hidden')
    expect(lastSignIn[1]!.textContent).toContain('3 hours ago')
    expect(lastSignIn[0]!.textContent).toContain('Never')
  })

  it('shows the exact last sign in time as a muted line from xl, where the table has room, and reads it once', async () => {
    vi.spyOn(api.users, 'list').mockResolvedValue({ data: [admin, parker], page: 1, limit: 20, total: 2, totalPages: 1 })
    const el = await open('/users')
    const cell = el.querySelectorAll('td[data-label="Last sign in"]')[1]!
    const exact = formatDateTime(parker.lastLoginAt)
    const line = cell.querySelector('[data-absolute]')!
    expect(line.textContent).toBe(exact)
    // Hidden below xl: at 1024 pixels it made the table wider than its card.
    const cls = line.className.split(/\s+/)
    expect(cls).toEqual(expect.arrayContaining(['hidden', 'xl:block', 'text-muted', 'text-xs', 'print:hidden']))
    expect(cls).not.toContain('lg:block')
    // Screen readers hear the exact time once at every width, from the
    // sr-only text; the visible line is hidden from them.
    expect(line.getAttribute('aria-hidden')).toBe('true')
    expect(cell.querySelector('.sr-only')!.textContent).toBe(`, ${exact}`)
    expect(cell.querySelector('time')!.getAttribute('title')).toBe(exact)
    // Never signed in has no time to show.
    expect(el.querySelectorAll('td[data-label="Last sign in"]')[0]!.querySelector('[data-absolute]')).toBeNull()
  })
})

describe('user edit', () => {
  it('warns before an email change signs the user out, and undoes it', async () => {
    vi.spyOn(api.users, 'get').mockResolvedValue(parker)
    const el = await open('/users/p2')
    expect(el.querySelector('h1')!.textContent).toContain('Parker Practitioner')
    const input = el.querySelector<HTMLInputElement>('input[type="email"]')!
    expect(el.textContent).toContain('Changing the address signs the user out of every session.')

    input.value = 'parker.p@example.com'
    input.dispatchEvent(new Event('input'))
    await flush()
    expect(el.textContent).toContain('Saving signs Parker Practitioner out of every session.')
    expect(el.textContent).toContain('Was parker@example.com')

    byText<HTMLButtonElement>(el, 'button', 'Undo')!.click()
    await flush()
    expect(input.value).toBe('parker@example.com')
    expect(el.textContent).not.toContain('Saving signs')
  })

  it('marks an address another account has on the email field', async () => {
    vi.spyOn(api.users, 'get').mockResolvedValue(parker)
    vi.spyOn(api.users, 'update').mockRejectedValue(
      new ApiError({ type: 'about:blank', title: 'Conflict', status: 409, code: 'conflict', detail: 'An account with this email address already exists.' }),
    )
    const el = await open('/users/p2')
    const input = el.querySelector<HTMLInputElement>('input[type="email"]')!
    input.value = 'avery@example.com'
    input.dispatchEvent(new Event('input'))
    await flush()
    byText<HTMLButtonElement>(el, 'button', 'Save changes')!.click()
    await settle()
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(el.textContent).toContain('Email is already used by another account')
    expect(document.activeElement).toBe(input)

    input.value = 'avery2@example.com'
    input.dispatchEvent(new Event('input'))
    await flush()
    expect(input.getAttribute('aria-invalid')).not.toBe('true')
  })

  it('keeps a conflict that is not about the address in the summary only', async () => {
    vi.spyOn(api.users, 'get').mockResolvedValue(parker)
    vi.spyOn(api.users, 'update').mockRejectedValue(
      new ApiError({ type: 'about:blank', title: 'Conflict', status: 409, code: 'conflict', detail: 'This change would leave no active administrator.' }),
    )
    const el = await open('/users/p2')
    el.querySelector<HTMLInputElement>('#user-active')!.click()
    await flush()
    byText<HTMLButtonElement>(el, 'button', 'Save changes')!.click()
    await settle()
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('This change would leave no active administrator.')
    expect(el.querySelector('[aria-invalid="true"]')).toBeNull()
  })
})
