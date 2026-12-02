import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { RouterView } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import UnsavedChangesDialog from '@/components/UnsavedChangesDialog.vue'
import { confirmDiscard, leavePromptOpen, resetUnsavedChanges, useUnsavedChanges } from './unsavedChanges'

const dirty = ref(false)
let allow: (() => void) | undefined

const Form = defineComponent({
  setup() {
    allow = useUnsavedChanges(() => dirty.value).allowLeave
    return () => h('form', 'A form')
  },
})
const Blank = { render: () => h('p', 'Elsewhere') }
const Shell = { render: () => [h(RouterView), h(UnsavedChangesDialog)] }
const routes = [
  { path: '/', component: Blank },
  { path: '/form', component: Form },
  { path: '/other', component: Blank },
]

let mounted: Mounted | undefined

beforeAll(() => {
  // jsdom lacks the modal dialog methods.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false
  }
})

beforeEach(async () => {
  dirty.value = false
  mounted = await mount(Shell, {}, {}, routes)
  useAuthStore().applySession({
    token: 't',
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    user: { id: 'u1', email: 'a@example.com', firstName: 'Avery', lastName: 'Admin', roles: ['admin'], active: true, createdAt: '' },
  })
  await mounted.router.push('/form')
  await flush()
})

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  resetUnsavedChanges()
  sessionStorage.clear()
})

async function navigate(to: string) {
  const done = mounted!.router.push(to)
  await flush()
  return done
}

describe('useUnsavedChanges', () => {
  it('lets a clean form go without asking', async () => {
    await navigate('/other')
    expect(leavePromptOpen.value).toBe(false)
    expect(mounted!.router.currentRoute.value.path).toBe('/other')
  })

  it('asks before leaving a changed form and stays when told to keep editing', async () => {
    dirty.value = true
    const done = navigate('/other')
    await flush()
    expect(leavePromptOpen.value).toBe(true)
    const dialog = mounted!.el.querySelector('dialog')!
    expect(dialog.open).toBe(true)
    expect(dialog.textContent).toContain('Leave without saving?')
    byText(dialog, 'button', 'Keep editing')!.click()
    await done
    expect(leavePromptOpen.value).toBe(false)
    expect(mounted!.router.currentRoute.value.path).toBe('/form')
  })

  it('leaves when the user discards their changes', async () => {
    dirty.value = true
    const done = navigate('/other')
    await flush()
    byText(mounted!.el.querySelector('dialog')!, 'button', 'Discard changes')!.click()
    await done
    expect(mounted!.router.currentRoute.value.path).toBe('/other')
  })

  it('does not ask after allowLeave, as after a save', async () => {
    dirty.value = true
    allow!()
    await navigate('/other')
    expect(leavePromptOpen.value).toBe(false)
    expect(mounted!.router.currentRoute.value.path).toBe('/other')
  })

  it('never blocks the way out once signed out', async () => {
    dirty.value = true
    useAuthStore().logout('expired')
    await navigate('/other')
    expect(leavePromptOpen.value).toBe(false)
    expect(mounted!.router.currentRoute.value.path).toBe('/other')
  })

  it('asks the browser to confirm closing the tab only while changed', () => {
    const clean = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(clean)
    expect(clean.defaultPrevented).toBe(false)

    dirty.value = true
    const changed = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(changed)
    expect(changed.defaultPrevented).toBe(true)
  })

  it('confirmDiscard asks only when something is unsaved', async () => {
    await expect(confirmDiscard()).resolves.toBe(true)
    dirty.value = true
    const answer = confirmDiscard()
    await flush()
    expect(leavePromptOpen.value).toBe(true)
    byText(mounted!.el.querySelector('dialog')!, 'button', 'Keep editing')!.click()
    await expect(answer).resolves.toBe(false)
  })
})
