import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { api } from '@/api'
import type { Observation, Patient, UserInfo } from '@/api/types'
import { describeResults } from '@/lib/format'
import { resetHealth } from '@/lib/health'
import { admin, openInLayout, pageOf, settle, wait } from '@/test/layout'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import PaginationBar from '@/components/PaginationBar.vue'
import AuditView from './AuditView.vue'
import ObservationsView from './ObservationsView.vue'
import PatientsView from './PatientsView.vue'
import UsersView from './UsersView.vue'

let mounted: Mounted | undefined

beforeEach(() => {
  vi.spyOn(api.health, 'ready').mockResolvedValue({ ok: true, status: 'ready' })
})

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  resetHealth()
})

const ID = '11111111-1111-4111-8111-111111111111'
const jane: Patient = { id: ID, active: true, name: [{ given: ['Jane'], family: 'Doe' }], gender: 'female', createdAt: '', updatedAt: '' }
const status = (el: HTMLElement) => el.querySelector('[data-list-status]')!.textContent

describe('describeResults', () => {
  it('says what a list shows in a short sentence', () => {
    expect(describeResults(pageOf([], 0), ['patient', 'patients'], true)).toBe('No matching patients.')
    expect(describeResults(pageOf([], 0), ['patient', 'patients'])).toBe('No patients.')
    expect(describeResults(pageOf([1], 1), ['patient', 'patients'], true)).toBe('1 patient found.')
    expect(describeResults(pageOf([1, 2, 3], 3), ['user', 'users'])).toBe('3 users.')
    expect(describeResults(pageOf([1], 45, 2, 20), ['observation', 'observations'], true)).toBe(
      'Showing 21 to 40 of 45 matching observations, page 2 of 3.',
    )
  })
})

