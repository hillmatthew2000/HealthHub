import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, reactive, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { api, ApiError } from '@/api'
import { resetHealth, useHealth } from '@/lib/health'
import { MAX_TOASTS, useToastStore } from '@/stores/toast'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import AppLayout from '@/layouts/AppLayout.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import CopyButton from './CopyButton.vue'
import EmptyState from './EmptyState.vue'
import FormField from './FormField.vue'
import PageHeaderSkeleton from './PageHeaderSkeleton.vue'
import PaginationBar from './PaginationBar.vue'
import PasswordInput from './PasswordInput.vue'
import ProblemAlert from './ProblemAlert.vue'
import RoleBadges from './RoleBadges.vue'
import TableSkeleton from './TableSkeleton.vue'
import ToastHost from './ToastHost.vue'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
  resetHealth()
  document.documentElement.className = ''
})

describe('PaginationBar', () => {
  it('summarises the range and emits page and size changes', async () => {
    const onPage = vi.fn()
    const onLimit = vi.fn()
    mounted = await mount(PaginationBar, { page: 2, limit: 20, total: 45, totalPages: 3, 'onUpdate:page': onPage, 'onUpdate:limit': onLimit })
    const text = mounted.el.textContent?.replace(/\s+/g, ' ')
    expect(text).toContain('Showing 21 to 40 of 45')
    expect(text).toContain('Page 2 of 3')

    mounted.el.querySelector<HTMLButtonElement>('[aria-label="Next page"]')!.click()
    expect(onPage).toHaveBeenCalledWith(3)
    mounted.el.querySelector<HTMLButtonElement>('[aria-label="Previous page"]')!.click()
    expect(onPage).toHaveBeenCalledWith(1)

    const select = mounted.el.querySelector('select')!
    expect(mounted.el.querySelector(`label[for="${select.id}"]`)?.textContent).toBe('Rows per page')
    select.value = '50'
    select.dispatchEvent(new Event('change'))
    expect(onLimit).toHaveBeenCalledWith(50)
  })

  it('disables the buttons at either end', async () => {
    mounted = await mount(PaginationBar, { page: 1, limit: 20, total: 5, totalPages: 1 })
    expect(mounted.el.querySelector<HTMLButtonElement>('[aria-label="Previous page"]')!.disabled).toBe(true)
    expect(mounted.el.querySelector<HTMLButtonElement>('[aria-label="Next page"]')!.disabled).toBe(true)
  })
})

describe('ProblemAlert', () => {
  const problem = new ApiError({ type: 'about:blank', title: 'Not Found', status: 404, code: 'not_found', detail: 'No such patient.', requestId: 'req-1' })

  it('shows the detail and request ID, and a retry button only when asked', async () => {
    // A server error: trying again could help, so a retry is offered when asked.
    const unavailable = new ApiError({ ...problem.problem, title: 'Service Unavailable', status: 503, code: 'unavailable' })
    const props = reactive<{ error: unknown; retry?: () => void }>({ error: unavailable })
    mounted = await mount(ProblemAlert, props)
    const alert = mounted.el.querySelector('[role="alert"]')!
    expect(alert.textContent).toContain('No such patient.')
    expect(alert.textContent).toContain('req-1')
    expect(byText(alert, 'button', 'Try again')).toBeUndefined()

    props.retry = vi.fn()
    await flush()
    byText(mounted.el, 'button', 'Try again')!.click()
    expect(props.retry).toHaveBeenCalledOnce()
  })

  it('renders nothing without an error', async () => {
    mounted = await mount(ProblemAlert, { error: null })
    expect(mounted.el.querySelector('[role="alert"]')).toBeNull()
  })
})

