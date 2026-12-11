import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { RouterView } from 'vue-router'
import { api, ApiError } from '@/api'
import type { Observation, Page, Patient, UserInfo } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import PatientDetailView from './PatientDetailView.vue'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

const ID = '11111111-1111-4111-8111-111111111111'
const jane: Patient = { id: ID, active: true, name: [{ given: ['Jane'], family: 'Doe' }], gender: 'female', createdAt: '', updatedAt: '' }
const admin: UserInfo = { id: 'u1', email: 'avery@example.com', firstName: 'Avery', lastName: 'Admin', roles: ['admin'], active: true, createdAt: '2026-09-01T00:00:00Z' }
const page = (data: Observation[], total = data.length): Page<Observation> => ({ data, page: 1, limit: 50, total, totalPages: 1 })

const LOINC = 'http://loinc.org'
let n = 0
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString()
const reading = (code: string, display: string, hours: number, over: Partial<Observation> = {}): Observation => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  status: 'final',
  category: [{ coding: [{ code: 'vital-signs', display: 'Vital Signs' }] }],
  code: { coding: [{ system: LOINC, code, display }] },
  subject: { reference: `Patient/${ID}` },
  effectiveDateTime: ago(hours),
  createdAt: '',
  updatedAt: '',
  ...over,
})
const heart = (hours: number, value: number) => reading('8867-4', 'Heart rate', hours, { valueQuantity: { value, unit: '/min' } })
const pressure = (hours: number, sys: number, dia: number, over: Partial<Observation> = {}) =>
  reading('85354-9', 'Blood pressure panel', hours, {
    component: [
      { code: { coding: [{ system: LOINC, code: '8480-6' }] }, valueQuantity: { value: sys, unit: 'mm[Hg]' } },
      { code: { coding: [{ system: LOINC, code: '8462-4' }] }, valueQuantity: { value: dia, unit: 'mm[Hg]' } },
    ],
    ...over,
  })
const vitalsData = [
  heart(2, 72),
  pressure(3, 142, 84, { interpretation: [{ coding: [{ code: 'H' }] }] }),
  heart(72, 70),
  pressure(170, 135, 83),
  heart(200, 68),
  pressure(340, 126, 80),
  heart(400, 66),
  heart(500, 65),
  reading('9279-1', 'Respiratory rate', 30, { valueQuantity: { value: 16, unit: '/min' } }),
]

const settle = async () => {
  await new Promise((r) => setTimeout(r, 0))
  await flush()
}

async function open(path = `/patients/${ID}`) {
  const Shell = { render: () => h(RouterView) }
  mounted = await mount(Shell, {}, {}, [
    { path: '/', component: { render: () => null } },
    { path: '/patients/:id', component: PatientDetailView, props: true },
    { path: '/:rest(.*)*', component: { render: () => null } },
  ])
  useAuthStore().applySession({ token: 't', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), user: admin })
  await mounted.router.push(path)
  await settle()
  return mounted.el
}

function stub(vitals: () => Promise<Page<Observation>>) {
  vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
  const list = vi.spyOn(api.patients, 'observations').mockResolvedValue({ ...page([heart(2, 72)], 9), limit: 1 })
  const signs = vi.spyOn(api.patients, 'vitalSigns').mockImplementation(vitals)
  return { list, signs }
}

const card = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-vitals]')!
const tiles = (el: HTMLElement) => [...card(el).querySelectorAll<HTMLElement>('[data-vital]')]

