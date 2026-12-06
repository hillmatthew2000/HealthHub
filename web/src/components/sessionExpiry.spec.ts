import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { RouterView } from 'vue-router'
import { api } from '@/api'
import type { AuthResponse } from '@/api/types'
import { IDLE_LIMIT_MS, SESSION_KEY, useAuthStore } from '@/stores/auth'
import { formatCountdown } from '@/lib/sessionExpiry'
import { formatTime } from '@/lib/format'
import { useToastStore } from '@/stores/toast'
import { leavePromptOpen, resetUnsavedChanges, resolveLeave, useUnsavedChanges } from '@/lib/unsavedChanges'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import SessionExpiryDialog from './SessionExpiryDialog.vue'
import UnsavedChangesDialog from './UnsavedChangesDialog.vue'

const user: AuthResponse['user'] = {
  id: 'u1',
  email: 'a@example.com',
  firstName: 'Avery',
  lastName: 'Admin',
  roles: ['admin'],
  active: true,
  createdAt: '',
}

function session(token: string, ttlMs: number): AuthResponse {
  return { token, expiresAt: new Date(Date.now() + ttlMs).toISOString(), user }
}

const dirty = ref(false)
const Form = defineComponent({
  setup() {
    useUnsavedChanges(() => dirty.value)
    return () => h('form', 'A form')
  },
})

let mounted: Mounted | undefined

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false
  }
})

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date('2026-12-01T12:00:00Z'))
  dirty.value = false
  document.title = 'Patients · HealthHub'
  const Shell = { render: () => [h(RouterView), h(UnsavedChangesDialog), h(SessionExpiryDialog)] }
  mounted = await mount(Shell, {}, {}, [{ path: '/:rest(.*)*', component: Form }])
  const auth = useAuthStore()
  auth.applySession(session('t1', 3 * 60_000))
  // The user walked away, so the scheduled refresh is skipped.
  auth.lastActivity = Date.now() - IDLE_LIMIT_MS - 1
  await flush()
})

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  resetUnsavedChanges()
  sessionStorage.clear()
  vi.useRealTimers()
})

function dialog(): HTMLDialogElement {
  return mounted!.el.querySelector<HTMLDialogElement>('dialog[role="alertdialog"]')!
}

async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
  await flush()
}