describe('FormField', () => {
  it('describes the control by the hint, or by the error that replaces it', async () => {
    const props = reactive<{ label: string; hint: string; error?: string; required: boolean }>({ label: 'Email', hint: 'Work address.', required: true })
    mounted = await mount(FormField, props, { default: ({ attrs }: { attrs: Record<string, unknown> }) => h('input', attrs) })
    const input = mounted.el.querySelector('input')!
    expect(input.getAttribute('aria-invalid')).toBeNull()
    expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toBe('Work address.')

    // The hint is not rendered while the error shows, so only the error's
    // ID is referenced: every ID in aria-describedby must exist.
    props.error = 'is required'
    await flush()
    expect(input.getAttribute('aria-invalid')).toBe('true')
    const describedBy = input.getAttribute('aria-describedby')!.split(' ')
    expect(describedBy).toHaveLength(1)
    expect(document.getElementById(describedBy[0]!)?.textContent?.trim()).toBe('Email is required')
    expect(mounted.el.textContent).not.toContain('Work address.')

    // Once fixed, the hint describes it again.
    props.error = undefined
    await flush()
    expect(input.getAttribute('aria-invalid')).toBeNull()
    expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toBe('Work address.')
  })

  it('has no aria-describedby without a hint or an error', async () => {
    mounted = await mount(FormField, { label: 'Name' }, { default: ({ attrs }: { attrs: Record<string, unknown> }) => h('input', attrs) })
    expect(mounted.el.querySelector('input')!.hasAttribute('aria-describedby')).toBe(false)
  })
})

describe('EmptyState', () => {
  it('renders the message and actions', async () => {
    mounted = await mount(EmptyState, { title: 'No patients yet' }, { default: () => 'Create one.', actions: () => h('button', 'New patient') })
    expect(mounted.el.textContent).toContain('No patients yet')
    expect(mounted.el.textContent).toContain('Create one.')
    expect(byText(mounted.el, 'button', 'New patient')).toBeDefined()
    // A message inside a page is not the page heading.
    expect(mounted.el.querySelector('h1')).toBeNull()
  })

  it('makes the visible title the page heading with page-title, so focus lands on what everyone sees', async () => {
    mounted = await mount(EmptyState, { title: 'Page not found', pageTitle: true })
    const h1 = mounted.el.querySelector('h1')!
    expect(h1.id).toBe('page-title')
    expect(h1.getAttribute('tabindex')).toBe('-1')
    expect(h1.textContent!.trim()).toBe('Page not found')
    expect(h1.className.split(/\s+/)).toContain('focus:outline-none')
    expect(mounted.el.querySelectorAll('#page-title')).toHaveLength(1)
  })
})

describe('PasswordInput', () => {
  it('binds the model, forwards attributes and toggles visibility', async () => {
    const props = reactive({ modelValue: '', 'onUpdate:modelValue': (v: string) => (props.modelValue = v), id: 'pw', autocomplete: 'current-password' })
    mounted = await mount(PasswordInput, props)
    const input = mounted.el.querySelector('input')!
    expect(input.id).toBe('pw')
    expect(input.getAttribute('autocomplete')).toBe('current-password')
    expect(input.type).toBe('password')

    input.value = 'correct horse'
    input.dispatchEvent(new Event('input'))
    expect(props.modelValue).toBe('correct horse')

    const toggle = mounted.el.querySelector<HTMLButtonElement>('button[aria-label="Show password"]')!
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    toggle.click()
    await flush()
    expect(input.type).toBe('text')
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
  })

  it('warns when Caps Lock is on', async () => {
    mounted = await mount(PasswordInput, { modelValue: '' })
    const input = mounted.el.querySelector('input')!
    const e = new KeyboardEvent('keydown', { key: 'A' })
    Object.defineProperty(e, 'getModifierState', { value: (k: string) => k === 'CapsLock' })
    input.dispatchEvent(e)
    await flush()
    expect(mounted.el.textContent).toContain('Caps Lock is on.')
  })
})

