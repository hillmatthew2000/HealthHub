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
import ObservationFormView from './ObservationFormView.vue'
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
const parker: UserInfo = {
  id: 'p2',
  email: 'parker@example.com',
  firstName: 'Parker',
  lastName: 'Practitioner',
  roles: ['practitioner'],
  active: true,
  createdAt: '2026-09-01T00:00:00Z',
}

const settle = async () => {
  await new Promise((r) => setTimeout(r, 0))
  await flush()
}

async function open(path: string) {
  const Shell = { render: () => h(RouterView) }
  mounted = await mount(Shell, {}, {}, [
    { path: '/', component: { render: () => null } },
    { path: '/profile', component: { render: () => null } },
    { path: '/profile/email', component: ChangeEmailView },
    { path: '/profile/password', component: ChangePasswordView },
    { path: '/users', component: { render: () => null } },
    { path: '/users/new', component: UserCreateView },
    { path: '/users/:id', component: UserEditView, props: true },
    { path: '/patients/new', component: PatientFormView },
    { path: '/observations/new', component: ObservationFormView },
    { path: '/:rest(.*)*', component: { render: () => null } },
  ])
  useAuthStore().applySession({ token: 't', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), user: admin })
  await mounted.router.push(path)
  await settle()
  return mounted.el
}

describe('required field legend', () => {
  it('opens every form, above the first field, with the asterisk in the same red as the field markers', async () => {
    vi.spyOn(api.users, 'get').mockResolvedValue(parker)
    vi.spyOn(api.patients, 'list').mockResolvedValue({ data: [] as Patient[], page: 1, limit: 100, total: 0, totalPages: 1 })
    for (const path of ['/users/new', '/users/p2', '/profile/password', '/profile/email', '/patients/new', '/observations/new']) {
      const el = await open(path)
      const legends = el.querySelectorAll('[data-required-legend]')
      expect(legends, path).toHaveLength(1)
      const legend = legends[0]!
      expect(legend.textContent!.replace(/\s+/g, ' ').trim(), path).toBe('Fields marked * are required.')
      expect(legend.closest('form'), path).not.toBeNull()
      // Before every field in the form.
      const first = el.querySelector('form input, form select, form textarea')!
      expect(legend.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING, path).toBeTruthy()
      // A gap stays between it and the first card. space-y sets its margin
      // with no specificity, so a negative margin here won outright and
      // pulled the card up over the legend.
      expect(legend.className.split(/\s+/).filter((c) => /^-m[by]?-/.test(c)), path).toEqual([])
      // No longer repeated in the page header.
      expect(el.querySelector('header')!.textContent, path).not.toContain('Fields marked')
      const star = legend.querySelector('span')!
      const marker = el.querySelector('label span[aria-hidden="true"]')!
      for (const cls of ['text-red-600', 'dark:text-red-400']) {
        expect(star.className.split(/\s+/), path).toContain(cls)
        expect(marker.className.split(/\s+/), path).toContain(cls)
      }
      mounted!.unmount()
      mounted = undefined
    }
  })
})

describe('user edit after saving', () => {
  it('says the changes were saved and puts focus there, as the button that had it is now disabled', async () => {
    vi.spyOn(api.users, 'get').mockResolvedValue(parker)
    const update = vi.spyOn(api.users, 'update').mockResolvedValue({ user: { ...parker, roles: ['practitioner', 'nurse'] } })
    const el = await open('/users/p2')
    const nurse = [...el.querySelectorAll<HTMLInputElement>('fieldset input[type="checkbox"]')][2]!
    nurse.click()
    await flush()
    expect(el.textContent).toContain('You have unsaved changes.')
    const save = byText<HTMLButtonElement>(el, 'button', 'Save changes')!
    save.focus()
    save.click()
    await settle()
    expect(update).toHaveBeenCalledWith('p2', { roles: ['practitioner', 'nurse'] })
    expect(save.disabled).toBe(true)
    const note = el.querySelector<HTMLElement>('[data-saved]')!
    expect(note.textContent!.trim()).toBe('Changes saved.')
    expect(note.getAttribute('tabindex')).toBe('-1')
    expect(document.activeElement).toBe(note)

    // A further change replaces the note with the unsaved one.
    nurse.click()
    await flush()
    expect(el.querySelector('[data-saved]')).toBeNull()
    expect(el.textContent).toContain('You have unsaved changes.')
  })

  it('puts focus on the first field after Reset, which is then disabled', async () => {
    vi.spyOn(api.users, 'get').mockResolvedValue(parker)
    const el = await open('/users/p2')
    const nurse = [...el.querySelectorAll<HTMLInputElement>('fieldset input[type="checkbox"]')][2]!
    nurse.click()
    await flush()
    const reset = byText<HTMLButtonElement>(el, 'button', 'Reset')!
    reset.focus()
    reset.click()
    await settle()
    expect(reset.disabled).toBe(true)
    expect(nurse.checked).toBe(false)
    expect(document.activeElement).toBe(el.querySelector('form input[type="email"]'))
    expect(el.querySelector('[data-saved]')).toBeNull()
  })
})
