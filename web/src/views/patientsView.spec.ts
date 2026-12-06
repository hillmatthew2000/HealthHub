import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { RouterView } from 'vue-router'
import { api } from '@/api'
import type { Page, Patient } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import PatientsView from './PatientsView.vue'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

function patient(n: number, given: string[], family: string): Patient {
  const id = `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
  return { id, active: true, name: [{ given, family }], gender: 'unknown', createdAt: '', updatedAt: '' }
}

function pageOf(data: Patient[], total = data.length): Page<Patient> {
  return { data, page: 1, limit: 100, total, totalPages: 1 }
}

const berg = [patient(1, ['Erik'], 'Berg'), patient(2, ['Anna', 'Maria'], 'Berg'), patient(3, ['Lena'], 'Berg')]

async function open(url: string) {
  const Shell = { render: () => h(RouterView) }
  mounted = await mount(Shell, {}, {}, [
    { path: '/', component: { render: () => null } },
    { path: '/patients', component: PatientsView },
    { path: '/patients/:rest(.*)*', component: { render: () => null } },
  ])
  const auth = useAuthStore()
  auth.applySession({
    token: 't',
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    user: { id: 'u1', email: 'a@example.com', firstName: 'Pat', lastName: 'Lee', roles: ['practitioner'], active: true, createdAt: '' },
  })
  await mounted.router.push(url)
  await flush()
  return mounted.el
}

async function settle(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0))
  await flush()
}

const rows = (el: HTMLElement) => [...el.querySelectorAll('tbody tr')].map((r) => r.querySelector('td')?.textContent?.trim())

describe('patient list name search', () => {
  it('searches the whole text as one family name by default, and offers the other reading', async () => {
    const list = vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf([]))
    const el = await open('/patients?q=Anna%20Berg')
    expect(list).toHaveBeenLastCalledWith({ page: 1, limit: 20, family: 'Anna Berg', gender: undefined, active: undefined })
    expect(el.querySelector<HTMLInputElement>('input[name="patient-match"][value=""]')!.checked).toBe(true)
    expect(el.textContent).toContain('No patient has the family name "Anna Berg".')

    list.mockResolvedValue(pageOf(berg))
    byText<HTMLButtonElement>(el, 'button', 'Search as given and family name')!.click()
    await settle()
    expect(mounted!.router.currentRoute.value.query).toEqual({ q: 'Anna Berg', match: 'given' })
    expect(list).toHaveBeenLastCalledWith({ family: 'Berg', gender: undefined, active: undefined, page: 1, limit: 100 })
    expect(rows(el)).toEqual(['Anna Maria Berg'])
    expect(el.querySelector<HTMLInputElement>('input[name="patient-match"][value="given"]')!.checked).toBe(true)
    expect(el.textContent).toContain('Searching by the family name "Berg" and a given name starting "Anna".')
  })

  it('pages through the narrowed results and says when nobody has the given name', async () => {
    const many = Array.from({ length: 25 }, (_, i) => patient(10 + i, [`Ann${String.fromCharCode(97 + i)}`], 'Berg'))
    vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf([...berg, ...many]))
    const el = await open('/patients?q=ann%20berg&match=given&page=2')
    // Anna Maria plus 25 others, 20 to a page.
    expect(rows(el)).toHaveLength(6)
    expect(el.textContent).toMatch(/Showing\s*21\s*to\s*26\s*of\s*26/)

    await mounted!.router.push('/patients?q=Zoe%20Berg&match=given')
    await flush()
    expect(rows(el)).toEqual([])
    expect(el.textContent).toContain('None of the 28 patients with the family name "Berg" has a given name starting "Zoe".')
  })

  it('says a page past the end of the narrowed results is past the end, rather than showing the last page', async () => {
    vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf(berg))
    const el = await open('/patients?q=Anna%20Berg&match=given&page=3')
    const card = el.querySelector<HTMLElement>('[data-results]')!
    expect(rows(el)).toEqual([])
    expect(card.textContent).toContain('There is no page 3')
    expect(card.textContent).toContain('The only matching patient is on page 1.')
    expect(card.textContent).not.toContain('No matching patients')
    expect(card.querySelector('nav[aria-label="Pagination"]')).toBeNull()

    byText<HTMLButtonElement>(card, 'button', 'Go to page 1')!.click()
    await settle()
    expect(mounted!.router.currentRoute.value.query).toEqual({ q: 'Anna Berg', match: 'given' })
    expect(rows(el)).toEqual(['Anna Maria Berg'])
  })

  it('warns when there are more patients of that family name than one request checks', async () => {
    vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf(berg, 240))
    const el = await open('/patients?q=Anna%20Berg&match=given')
    expect(el.textContent).toContain('Checked the first 100 of 240 patients with the family name "Berg".')
  })

  it('ignores the reading for text that is not a name of several words', async () => {
    const list = vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf([]))
    const el = await open('/patients?q=Berg&match=given')
    expect(list).toHaveBeenLastCalledWith({ page: 1, limit: 20, family: 'Berg', gender: undefined, active: undefined })
    expect(el.querySelector('input[name="patient-match"]')).toBeNull()
  })
})