describe('session expiry warning', () => {
  it('warns two minutes before the session ends, with a countdown', async () => {
    await advance(50_000)
    expect(dialog().open).toBe(false)
    expect(document.title).toBe('Patients · HealthHub')

    await advance(11_000)
    expect(dialog().open).toBe(true)
    expect(dialog().getAttribute('aria-labelledby')).toBeTruthy()
    const text = dialog().textContent!.replace(/\s+/g, ' ')
    expect(text).toContain('Your session is about to end')
    expect(text).toContain('1:59')
    expect(text).toContain('about 2 minutes')
    expect(text).not.toContain('have not been saved')
    expect(document.title).toBe('Signing out soon · Patients · HealthHub')

    await advance(5_000)
    expect(dialog().textContent).toContain('1:54')
  })

  it('puts the icon above the title on phones, so the title keeps the full width, and beside it from sm', async () => {
    await advance(61_000)
    const body = dialog().querySelector('[data-dialog-body]')!
    expect(body.className.split(/\s+/)).toEqual(expect.arrayContaining(['flex-col', 'sm:flex-row']))
    expect(body.firstElementChild!.getAttribute('aria-hidden')).toBe('true')
    expect(body.querySelector('h2')!.textContent).toBe('Your session is about to end')
  })

  it('stays signed in with a refresh, then closes', async () => {
    const refresh = vi.spyOn(api.auth, 'refresh').mockResolvedValue(session('t2', 60 * 60_000))
    await advance(61_000)
    byText<HTMLButtonElement>(dialog(), 'button', 'Stay signed in')!.click()
    await advance(0)
    expect(refresh).toHaveBeenCalledOnce()
    expect(useAuthStore().token).toBe('t2')
    expect(dialog().open).toBe(false)
    expect(document.title).toBe('Patients · HealthHub')
    // A notice confirms it, with the new end time.
    const toasts = useToastStore().toasts
    const notice = toasts[toasts.length - 1]!
    expect(notice.kind).toBe('success')
    expect(notice.message).toBe(`You are still signed in. Your session now runs until ${formatTime(useAuthStore().expiresAt!)} and renews while you are active.`)
  })

  it('says what it is doing while it renews the session', async () => {
    vi.spyOn(api.auth, 'refresh').mockReturnValue(new Promise<AuthResponse>(() => {}))
    await advance(61_000)
    byText<HTMLButtonElement>(dialog(), 'button', 'Stay signed in')!.click()
    await advance(0)
    const stay = byText<HTMLButtonElement>(dialog(), 'button', 'Renewing session...')!
    expect(stay.disabled).toBe(true)
    expect(stay.textContent!.trim()).toBe('Renewing session...')
    expect(dialog().textContent).not.toContain('Working...')
  })

  it('treats Escape as staying signed in', async () => {
    const refresh = vi.spyOn(api.auth, 'refresh').mockResolvedValue(session('t2', 60 * 60_000))
    await advance(61_000)
    const cancel = new Event('cancel', { cancelable: true })
    dialog().dispatchEvent(cancel)
    await advance(0)
    expect(cancel.defaultPrevented).toBe(true)
    expect(refresh).toHaveBeenCalledOnce()
    expect(useAuthStore().token).toBe('t2')
  })

  it('shows why when staying signed in fails, and keeps the dialog open', async () => {
    vi.spyOn(api.auth, 'refresh').mockRejectedValue(new Error('Network error'))
    await advance(61_000)
    byText<HTMLButtonElement>(dialog(), 'button', 'Stay signed in')!.click()
    await advance(0)
    expect(dialog().open).toBe(true)
    expect(dialog().textContent).toContain('Could not keep you signed in')
    expect(useToastStore().toasts).toHaveLength(0)
  })

  it('mentions unsaved changes and asks before a sign out discards them', async () => {
    dirty.value = true
    await advance(61_000)
    expect(dialog().textContent).toContain('Changes on this page have not been saved yet.')

    byText<HTMLButtonElement>(dialog(), 'button', 'Sign out')!.click()
    await flush()
    expect(leavePromptOpen.value).toBe(true)
    expect(dialog().open).toBe(false)

    // Keep editing: the warning comes back, still signed in.
    resolveLeave(false)
    await flush()
    expect(useAuthStore().token).toBe('t1')
    expect(dialog().open).toBe(true)

    byText<HTMLButtonElement>(dialog(), 'button', 'Sign out')!.click()
    await flush()
    resolveLeave(true)
    await flush()
    expect(useAuthStore().token).toBeNull()
    expect(useAuthStore().logoutReason).toBe('manual')
  })

  it('opens straight away when the page loads in the last two minutes', async () => {
    mounted!.unmount()
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ token: 't1', expiresAt: Date.now() + 90_000, user }))
    const Shell = {
      setup() {
        useAuthStore().restore()
        return () => h(SessionExpiryDialog)
      },
    }
    mounted = await mount(Shell)
    await flush()
    expect(dialog().open).toBe(true)
    expect(dialog().textContent).toContain('1:30')
    expect(document.title).toBe('Signing out soon · Patients · HealthHub')
  })

  it('closes when the session runs out, which signs out for inactivity', async () => {
    await advance(61_000)
    expect(dialog().open).toBe(true)
    await advance(120_000)
    expect(dialog().open).toBe(false)
    expect(useAuthStore().token).toBeNull()
    expect(useAuthStore().logoutReason).toBe('idle')
  })
})

describe('formatCountdown', () => {
  it('shows minutes and zero padded seconds', () => {
    expect(formatCountdown(119)).toBe('1:59')
    expect(formatCountdown(5)).toBe('0:05')
    expect(formatCountdown(-3)).toBe('0:00')
  })
})