describe('CopyButton', () => {
  beforeEach(() => vi.useFakeTimers())

  it('uses the Clipboard API in a secure context', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    vi.stubGlobal('isSecureContext', true)
    mounted = await mount(CopyButton, { value: 'abc-123', label: 'Copy patient ID' })
    const btn = mounted.el.querySelector('button')!
    expect(btn.getAttribute('aria-label')).toBe('Copy patient ID')
    btn.click()
    await flush()
    expect(writeText).toHaveBeenCalledWith('abc-123')
    expect(btn.title).toBe('Copied')
    vi.advanceTimersByTime(2000)
    await flush()
    expect(btn.title).toBe('Copy patient ID')
  })

  it('falls back to execCommand over plain HTTP, and reports failure', async () => {
    vi.stubGlobal('isSecureContext', false)
    const exec = vi.fn().mockReturnValue(true)
    Object.defineProperty(document, 'execCommand', { value: exec, configurable: true })
    mounted = await mount(CopyButton, { value: 'abc-123', label: 'Copy patient ID' })
    const btn = mounted.el.querySelector('button')!
    btn.click()
    await flush()
    expect(exec).toHaveBeenCalledWith('copy')
    expect(btn.title).toBe('Copied')

    exec.mockReturnValue(false)
    vi.advanceTimersByTime(2000)
    btn.click()
    await flush()
    expect(useToastStore().toasts.map((t) => t.kind)).toEqual(['error'])
  })
})

describe('TableSkeleton', () => {
  it('renders placeholder rows shaped like the table', async () => {
    mounted = await mount(TableSkeleton, { rows: 3, cols: ['', 'hidden md:table-cell'] })
    const rows = mounted.el.querySelectorAll('tr')
    expect(rows).toHaveLength(3)
    expect(rows[0]!.getAttribute('aria-hidden')).toBe('true')
    expect(rows[0]!.querySelectorAll('td')).toHaveLength(2)
    expect(rows[0]!.querySelectorAll('td')[1]!.className).toContain('hidden md:table-cell')
  })
})

describe('PageHeaderSkeleton', () => {
  it('holds the height of each header line it stands in for, hidden from screen readers', async () => {
    mounted = await mount(PageHeaderSkeleton, { eyebrow: true, description: true, actions: ['w-32', 'w-20 max-sm:hidden'] })
    const header = mounted.el.querySelector('[data-header-skeleton]')!
    expect(header.getAttribute('aria-hidden')).toBe('true')
    // Same outer layout as PageHeader.
    expect(header.className).toContain('mb-6')
    expect(header.className).toContain('sm:flex-row')
    const lines = [...header.firstElementChild!.children].map((c) => c.className)
    expect(lines[0]).toContain('h-5') // eyebrow badge row
    expect(lines[1]).toMatch(/h-7 .*sm:h-8/) // title: text-xl, then text-2xl
    expect(lines[2]).toContain('h-5') // description
    const buttons = [...header.lastElementChild!.children]
    expect(buttons.map((b) => b.className)).toEqual(['skeleton h-10 rounded-lg w-32', 'skeleton h-10 rounded-lg w-20 max-sm:hidden'])
  })

  it('draws only the title when nothing else is asked for', async () => {
    mounted = await mount(PageHeaderSkeleton)
    const header = mounted.el.querySelector('[data-header-skeleton]')!
    expect(header.children).toHaveLength(1)
    expect(header.firstElementChild!.children).toHaveLength(1)
  })
})

describe('RoleBadges', () => {
  it('gives each role its own colour and labels them', async () => {
    mounted = await mount(RoleBadges, { roles: ['admin', 'nurse'] })
    const badges = [...mounted.el.querySelectorAll('span > span')]
    expect(badges.map((b) => b.textContent?.trim())).toEqual(['Administrator', 'Nurse'])
    expect(badges[0]!.className).toContain('bg-brand-50')
    expect(badges[1]!.className).toContain('bg-violet-50')
  })

  it('says when there are no roles', async () => {
    mounted = await mount(RoleBadges, { roles: [] })
    expect(mounted.el.textContent).toContain('No roles')
  })
})