describe('patient record vital signs', () => {
  it('asks once for recent vital signs and shows the latest of each, in chart order', async () => {
    const { list, signs } = stub(async () => page(vitalsData))
    const el = await open()
    expect(signs).toHaveBeenCalledTimes(1)
    expect(signs).toHaveBeenCalledWith(ID, 50)
    // The count and latest observation keep their own single request.
    expect(list).toHaveBeenCalledTimes(1)

    const c = card(el)
    expect(c.closest('#panel-overview')).not.toBeNull()
    expect(c.getAttribute('aria-labelledby')).toBe('vitals-title')
    expect(c.querySelector('h2')!.textContent).toBe('Vital signs')
    // It spans the overview, above the demographics.
    expect(c.className).toContain('lg:col-span-3')
    expect(c.compareDocumentPosition(el.querySelector('#demo-title')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    const [bp, hr, rr] = tiles(el)
    expect(tiles(el)).toHaveLength(3)
    expect(bp!.querySelector('a')!.textContent).toBe('Blood pressure panel')
    expect(bp!.querySelector('[data-vital-value]')!.textContent).toBe('142/84')
    expect(bp!.querySelector('[data-vital-unit]')!.textContent).toBe('mm[Hg]')
    expect(bp!.textContent).toContain('Abnormal')
    // The name links to the latest reading.
    expect(hr!.querySelector('a')!.getAttribute('href')).toBe(`/observations/${vitalsData[0]!.id}`)
    expect(hr!.querySelector('[data-vital-value]')!.textContent).toBe('72')
    expect(rr!.querySelector('a')!.textContent).toBe('Respiratory rate')
  })

  it('draws a trend line from three readings, and says it in words', async () => {
    stub(async () => page(vitalsData))
    const el = await open()
    const [bp, hr, rr] = tiles(el)
    const line = hr!.querySelector('svg[data-vital-trend]')!
    expect(line.getAttribute('aria-hidden')).toBe('true')
    expect(line.querySelectorAll('polyline')).toHaveLength(1)
    expect(line.querySelector('polyline')!.getAttribute('points')!.split(' ')).toHaveLength(5)
    expect(hr!.querySelector('[data-vital-trend-text]')!.textContent).toBe('Trend rising over 5 readings')
    // Blood pressure has a solid systolic line and a dashed diastolic one.
    const lines = bp!.querySelectorAll('svg[data-vital-trend] polyline')
    expect(lines).toHaveLength(2)
    expect(lines[1]!.getAttribute('stroke-dasharray')).toBeTruthy()
    // Two readings: no line, only how many.
    expect(rr!.querySelector('svg[data-vital-trend]')).toBeNull()
    expect(rr!.querySelector('[data-vital-trend-text]')!.textContent).toBe('One reading')
  })

  it('gives screen readers one sentence per sign instead of the visible pieces', async () => {
    stub(async () => page(vitalsData))
    const el = await open()
    const [bp, hr] = tiles(el)
    expect(hr!.querySelector('[data-vital-sentence]')!.className).toContain('sr-only')
    expect(hr!.querySelector('[data-vital-sentence]')!.textContent).toBe('72 per minute, taken 2 hours ago, trend rising over 5 readings.')
    expect(bp!.querySelector('[data-vital-sentence]')!.textContent).toBe(
      '142 over 84 millimeters of mercury, taken 3 hours ago, systolic rising, diastolic rising over 3 readings, abnormal.',
    )
    for (const t of tiles(el)) {
      for (const part of t.querySelectorAll('[data-vital-value], [data-vital-when], [data-vital-trend-text], svg')) {
        expect(part.closest('[aria-hidden="true"]')).not.toBeNull()
      }
      // The name stays a link anyone can reach.
      expect(t.querySelector('a')!.closest('[aria-hidden="true"]')).toBeNull()
    }
  })

  it('says when the summary covers only the most recent readings', async () => {
    stub(async () => page(vitalsData, 120))
    const el = await open()
    expect(card(el).querySelector('[data-vitals-partial]')!.textContent).toBe('From the 9 most recent readings.')
  })

  it('does not hold up the record while it loads', async () => {
    stub(() => new Promise(() => {}))
    const el = await open()
    expect(el.querySelector('#page-title')!.textContent).toContain('Jane Doe')
    expect(el.querySelector('#demo-title')).not.toBeNull()
    const loading = card(el).querySelector('[data-vitals-loading]')!
    expect(loading.getAttribute('aria-busy')).toBe('true')
    expect(loading.getAttribute('aria-label')).toBe('Loading vital signs')
  })

  it('says when there are none', async () => {
    stub(async () => page([heart(1, 70)].map((o) => ({ ...o, status: 'entered-in-error' as const }))))
    const el = await open()
    expect(card(el).querySelector('[data-vitals-empty]')!.textContent).toBe('No vital signs recorded yet.')
    expect(tiles(el)).toHaveLength(0)
  })

  it('reports a failure in the card only, and tries again', async () => {
    const { signs } = stub(async () => {
      throw new ApiError({ type: 'about:blank', title: 'Service Unavailable', status: 503, code: 'unavailable', detail: 'Down.' })
    })
    const el = await open()
    const c = card(el)
    expect(c.querySelector('[data-vitals-error]')!.textContent).toContain('Vital signs could not be loaded.')
    expect(el.querySelector('[role="alert"]')).toBeNull()
    expect(el.querySelector('#demo-title')).not.toBeNull()
    expect(el.querySelector('[data-latest-value]')!.textContent).toBe('72 /min')

    signs.mockResolvedValue(page(vitalsData))
    byText(c, 'button', 'Try again')!.click()
    await settle()
    expect(signs).toHaveBeenCalledTimes(2)
    expect(tiles(el)).toHaveLength(3)
  })

  it('makes no vital signs request on the Observations tab, and one when the overview opens', async () => {
    const { signs } = stub(async () => page(vitalsData))
    const el = await open(`/patients/${ID}?tab=observations`)
    expect(signs).not.toHaveBeenCalled()
    el.querySelector<HTMLButtonElement>('#tab-overview')!.click()
    await settle()
    expect(signs).toHaveBeenCalledTimes(1)
    // Going back and forth does not ask again.
    el.querySelector<HTMLButtonElement>('#tab-observations')!.click()
    await settle()
    el.querySelector<HTMLButtonElement>('#tab-overview')!.click()
    await settle()
    expect(signs).toHaveBeenCalledTimes(1)
    expect(tiles(el)).toHaveLength(3)
  })

  it('shades the normal range on the line, marks readings outside it, and says both', async () => {
    const range = [{ low: { value: 60, unit: '/min' }, high: { value: 100, unit: '/min' } }]
    const hr = (hours: number, value: number) => reading('8867-4', 'Heart rate', hours, { valueQuantity: { value, unit: '/min' }, referenceRange: range })
    stub(async () => page([hr(2, 72), hr(30, 104), hr(60, 58), hr(90, 80)]))
    const el = await open()
    const [tile] = tiles(el)
    const line = tile!.querySelector('svg[data-vital-trend]')!
    expect(line.querySelectorAll('[data-range-band]')).toHaveLength(1)
    expect(line.querySelectorAll('[data-out-of-range]')).toHaveLength(2)
    const text = tile!.querySelector('[data-vital-range]')!
    expect(text.closest('[aria-hidden="true"]')).not.toBeNull()
    expect([...text.children].map((c) => c.textContent!.trim())).toEqual(['Normal 60 to 100', '1 above', '1 below'])
    expect([...text.querySelectorAll('[data-vital-outside] svg')].map((s) => s.getAttribute('data-key'))).toEqual(['high', 'low'])
    expect(tile!.querySelector('[data-vital-sentence]')!.textContent).toBe(
      '72 per minute, taken 2 hours ago, trend falling over 4 readings, normal range 60 to 100 per minute, 2 of 4 readings outside it.',
    )
  })

  it('draws no band and says no range when none is recorded', async () => {
    stub(async () => page(vitalsData))
    const el = await open()
    expect(card(el).querySelector('[data-range-band]')).toBeNull()
    expect(card(el).querySelector('[data-vital-range]')).toBeNull()
  })
})
