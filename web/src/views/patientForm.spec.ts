import { afterEach, describe, expect, it } from 'vitest'
import { h } from 'vue'
import { RouterView } from 'vue-router'
import { resetUnsavedChanges } from '@/lib/unsavedChanges'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import PatientFormView from './PatientFormView.vue'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  resetUnsavedChanges()
})

async function openNew() {
  const Shell = { render: () => h(RouterView) }
  mounted = await mount(Shell, {}, {}, [
    { path: '/', component: { render: () => null } },
    { path: '/patients/new', component: PatientFormView },
  ])
  await mounted.router.push('/patients/new')
  await flush()
  return mounted.el
}

function section(el: HTMLElement, title: string): HTMLElement {
  return byText<HTMLElement>(el, 'h2', title)!.closest('section')!
}

function fieldFor(root: ParentNode, label: string, nth = 0): HTMLElement {
  const labels = [...root.querySelectorAll('label')].filter((l) => l.textContent?.replace('*', '').trim() === label)
  return document.getElementById(labels[nth]!.htmlFor)!
}

describe('patient form lists', () => {
  it('moves focus to an added contact and back to where the user was after removing one', async () => {
    const el = await openNew()
    const contacts = section(el, 'Contact details')
    const add = byText<HTMLButtonElement>(contacts, 'button', 'Add contact')!
    add.click()
    await flush()
    add.click()
    await flush()
    expect(contacts.querySelectorAll('fieldset')).toHaveLength(2)
    expect(document.activeElement).toBe(fieldFor(contacts, 'Type', 1))

    contacts.querySelector<HTMLButtonElement>('[aria-label="Remove contact 1"]')!.click()
    await flush()
    // The contact that moved up takes focus, and the removal is announced.
    expect(document.activeElement).toBe(fieldFor(contacts, 'Type'))
    expect(contacts.querySelector('[role="status"]')!.textContent).toBe('Contact 1 removed.')

    contacts.querySelector<HTMLButtonElement>('[aria-label="Remove contact 1"]')!.click()
    await flush()
    expect(contacts.querySelectorAll('fieldset')).toHaveLength(0)
    expect(document.activeElement).toBe(add)
  })

  it('does the same for addresses, with each remove button named by number', async () => {
    const el = await openNew()
    const addresses = section(el, 'Addresses')
    const add = byText<HTMLButtonElement>(addresses, 'button', 'Add address')!
    add.click()
    await flush()
    expect(document.activeElement).toBe(fieldFor(addresses, 'Use'))
    const remove = byText<HTMLButtonElement>(addresses, 'button', 'Remove address')!
    expect(remove.getAttribute('aria-label')).toBe('Remove address 1')
    remove.click()
    await flush()
    expect(document.activeElement).toBe(add)
    expect(addresses.querySelector('[role="status"]')!.textContent).toBe('Address 1 removed.')
  })
})