describe('toast store', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
  })

  it('keeps at most MAX_TOASTS, dropping the oldest', () => {
    const t = useToastStore()
    for (let i = 1; i <= MAX_TOASTS + 1; i++) t.info(`Message ${i}`)
    expect(t.toasts.map((x) => x.message)).toEqual(['Message 2', 'Message 3', 'Message 4'])
  })

  it('restarts a repeated message instead of stacking it', () => {
    const t = useToastStore()
    t.success('Patient updated.')
    vi.advanceTimersByTime(4000)
    t.success('Patient updated.')
    expect(t.toasts).toHaveLength(1)
    vi.advanceTimersByTime(4000)
    expect(t.toasts).toHaveLength(1)
    vi.advanceTimersByTime(1000)
    expect(t.toasts).toHaveLength(0)
  })

  it('stops the clock while a toast is pointed at or focused, and resumes with what was left', () => {
    const t = useToastStore()
    t.success('Patient updated.')
    const id = t.toasts[0]!.id
    vi.advanceTimersByTime(3000)
    t.pause(id)
    vi.advanceTimersByTime(60_000)
    expect(t.toasts).toHaveLength(1)
    t.resume(id)
    vi.advanceTimersByTime(1900)
    expect(t.toasts).toHaveLength(1)
    vi.advanceTimersByTime(200)
    expect(t.toasts).toHaveLength(0)
  })

  it('keeps errors on screen longer', () => {
    const t = useToastStore()
    t.error('Could not copy.')
    vi.advanceTimersByTime(5000)
    expect(t.toasts).toHaveLength(1)
    vi.advanceTimersByTime(3000)
    expect(t.toasts).toHaveLength(0)
  })
})

describe('useHealth', () => {
  it('shares one poll between subscribers and stops when the last one leaves', async () => {
    vi.useFakeTimers()
    const ready = vi.spyOn(api.health, 'ready').mockResolvedValue({ ok: true, status: 'ready', version: '1.2.3' })
    const a = useHealth()
    const b = useHealth()
    a.start()
    b.start()
    await flush()
    expect(ready).toHaveBeenCalledTimes(1)
    expect(a.state.value).toBe('ok')
    expect(b.result.value?.version).toBe('1.2.3')

    vi.advanceTimersByTime(30_000)
    expect(ready).toHaveBeenCalledTimes(2)

    a.stop()
    vi.advanceTimersByTime(30_000)
    expect(ready).toHaveBeenCalledTimes(3)
    b.stop()
    vi.advanceTimersByTime(60_000)
    expect(ready).toHaveBeenCalledTimes(3)
  })

  it('reports an unreachable API as down', async () => {
    vi.spyOn(api.health, 'ready').mockRejectedValue(new TypeError('fetch failed'))
    const h = useHealth()
    await h.check()
    expect(h.state.value).toBe('down')
  })
})

