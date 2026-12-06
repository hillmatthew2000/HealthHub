import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { RouterView } from 'vue-router'
import { api } from '@/api'
import type { Patient, UserInfo } from '@/api/types'
import { resetUnsavedChanges } from '@/lib/unsavedChanges'
import { useAuthStore } from '@/stores/auth'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import ChangeEmailView from './ChangeEmailView.vue'
import ChangePasswordView from './ChangePasswordView.vue'
import LoginView from './LoginView.vue'
import PatientFormView from './PatientFormView.vue'
import UserCreateView from './UserCreateView.vue'
import UserEditView from './UserEditView.vue'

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

async function open(path: string, signedIn = true) {
  const Shell = { render: () => h(RouterView) }
  mounted = await mount(Shell, {}, {}, [
    { path: '/', component: { render: () => null } },
    { path: '/login', component: LoginView },
    { path: '/users', component: { render: () => null } },
    { path: '/users/new', component: UserCreateView },
    { path: '/users/:id', component: UserEditView, props: true },
    { path: '/patients/new', component: PatientFormView },
    { path: '/patients/:rest(.*)*', component: { render: () => null } },
    { path: '/profile', component: { render: () => null } },
    { path: '/profile/password', component: ChangePasswordView },
    { path: '/profile/email', component: ChangeEmailView },
  ])
  if (signedIn) useAuthStore().applySession({ token: 't', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), user: admin })
  await mounted.router.push(path)
  await settle()
  return mounted.el
}

const settle = async () => {
  await new Promise((r) => setTimeout(r, 0))
  await flush()
}

/** The control a visible label names, ignoring the required star. */
function field(el: HTMLElement, label: string): HTMLInputElement {
  const l = [...el.querySelectorAll('label')].find((x) => x.textContent!.replace('*', '').trim() === label)!
  return document.getElementById(l.htmlFor) as HTMLInputElement
}

/** Types a value as a user would: input events, no leaving the field. */
function type(input: HTMLInputElement, value: string): void {
  input.focus()
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

/** Leaves a field for another, as Tab would. */
async function leave(input: HTMLInputElement, to: Element | null = null): Promise<void> {
  input.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: to }))
  await flush()
}

const invalid = (input: HTMLInputElement) => input.getAttribute('aria-invalid') === 'true'