describe('applying filters from the keyboard', () => {
  it('moves focus to the heading on arrival, then keeps it on Search and announces the results', async () => {
    const list = vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf([jane, { ...jane, id: 'x2' }]))
    mounted = await openInLayout('/patients', { patients: PatientsView })
    const el = mounted.el
    expect(document.activeElement?.id).toBe('page-title')
    // The first load is not announced: the heading is.
    expect(status(el)).toBe('')

    list.mockResolvedValue(pageOf([jane]))
    const input = el.querySelector<HTMLInputElement>('#patient-search')!
    input.value = 'Doe'
    input.dispatchEvent(new Event('input'))
    const search = el.querySelector<HTMLButtonElement>('form[role="search"] button[type="submit"]')!
    search.focus()
    search.click()
    await wait(250)
    await flush()
    expect(mounted.router.currentRoute.value.fullPath).toBe('/patients?q=Doe')
    expect(document.activeElement).toBe(search)
    expect(status(el)).toBe('1 patient found.')

    // A real navigation still moves focus to the heading.
    await mounted.router.push('/')
    await wait(250)
    expect(document.activeElement?.textContent).toBe('Home')
  })

  it('moves focus to the search box when Clear goes, instead of the page body', async () => {
    const list = vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf([jane]))
    mounted = await openInLayout('/patients?gender=female', { patients: PatientsView })
    list.mockResolvedValue(pageOf([jane, { ...jane, id: 'x2' }]))
    const clear = byText<HTMLButtonElement>(mounted.el, 'form button', 'Clear')!
    // Clear search, as the empty state's button says.
    expect(clear.textContent!.trim()).toBe('Clear search')
    clear.focus()
    clear.click()
    await wait(250)
    await flush()
    expect(document.activeElement?.id).toBe('patient-search')
    expect(status(mounted.el)).toBe('2 patients.')
  })

  it('keeps focus on Apply filters for observations, or moves it to the first problem', async () => {
    vi.spyOn(api.observations, 'list').mockResolvedValue(pageOf<Observation>([], 0))
    mounted = await openInLayout('/observations', { observations: ObservationsView })
    const el = mounted.el
    const patient = el.querySelector<HTMLInputElement>('#f-patient')!
    patient.value = 'not-an-id'
    patient.dispatchEvent(new Event('input'))
    const apply = byText<HTMLButtonElement>(el, 'button', 'Apply filters')!
    apply.focus()
    apply.click()
    await settle()
    expect(document.activeElement).toBe(patient)

    patient.value = ID
    patient.dispatchEvent(new Event('input'))
    apply.focus()
    apply.click()
    await wait(250)
    await flush()
    expect(document.activeElement).toBe(apply)
    expect(status(el)).toBe('No matching observations.')
  })

  it('moves focus to the audit filter a name in the table sets', async () => {
    const actor = '22222222-2222-4222-8222-222222222222'
    vi.spyOn(api.users, 'list').mockResolvedValue(pageOf<UserInfo>([{ ...admin, id: actor }]))
    vi.spyOn(api.audit, 'list').mockResolvedValue(
      pageOf([{ id: 1, occurredAt: '2026-11-30T10:00:00Z', actorId: actor, action: 'read', resourceType: 'patient', resourceIds: [ID] }]),
    )
    mounted = await openInLayout('/audit', { audit: AuditView })
    const name = byText<HTMLButtonElement>(mounted.el, 'td button', 'Avery Admin')!
    // The button says what it does, not only whose name it is.
    expect(name.textContent!.trim()).toBe('Show only events by Avery Admin')
    name.focus()
    name.click()
    await wait(250)
    await flush()
    expect(document.activeElement?.id).toBe('a-actor')
    expect(mounted.router.currentRoute.value.query.actor).toBe(actor)
  })

  it('shows the audit Client and Request columns only from xl, so Records keeps room for its ID chips on tablets', async () => {
    vi.spyOn(api.users, 'list').mockResolvedValue(pageOf<UserInfo>([admin]))
    vi.spyOn(api.audit, 'list').mockResolvedValue(
      pageOf([{ id: 1, occurredAt: '2026-11-30T10:00:00Z', actorId: admin.id, action: 'list', resourceType: 'patient', resourceIds: [ID, ID, ID], clientIp: '192.0.2.10', requestId: 'req-1' }]),
    )
    mounted = await openInLayout('/audit', { audit: AuditView })
    const table = mounted.el.querySelector('table')!
    for (const name of ['Client', 'Request']) {
      const th = [...table.querySelectorAll('th')].find((t) => t.textContent!.trim() === name)!
      const cls = th.className.split(/\s+/)
      expect(cls, name).toEqual(expect.arrayContaining(['hidden', 'xl:table-cell']))
      expect(cls, name).not.toContain('lg:table-cell')
    }
    expect(table.querySelector('[data-client]')!.className.split(/\s+/)).toEqual(expect.arrayContaining(['hidden', 'xl:table-cell']))
  })

  it('shows the audit client address under the actor from md to xl, where the Client column is hidden', async () => {
    vi.spyOn(api.users, 'list').mockResolvedValue(pageOf<UserInfo>([admin]))
    vi.spyOn(api.audit, 'list').mockResolvedValue(
      pageOf([
        { id: 1, occurredAt: '2026-11-30T10:00:00Z', actorId: admin.id, action: 'read', resourceType: 'patient', resourceIds: [ID], clientIp: '2001:db8:85a3::8a2e:370:7334', requestId: 'req-1' },
        { id: 2, occurredAt: '2026-11-30T09:00:00Z', action: 'login', resourceType: 'user', resourceIds: [], clientIp: '192.0.2.10', requestId: 'req-2' },
        { id: 3, occurredAt: '2026-11-30T08:00:00Z', actorId: admin.id, action: 'list', resourceType: 'patient', resourceIds: [], requestId: 'req-3' },
      ]),
    )
    mounted = await openInLayout('/audit', { audit: AuditView })
    const rows = [...mounted.el.querySelectorAll('tbody tr')]
    const actorCell = (r: Element) => r.querySelector('[data-label="Actor"]')!
    const line = actorCell(rows[0]!).querySelector('[data-client-line]')!
    // Hidden on phones as before, a line under the name on tablets and
    // laptops, and gone again from xl where the Client column shows. It
    // takes the column's width without setting it, so a long address does
    // not squeeze Records.
    expect(line.className.split(/\s+/)).toEqual(expect.arrayContaining(['hidden', 'md:block', 'xl:hidden', 'text-muted', 'text-xs', 'wrap-anywhere', 'w-0', 'min-w-full']))
    expect(line.className).not.toContain('break-all')
    expect(line.textContent).toBe('Client 2001:db8:85a3::8a2e:370:7334')
    expect(line.querySelector('.sr-only')!.textContent).toBe('Client ')
    // It follows the name, inside the same cell, not inside the filter button.
    expect(line.closest('button')).toBeNull()
    expect(actorCell(rows[0]!).querySelector('button')!.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // An anonymous event still shows where it came from.
    expect(actorCell(rows[1]!).textContent).toContain('Anonymous')
    expect(actorCell(rows[1]!).querySelector('[data-client-line]')!.textContent).toBe('Client 192.0.2.10')
    // No address, no line.
    expect(actorCell(rows[2]!).querySelector('[data-client-line]')).toBeNull()
  })

  it('lets an IPv6 client address wrap only after a colon, under the actor and in the Client column', async () => {
    vi.spyOn(api.users, 'list').mockResolvedValue(pageOf<UserInfo>([admin]))
    vi.spyOn(api.audit, 'list').mockResolvedValue(
      pageOf([
        { id: 1, occurredAt: '2026-11-30T10:00:00Z', actorId: admin.id, action: 'read', resourceType: 'patient', resourceIds: [ID], clientIp: '2001:0db8:85a3::8a2e:0370:7334', requestId: 'req-abc123' },
        { id: 2, occurredAt: '2026-11-30T09:00:00Z', actorId: admin.id, action: 'read', resourceType: 'patient', resourceIds: [ID], clientIp: '192.0.2.10', requestId: 'req-2' },
      ]),
    )
    mounted = await openInLayout('/audit', { audit: AuditView })
    const rows = [...mounted.el.querySelectorAll('tbody tr')]
    for (const el of [rows[0]!.querySelector('[data-client-line]')!, rows[0]!.querySelector('[data-client]')!]) {
      // A break opportunity after each run of colons, never between the two
      // colons of "::", and no text added, so it copies as one address.
      const html = el.innerHTML.replace(/<!--.*?-->/g, '').replace(/<span class="sr-only">Client <\/span>/, '')
      expect(html).toBe('2001:<wbr>0db8:<wbr>85a3::<wbr>8a2e:<wbr>0370:<wbr>7334')
      expect(el.textContent).toContain('2001:0db8:85a3::8a2e:0370:7334')
    }
    // An IPv4 address has no colon to break at.
    expect(rows[1]!.querySelector('[data-client]')!.querySelector('wbr')).toBeNull()
    // The short request ID does not wrap at its hyphen.
    expect(rows[0]!.querySelector('[title="req-abc123"]')!.className.split(/\s+/)).toContain('whitespace-nowrap')
  })

  it('keeps focus on the pager when the users list changes page', async () => {
    const twenty = Array.from({ length: 20 }, (_, i) => ({ ...admin, id: `u${i}` }))
    vi.spyOn(api.users, 'list').mockImplementation(async (q) => pageOf(q?.page === 2 ? twenty.slice(0, 5) : twenty, 25, q?.page ?? 1))
    mounted = await openInLayout('/users', { users: UsersView })
    const next = mounted.el.querySelector<HTMLButtonElement>('[aria-label="Next page"]')!
    next.focus()
    next.click()
    await wait(250)
    await flush()
    // The last page disables Next, so focus moves to Previous, not the page body.
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Previous page')
    expect(status(mounted.el)).toBe('Showing 21 to 25 of 25 users, page 2 of 2.')
  })
})

describe('PaginationBar focus', () => {
  it('hands focus to the other button when the one pressed is disabled by the new page', async () => {
    const props = reactive({ page: 1, limit: 10, total: 20, totalPages: 2, 'onUpdate:page': (p: number) => (props.page = p) })
    mounted = await mount(PaginationBar, props)
    const next = mounted.el.querySelector<HTMLButtonElement>('[aria-label="Next page"]')!
    next.focus()
    next.click()
    await flush()
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Previous page')
    // The summary is no longer a live region: the page's status message speaks instead.
    expect(mounted.el.querySelector('[aria-live]')).toBeNull()
  })
})