describe('AppLayout mobile menu', () => {
  beforeEach(() => {
    vi.spyOn(api.health, 'ready').mockResolvedValue({ ok: true, status: 'ready' })
  })

  it('opens as a drawer, takes focus, and closes on Escape', async () => {
    mounted = await mount(AppLayout)
    const aside = mounted.el.querySelector('#sidebar')!
    const menu = mounted.el.querySelector<HTMLButtonElement>('button[aria-controls="sidebar"]')!
    // Closed: off screen and hidden, so its links are not in the tab order.
    expect(aside.className).toContain('invisible')
    expect(menu.getAttribute('aria-expanded')).toBe('false')

    menu.click()
    await flush()
    expect(aside.className).not.toContain('invisible')
    expect(menu.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Close menu')
    expect(document.documentElement.classList.contains('overflow-hidden')).toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flush()
    expect(aside.className).toContain('invisible')
    expect(document.activeElement).toBe(menu)
    expect(document.documentElement.classList.contains('overflow-hidden')).toBe(false)
  })

  it('gives the sign out button an accessible name on every screen size', async () => {
    mounted = await mount(AppLayout)
    const signOut = byText(mounted.el, 'button', 'Sign out')
    expect(signOut).toBeDefined()
    expect(signOut!.querySelector('.sr-only')?.textContent).toBe('Sign out')
  })
})

describe('AppLayout focus after navigation', () => {
  beforeEach(() => {
    vi.spyOn(api.health, 'ready').mockResolvedValue({ ok: true, status: 'ready' })
  })

  // A record page that draws its heading only once its record has loaded.
  const loaded = ref(false)
  const Record = { render: () => (loaded.value ? h('h1', { id: 'page-title', tabindex: -1 }, 'Jane Doe') : h('div', 'Loading')) }
  const routes = [
    { path: '/', component: { render: () => h('h1', { id: 'page-title', tabindex: -1 }, 'Home') } },
    { path: '/record', component: Record },
  ]
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

  it('focuses the heading of a record page once it loads, so screen readers announce it', async () => {
    loaded.value = false
    mounted = await mount(AppLayout, {}, {}, routes)
    await mounted.router.push('/record')
    await wait(250)
    expect(document.activeElement).toBe(document.body)
    loaded.value = true
    await wait(250)
    expect(document.activeElement?.id).toBe('page-title')
    expect(document.activeElement?.textContent).toBe('Jane Doe')
  })

  it('leaves focus alone if the user moves it while the record loads', async () => {
    loaded.value = false
    mounted = await mount(AppLayout, {}, {}, routes)
    await mounted.router.push('/record')
    await wait(150)
    const menu = mounted.el.querySelector<HTMLButtonElement>('button[aria-controls="sidebar"]')!
    menu.focus()
    loaded.value = true
    await wait(250)
    expect(document.activeElement).toBe(menu)
  })
})

describe('ToastHost', () => {
  it('pauses a toast while focus is on its dismiss button', async () => {
    vi.useFakeTimers()
    mounted = await mount(ToastHost)
    const t = useToastStore()
    t.info('Saved.')
    await flush()
    const button = mounted.el.querySelector<HTMLButtonElement>('[aria-label="Dismiss notification"]')!
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    vi.advanceTimersByTime(30_000)
    expect(t.toasts).toHaveLength(1)
    button.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    vi.advanceTimersByTime(5000)
    expect(t.toasts).toHaveLength(0)
  })
})

describe('ToastHost focus', () => {
  // A page with a main area and two controls, and the toasts after it, as in App.vue.
  const Page = {
    render: () => [
      h('main', { id: 'main', tabindex: -1 }, [h('button', { id: 'save' }, 'Save'), h('button', { id: 'other' }, 'Other')]),
      h(ToastHost),
    ],
  }
  const dismissButtons = () => [...mounted!.el.querySelectorAll<HTMLButtonElement>('[data-toast-dismiss]')]
  const button = (id: string) => document.getElementById(id) as HTMLButtonElement

  it('never takes focus when a toast appears', async () => {
    mounted = await mount(Page)
    button('save').focus()
    useToastStore().success('Patient updated.')
    await flush()
    expect(dismissButtons()).toHaveLength(1)
    expect(document.activeElement).toBe(button('save'))
  })

  it('returns focus to where it came from when the toast is dismissed', async () => {
    mounted = await mount(Page)
    const t = useToastStore()
    t.success('Patient updated.')
    await flush()
    button('other').focus()
    dismissButtons()[0]!.focus()
    expect(document.activeElement).toBe(dismissButtons()[0])
    dismissButtons()[0]!.click()
    await flush()
    expect(t.toasts).toHaveLength(0)
    expect(document.activeElement).toBe(button('other'))
  })

  it('dismisses the focused toast with Escape, returning focus the same way', async () => {
    mounted = await mount(Page)
    const t = useToastStore()
    t.error('Could not save.')
    await flush()
    button('save').focus()
    const dismiss = dismissButtons()[0]!
    dismiss.focus()
    dismiss.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flush()
    expect(t.toasts).toHaveLength(0)
    expect(document.activeElement).toBe(button('save'))
  })

  it('moves to the next toast, then the main content, when the control it came from has gone', async () => {
    mounted = await mount(Page)
    const t = useToastStore()
    t.success('Patient updated.')
    t.info('Two more records changed.')
    await flush()
    button('other').focus()
    dismissButtons()[0]!.focus()
    button('other').remove()
    dismissButtons()[0]!.click()
    await flush()
    expect(t.toasts).toHaveLength(1)
    const next = byText(mounted.el, '[role="status"]', 'Two more records changed.')!.querySelector('[data-toast-dismiss]') as HTMLButtonElement
    expect(document.activeElement).toBe(next)
    next.click()
    await flush()
    expect(t.toasts).toHaveLength(0)
    expect(document.activeElement).toBe(document.getElementById('main'))
  })

  it('returns focus when newer toasts push out the one that has it', async () => {
    mounted = await mount(Page)
    const t = useToastStore()
    t.info('First.')
    await flush()
    button('save').focus()
    dismissButtons()[0]!.focus()
    for (let i = 0; i < MAX_TOASTS; i++) t.info(`Newer ${i}.`)
    await flush()
    expect(t.toasts.map((x) => x.message)).not.toContain('First.')
    expect(document.activeElement).toBe(button('save'))
  })
})

describe('ConfirmDialog', () => {
  it('names what it is doing while busy', async () => {
    mounted = await mount(ConfirmDialog, { open: false, title: 'Delete patient?', confirmLabel: 'Delete patient', busyLabel: 'Deleting...', busy: true })
    expect(mounted.el.textContent).toContain('Deleting...')
    expect(mounted.el.textContent).not.toContain('Working...')
  })

  it('lays out a danger dialog like the session warning: icon above the title on phones, beside it from sm', async () => {
    mounted = await mount(ConfirmDialog, { open: false, title: 'Delete patient?', danger: true })
    const body = mounted.el.querySelector('[data-dialog-body]')!
    expect(body.className.split(/\s+/)).toEqual(expect.arrayContaining(['flex-col', 'sm:flex-row']))
    expect(body.querySelector('h2')!.textContent).toBe('Delete patient?')
  })
})

describe('ToastHost placement', () => {
  // A 1366 x 900 window: the header, then a card whose Reset and Save sit at
  // its foot, right where a toast lands, as on the user edit page.
  const boxes: Record<string, [top: number, bottom: number, left: number, right: number]> = {
    header: [0, 64, 256, 1366],
    actions: [811, 851, 851, 1035],
    toast: [810, 876, 958, 1342],
  }
  const Page = {
    render: () => [
      h('header', { 'data-box': 'header' }),
      h('main', { id: 'main' }, [h('div', { class: 'form-actions', 'data-box': 'actions' }, [h('button', { type: 'submit', class: 'btn btn-primary' }, 'Save')])]),
      h(ToastHost),
    ],
  }

  function layout(): void {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(900)
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0)
      return 1
    })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const key = this.hasAttribute('data-toast') ? 'toast' : this.getAttribute('data-box')
      const b = key ? boxes[key] : undefined
      if (!b) return new DOMRect(0, 0, 0, 0)
      // The toasts move up by the lift applied to their host.
      const host = this.closest<HTMLElement>('[aria-live]')
      const shift = key === 'toast' ? Number(host?.dataset.lift ?? 0) : 0
      return new DOMRect(b[2], b[0] - shift, b[3] - b[2], b[1] - b[0])
    })
  }
  const host = () => mounted!.el.querySelector<HTMLElement>('[aria-live]')!

  it('lifts a toast above the form buttons it would cover, and drops it when they go', async () => {
    layout()
    mounted = await mount(Page)
    expect(host().style.transform).toBe('')
    const t = useToastStore()
    t.success('User updated.')
    await flush()
    // 876 - 811, plus a 12 pixel gap.
    expect(host().style.transform).toBe('translateY(-77px)')

    // Scrolled so the buttons are well above the toast.
    boxes.actions = [400, 440, 851, 1035]
    window.dispatchEvent(new Event('scroll'))
    await flush()
    expect(host().style.transform).toBe('')
    boxes.actions = [811, 851, 851, 1035]
  })

  it('leaves a toast where it is when nothing is under it', async () => {
    layout()
    mounted = await mount({ render: () => [h('header', { 'data-box': 'header' }), h('main', { id: 'main' }, 'Text'), h(ToastHost)] })
    useToastStore().success('Patient deleted.')
    await flush()
    expect(host().style.transform).toBe('')
    expect(host().hasAttribute('data-lift')).toBe(false)
  })
})
