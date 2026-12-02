import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { RouterView } from 'vue-router'
import { api, ApiError } from '@/api'
import type { UserInfo } from '@/api/types'
import { noteAccountChange, takeAccountChange } from '@/lib/accountChange'
import { EMAIL_TAKEN, serverFieldErrors } from '@/lib/formErrors'
import { useAuthStore } from '@/stores/auth'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import ChangeEmailView from './ChangeEmailView.vue'
import ChangePasswordView from './ChangePasswordView.vue'
import ProfileView from './ProfileView.vue'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  takeAccountChange()
})

const me: UserInfo = {
  id: '00000901-0000-4000-8000-000000000901',
  email: 'avery@example.com',
  firstName: 'Avery',
  lastName: 'Admin',
  roles: ['admin'],
  active: true,
  createdAt: '2026-09-01T00:00:00Z',
  lastLoginAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
}

async function open(path: string) {
  const Shell = { render: () => h(RouterView) }
  mounted = await mount(Shell, {}, {}, [
    { path: '/', component: { render: () => null } },
    { path: '/profile', component: ProfileView },
    { path: '/profile/password', component: ChangePasswordView },
    { path: '/profile/email', component: ChangeEmailView },
  ])
  useAuthStore().applySession({ token: 't', expiresAt: new Date(Date.now() + 58 * 60_000).toISOString(), user: me })
  await mounted.router.push(path)
  await flush()
  return mounted.el
}

function fill(input: HTMLInputElement, value: string): void {
  input.value = value
  input.dispatchEvent(new Event('input'))
}

const settle = async () => {
  await new Promise((r) => setTimeout(r, 0))
  await flush()
}

function problem(status: number, detail: string, errors?: { field: string; message: string }[]) {
  return new ApiError({ type: 'about:blank', title: 'Error', status, detail, code: 'x', requestId: 'req-1', errors })
}

describe('serverFieldErrors', () => {
  it('uses the API field errors, and puts a taken email address on the email field', () => {
    expect(serverFieldErrors(problem(422, 'One or more fields are invalid.', [{ field: 'currentPassword', message: 'is incorrect' }]))).toEqual({
      currentPassword: 'is incorrect',
    })
    expect(serverFieldErrors(problem(409, 'An account with this email address already exists.'), 'newEmail')).toEqual({ newEmail: EMAIL_TAKEN })
    // Other conflicts are not about the address.
    expect(serverFieldErrors(problem(409, 'This change would leave no active administrator.'), 'email')).toEqual({})
    expect(serverFieldErrors(new Error('offline'), 'email')).toEqual({})
  })
})

describe('change password', () => {
  it('confirms a matching password as you type', async () => {
    const el = await open('/profile/password')
    const [, next, confirm] = el.querySelectorAll<HTMLInputElement>('input')
    fill(next!, 'correct horse battery')
    fill(confirm!, 'correct horse batter')
    await flush()
    expect(el.textContent).not.toContain('Matches the new password.')
    fill(confirm!, 'correct horse battery')
    await flush()
    expect(el.textContent).toContain('Matches the new password.')
  })

  it('marks a wrong current password by its label, focuses it, and clears the mark on edit', async () => {
    vi.spyOn(api.auth, 'changePassword').mockRejectedValue(
      problem(422, 'One or more fields are invalid.', [{ field: 'currentPassword', message: 'is incorrect' }]),
    )
    const el = await open('/profile/password')
    const [current, next, confirm] = el.querySelectorAll<HTMLInputElement>('input')
    fill(current!, 'not my password')
    fill(next!, 'correct horse battery')
    fill(confirm!, 'correct horse battery')
    byText<HTMLButtonElement>(el, 'button', 'Change password')!.click()
    await settle()
    const alert = el.querySelector('[role="alert"]')!
    expect(alert.textContent).toContain('Current password is incorrect')
    expect(alert.textContent).not.toContain('currentPassword')
    expect(current!.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(current)

    fill(current!, 'my password')
    await flush()
    expect(current!.getAttribute('aria-invalid')).not.toBe('true')
  })
})

describe('change email', () => {
  it('marks an address another account has on the new email field', async () => {
    vi.spyOn(api.auth, 'changeEmail').mockRejectedValue(problem(409, 'An account with this email address already exists.'))
    const el = await open('/profile/email')
    const [email, confirm, password] = el.querySelectorAll<HTMLInputElement>('input')
    fill(email!, 'parker@example.com')
    fill(confirm!, 'Parker@example.com')
    fill(password!, 'my passphrase')
    await flush()
    expect(el.textContent).toContain('Matches the new address.')
    byText<HTMLButtonElement>(el, 'button', 'Change email')!.click()
    await settle()
    expect(email!.getAttribute('aria-invalid')).toBe('true')
    expect(el.textContent).toContain(`New email ${EMAIL_TAKEN}`)
    expect(document.activeElement).toBe(email)
  })

  it('returns to the profile with the change marked', async () => {
    vi.spyOn(api.auth, 'changeEmail').mockResolvedValue({
      token: 't2',
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      user: { ...me, email: 'avery.a@example.com' },
    })
    vi.spyOn(api.auth, 'profile').mockResolvedValue({ ...me, email: 'avery.a@example.com' })
    const el = await open('/profile/email')
    const [email, confirm, password] = el.querySelectorAll<HTMLInputElement>('input')
    fill(email!, 'avery.a@example.com')
    fill(confirm!, 'avery.a@example.com')
    fill(password!, 'my passphrase')
    byText<HTMLButtonElement>(el, 'button', 'Change email')!.click()
    await settle()
    await settle()
    expect(mounted!.router.currentRoute.value.path).toBe('/profile')
    const row = byText<HTMLElement>(el, 'li', 'Email address')!
    expect(row.textContent).toContain('Changed just now')
    expect(row.textContent).toContain('avery.a@example.com')
    expect(byText<HTMLElement>(el, 'li', 'Password')!.textContent).not.toContain('Changed just now')
  })
})

describe('profile', () => {
  it('shows relative times, the session end and no change marks on a plain visit', async () => {
    vi.spyOn(api.auth, 'profile').mockResolvedValue(me)
    const el = await open('/profile')
    expect(el.textContent).toContain('2 hours ago')
    expect(byText<HTMLElement>(el, 'li', 'This session')!.textContent).toContain('Ends in 58 minutes')
    expect(el.textContent).not.toContain('Changed just now')
    expect(byText<HTMLAnchorElement>(el, 'a', 'Change password')!.getAttribute('href')).toBe('/profile/password')
  })

  it('marks a change only once', () => {
    noteAccountChange('password')
    expect(takeAccountChange()).toBe('password')
    expect(takeAccountChange()).toBeNull()
  })
})