describe('checking fields when the user leaves them', () => {
  it('says nothing while typing, flags a bad address on leaving, and clears it as soon as it is fixed', async () => {
    const el = await open('/users/new')
    const email = field(el, 'Email')
    type(email, 'robin@')
    await flush()
    expect(invalid(email)).toBe(false)

    await leave(email)
    expect(invalid(email)).toBe(true)
    expect(el.textContent).toContain('Email must be a valid email address')

    // Still wrong while typing: the message stays put until the address is valid.
    type(email, 'robin@exam')
    await flush()
    expect(invalid(email)).toBe(true)
    type(email, 'robin@example.com')
    await flush()
    expect(invalid(email)).toBe(false)
  })

  it('does not flag empty required fields the user only tabbed through', async () => {
    const el = await open('/users/new')
    for (const label of ['First name', 'Last name', 'Email']) {
      const input = field(el, label)
      input.focus()
      await leave(input)
    }
    expect(el.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0)
    // Submit still checks everything.
    byText<HTMLButtonElement>(el, 'button', 'Create user')!.click()
    await settle()
    expect(el.querySelectorAll('[aria-invalid="true"]').length).toBeGreaterThanOrEqual(3)
  })

  it('treats moving to the password Show button as staying in the field', async () => {
    const el = await open('/users/new')
    const password = field(el, 'Initial password')
    type(password, 'short')
    const show = password.parentElement!.querySelector('button')!
    await leave(password, show)
    expect(invalid(password)).toBe(false)
    await leave(password)
    expect(invalid(password)).toBe(true)
  })

  it('clears "does not match" on Confirm once the password is changed to match it', async () => {
    const el = await open('/users/new')
    const password = field(el, 'Initial password')
    const confirm = field(el, 'Confirm password')
    type(password, 'correct horse battery')
    await leave(password)
    type(confirm, 'correct horse staple')
    await leave(confirm)
    expect(invalid(confirm)).toBe(true)
    type(password, 'correct horse staple')
    await leave(password)
    expect(invalid(password)).toBe(false)
    expect(invalid(confirm)).toBe(false)
  })

  it('checks the patient form the same way, on nested fields', async () => {
    const el = await open('/patients/new')
    const family = field(el, 'Family name')
    type(family, 'x'.repeat(5))
    type(family, '')
    await flush()
    expect(invalid(family)).toBe(false)
    await leave(family)
    expect(invalid(family)).toBe(true)
    type(family, 'Doe')
    await flush()
    expect(invalid(family)).toBe(false)
  })

  it('keeps a contact error with its row when a contact above it is removed', async () => {
    const el = await open('/patients/new')
    const add = byText<HTMLButtonElement>(el, 'button', 'Add contact')!
    add.click()
    await flush()
    add.click()
    await flush()
    const rank = (n: number) => document.getElementById([...el.querySelectorAll('label')].filter((l) => l.textContent!.trim() === 'Rank')[n]!.htmlFor) as HTMLInputElement
    type(rank(1), 'first')
    await flush()
    await leave(rank(1))
    expect(invalid(rank(0))).toBe(false)
    expect(invalid(rank(1))).toBe(true)

    el.querySelector<HTMLButtonElement>('[aria-label="Remove contact 1"]')!.click()
    await flush()
    expect(rank(0).value).toBe('first')
    expect(invalid(rank(0))).toBe(true)
  })

  it('checks the sign in email on leaving it', async () => {
    const el = await open('/login', false)
    const email = field(el, 'Email')
    type(email, 'avery')
    await flush()
    expect(invalid(email)).toBe(false)
    await leave(email)
    expect(invalid(email)).toBe(true)
  })

  it('checks a changed user address on leaving it, but never the address as loaded', async () => {
    vi.spyOn(api.users, 'get').mockResolvedValue({ ...admin, id: 'p2', email: 'parker@example.com' })
    const el = await open('/users/p2')
    const email = field(el, 'Email')
    email.focus()
    await leave(email)
    expect(invalid(email)).toBe(false)
    type(email, 'parker@')
    await leave(email)
    expect(invalid(email)).toBe(true)
  })
})

describe('required fields and saving', () => {
  it('explains the required marker on every form that uses it', async () => {
    for (const path of ['/users/new', '/profile/password', '/profile/email', '/patients/new']) {
      const el = await open(path)
      expect(el.querySelector('[aria-required="true"]'), path).not.toBeNull()
      expect(el.textContent, path).toContain('Fields marked * are required.')
      mounted!.unmount()
      mounted = undefined
    }
    vi.spyOn(api.users, 'get').mockResolvedValue({ ...admin, id: 'p2' })
    expect((await open('/users/p2')).textContent).toContain('Fields marked * are required.')
  })

  it('holds Cancel and shows a spinner on the save button while saving', async () => {
    vi.spyOn(api.patients, 'create').mockReturnValue(new Promise<Patient>(() => {}))
    const el = await open('/patients/new')
    type(field(el, 'Given names'), 'Jane')
    type(field(el, 'Family name'), 'Example')
    const gender = field(el, 'Gender') as unknown as HTMLSelectElement
    gender.value = 'female'
    gender.dispatchEvent(new Event('change'))
    await flush()
    const cancel = byText<HTMLAnchorElement>(el, 'a', 'Cancel')!
    expect(cancel.getAttribute('aria-disabled')).toBeNull()
    el.querySelector('form')!.requestSubmit()
    await settle()
    const save = el.querySelector<HTMLButtonElement>('form button[type="submit"]')!
    expect(save.disabled).toBe(true)
    expect(save.querySelector('svg.animate-spin')).not.toBeNull()
    // Creating, as Create user says, not Saving.
    expect(save.textContent!.trim()).toBe('Creating...')
    expect(cancel.getAttribute('aria-disabled')).toBe('true')
    expect(cancel.getAttribute('tabindex')).toBe('-1')
  })
})
