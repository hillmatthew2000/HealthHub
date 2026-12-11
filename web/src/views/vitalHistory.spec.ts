import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { RouterView } from 'vue-router'
import { api, ApiError } from '@/api'
import type { Observation, Page, Patient, UserInfo } from '@/api/types'
import { resetUnsavedChanges } from '@/lib/unsavedChanges'
import { useAuthStore } from '@/stores/auth'
import { byText, flush, mount, type Mounted } from '@/test/mount'
import ObservationFormView from './ObservationFormView.vue'
import PatientDetailView from './PatientDetailView.vue'
import VitalHistoryView from './VitalHistoryView.vue'

let mounted: Mounted | undefined

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false
  }
})

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  resetUnsavedChanges()
})

const ID = '11111111-1111-4111-8111-111111111111'
const LOINC = 'http://loinc.org'
const jane: Patient = { id: ID, active: true, name: [{ given: ['Jane'], family: 'Doe' }], gender: 'female', createdAt: '', updatedAt: '' }
const admin: UserInfo = { id: 'u1', email: 'avery@example.com', firstName: 'Avery', lastName: 'Admin', roles: ['admin'], active: true, createdAt: '2026-09-01T00:00:00Z' }
const page = (data: Observation[], total = data.length, p = 1): Page<Observation> => ({ data, page: p, limit: 100, total, totalPages: Math.ceil(total / 100) || 1 })

let n = 0
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
const heart = (days: number, value: number, over: Partial<Observation> = {}): Observation => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  status: 'final',
  category: [{ coding: [{ code: 'vital-signs' }] }],
  code: { coding: [{ system: LOINC, code: '8867-4', display: 'Heart rate' }] },
  subject: { reference: `Patient/${ID}` },
  effectiveDateTime: ago(days),
  valueQuantity: { value, unit: '/min' },
  createdAt: '',
  updatedAt: '',
  ...over,
})
const normal = [{ low: { value: 60, unit: '/min' }, high: { value: 100, unit: '/min' } }]
const readings = () => [
  heart(0, 72, { referenceRange: normal }),
  heart(10, 104, { interpretation: [{ coding: [{ code: 'H' }] }] }),
  heart(20, 58),
  heart(30, 80),
  heart(5, 150, { status: 'entered-in-error' }),
]

const settle = async () => {
  await new Promise((r) => setTimeout(r, 0))
  await flush()
}

async function open(path: string) {
  const Shell = { render: () => h(RouterView) }
  mounted = await mount(Shell, {}, {}, [
    { path: '/', component: { render: () => null } },
    { path: '/patients/:id/vitals/:code', component: VitalHistoryView, props: true },
    { path: '/patients/:id', component: PatientDetailView, props: true },
    { path: '/observations/:id', component: ObservationFormView, props: true },
    { path: '/:rest(.*)*', component: { render: () => null } },
  ])
  useAuthStore().applySession({ token: 't', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), user: admin })
  await mounted.router.push(path)
  await settle()
  return mounted.el
}

const historyPath = `/patients/${ID}/vitals/8867-4?system=${LOINC}`

describe('vital sign history page', () => {
  it('asks for the sign by system and code, and shows a chart and every reading', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const list = vi.spyOn(api.patients, 'observations').mockResolvedValue(page(readings()))
    const el = await open(historyPath)

    expect(list).toHaveBeenCalledTimes(1)
    expect(list).toHaveBeenCalledWith(ID, { category: 'vital-signs', code: `${LOINC}|8867-4`, limit: 100, page: 1 })
    expect(el.querySelector('h1')!.textContent!.trim()).toBe('Heart rate')
    expect(el.textContent).toContain('Vital sign history for Jane Doe.')

    // Back to the record, named for the patient.
    const back = el.querySelector<HTMLAnchorElement>('[data-back]')!
    expect(back.getAttribute('href')).toBe(`/patients/${ID}`)
    expect(back.textContent!.trim()).toBe('Jane Doe')

    // The chart is drawn for sighted users; its caption says it in words.
    const figure = el.querySelector('figure[data-history-chart]')!
    expect(figure.querySelector('svg')!.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(figure.querySelectorAll('[data-range-band]')).toHaveLength(1)
    expect(figure.querySelectorAll('[data-out-of-range]')).toHaveLength(2)
    const summary = figure.querySelector('figcaption [data-chart-summary]')!.textContent!
    expect(summary).toContain('4 readings from')
    expect(summary).toContain('Normal range 60 to 100 /min: 1 above it, 1 below it.')
    const legend = [...figure.querySelectorAll('[data-chart-legend] li')].map((li) => li.textContent!.trim())
    expect(legend).toEqual(['Normal range 60 to 100 /min', 'Above the normal range', 'Below the normal range'])

    // Every reading, newest first, each a link to its observation.
    const rows = [...el.querySelectorAll<HTMLElement>('tr[data-reading]')]
    expect(rows).toHaveLength(4)
    expect(rows.map((r) => r.querySelector('[data-reading-value]')!.textContent)).toEqual(['72', '104', '58', '80'])
    expect(rows.map((r) => r.querySelector('[data-reading-range]')!.textContent!.trim())).toEqual(['Within', 'Above', 'Below', 'Within'])
    // The out of range cells carry a triangle as well as the word.
    expect(rows[1]!.querySelector('[data-reading-range] svg[data-key="high"]')).not.toBeNull()
    expect(rows[1]!.textContent).toContain('Abnormal')
    expect(el.querySelector('caption')!.textContent).toBe('Heart rate readings, newest first')
    expect(el.querySelector('[data-readings-count]')!.textContent!.trim()).toBe('4 readings')
    expect(el.querySelector('[data-excluded]')!.textContent!.trim()).toBe('1 reading entered in error or canceled is not shown.')
  })

  it('links each reading to its own observation', async () => {
    const list = readings()
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page(list))
    const el = await open(historyPath)
    const hrefs = [...el.querySelectorAll('tr[data-reading] a')].map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual([list[0], list[1], list[2], list[3]].map((o) => `/observations/${o!.id}`))
  })

  it('asks by the bare code when the link has no system, and leaves the range column out without ranges', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const list = vi.spyOn(api.patients, 'observations').mockResolvedValue(page([heart(0, 72), heart(1, 70)]))
    const el = await open(`/patients/${ID}/vitals/8867-4`)
    expect(list).toHaveBeenCalledWith(ID, { category: 'vital-signs', code: '8867-4', limit: 100, page: 1 })
    expect(el.querySelector('[data-reading-range]')).toBeNull()
    expect(el.querySelector('[data-range-band]')).toBeNull()
    expect(el.querySelector('[data-no-range]')!.textContent).toBe('No normal range is recorded with these readings.')
  })

  it('lists a single reading without a chart', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page([heart(0, 72)]))
    const el = await open(historyPath)
    expect(el.querySelector('figure')).toBeNull()
    expect(el.querySelector('[data-no-chart]')!.textContent).toContain('two or more numeric readings')
    expect(el.querySelectorAll('tr[data-reading]')).toHaveLength(1)
    expect(el.querySelector('[data-readings-count]')!.textContent!.trim()).toBe('1 reading')
  })

  it('says when there are no readings, with a way back', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page([]))
    const el = await open(historyPath)
    expect(el.querySelector('h1')!.textContent!.trim()).toBe('Vital sign history')
    const empty = el.querySelector('[data-history-empty]')!
    expect(empty.textContent).toContain('No readings recorded yet')
    expect(empty.textContent).toContain('No readings of this vital sign are recorded for Jane Doe.')
    expect(byText(empty, 'a', 'Back to the record')!.getAttribute('href')).toBe(`/patients/${ID}`)
    expect(el.querySelector('table')).toBeNull()
  })

  it('shows placeholders while loading, then the page', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    let release!: (p: Page<Observation>) => void
    vi.spyOn(api.patients, 'observations').mockReturnValue(new Promise((r) => (release = r)))
    const el = await open(historyPath)
    const busy = el.querySelector('[aria-busy="true"]')!
    expect(busy.getAttribute('aria-label')).toBe('Loading vital sign history')
    // The back link already names the patient.
    expect(el.querySelector('[data-back]')!.textContent!.trim()).toBe('Jane Doe')
    release(page(readings()))
    await settle()
    expect(el.querySelector('[aria-busy="true"]')).toBeNull()
    expect(el.querySelectorAll('tr[data-reading]')).toHaveLength(4)
  })

  it('offers Try again when the readings fail, and a missing patient says so', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const unavailable = new ApiError({ type: 'about:blank', title: 'Service Unavailable', status: 503, code: 'unavailable', detail: 'Try again shortly.', requestId: 'r' })
    const list = vi.spyOn(api.patients, 'observations').mockRejectedValueOnce(unavailable).mockResolvedValue(page(readings()))
    const el = await open(historyPath)
    expect(el.textContent).toContain('The readings could not be loaded')
    byText<HTMLButtonElement>(el, 'button', 'Try again')!.click()
    await settle()
    expect(list).toHaveBeenCalledTimes(2)
    expect(el.querySelectorAll('tr[data-reading]')).toHaveLength(4)

    mounted!.unmount()
    vi.spyOn(api.patients, 'get').mockRejectedValue(new ApiError({ type: 'about:blank', title: 'Not Found', status: 404, code: 'not_found', detail: 'No such patient.', requestId: 'r' }))
    const el2 = await open(historyPath)
    expect(el2.textContent).toContain('Patient not found')
    expect(el2.querySelector('#page-title')!.textContent).toBe('Vital sign history')
  })

  it('loads older readings a page at a time, and says how many show', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const first = Array.from({ length: 100 }, (_, i) => heart(i, 60 + (i % 30)))
    const second = Array.from({ length: 30 }, (_, i) => heart(100 + i, 70))
    const list = vi
      .spyOn(api.patients, 'observations')
      .mockImplementation(async (_id, q) => (q?.page === 2 ? page(second, 130, 2) : page(first, 130)))
    const el = await open(historyPath)
    expect(el.querySelector('[data-readings-count]')!.textContent!.trim()).toBe('Newest 100 of 130')
    expect(el.querySelectorAll('tr[data-reading]')).toHaveLength(100)
    byText<HTMLButtonElement>(el, 'button', 'Show older readings')!.click()
    await settle()
    expect(list).toHaveBeenLastCalledWith(ID, { category: 'vital-signs', code: `${LOINC}|8867-4`, limit: 100, page: 2 })
    expect(el.querySelectorAll('tr[data-reading]')).toHaveLength(130)
    expect(el.querySelector('[aria-live="polite"]')!.textContent).toBe('Showing 130 of 130 readings.')
    expect(byText(el, 'button', 'Show older readings')).toBeUndefined()
    expect(el.querySelector('[data-readings-count]')!.textContent!.trim()).toBe('130 readings')
  })

  it('shows the nearest reading under the pointer, hidden from screen readers', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page(readings()))
    const el = await open(historyPath)
    const svg = el.querySelector('figure svg')!
    svg.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 0 }))
    await flush()
    const tip = el.querySelector('[data-chart-tip]')!
    // The oldest reading is at the left edge.
    expect(tip.textContent).toContain('80 /min')
    expect(tip.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(el.querySelector('[data-crosshair]')).not.toBeNull()
    svg.dispatchEvent(new MouseEvent('pointerleave'))
    await flush()
    expect(el.querySelector('[data-chart-tip]')).toBeNull()
  })
})

describe('time range on the history page', () => {
  const radios = (el: HTMLElement) => [...el.querySelectorAll<HTMLInputElement>('[data-range-control] input[type="radio"]')]
  const choose = async (el: HTMLElement, label: string) => {
    const input = radios(el).find((r) => r.closest('label')!.textContent!.trim() === label)!
    input.click()
    await settle()
    await settle()
  }
  const values = (el: HTMLElement) => [...el.querySelectorAll('tr[data-reading] [data-reading-value]')].map((v) => v.textContent)
  const query = () => mounted!.router.currentRoute.value.query

  it('is a named group of radio buttons, on All until another is chosen', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page(readings()))
    const el = await open(historyPath)
    const group = el.querySelector('fieldset[data-range-control]')!
    expect(group.querySelector('legend')!.textContent).toBe('Time range')
    expect(radios(el).map((r) => r.closest('label')!.textContent!.trim())).toEqual(['7 days', '30 days', '90 days', '1 year', 'All'])
    expect(new Set(radios(el).map((r) => r.name)).size).toBe(1)
    expect(radios(el).find((r) => r.checked)!.value).toBe('all')
    // Hidden on paper, where the readings count says the range instead.
    expect(group.classList.contains('segmented')).toBe(true)
  })

  it('narrows the chart and the table to the range, keeps it in the query, and loads nothing more', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const list = vi.spyOn(api.patients, 'observations').mockResolvedValue(page(readings()))
    const el = await open(historyPath)
    expect(values(el)).toEqual(['72', '104', '58', '80'])

    await choose(el, '7 days')
    expect(query()).toEqual({ system: LOINC, range: '7d' })
    expect(values(el)).toEqual(['72'])
    expect(el.querySelector('[data-readings-count]')!.textContent!.trim()).toBe('1 reading in the last 7 days')
    // One reading makes no chart.
    expect(el.querySelector('[data-no-chart]')).not.toBeNull()
    expect(el.querySelector('caption')!.textContent).toBe('Heart rate readings in the last 7 days, newest first')
    // The reading entered in error 5 days ago falls in the range, so it is counted.
    expect(el.querySelector('[data-excluded]')!.textContent).toContain('1 reading entered in error')

    await choose(el, '30 days')
    expect(query().range).toBe('30d')
    expect(values(el)).toEqual(['72', '104', '58'])
    expect(el.querySelector('[data-chart-summary]')!.textContent).toContain('3 readings from')
    expect(el.querySelector('[data-readings-count]')!.textContent!.trim()).toBe('3 readings in the last 30 days')

    // All takes the range out of the query.
    await choose(el, 'All')
    expect(query()).toEqual({ system: LOINC })
    expect(values(el)).toEqual(['72', '104', '58', '80'])
    expect(list).toHaveBeenCalledTimes(1)
  })

  it('opens on the range in the query, and on All for one it does not know', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page(readings()))
    const el = await open(`${historyPath}&range=30d`)
    expect(radios(el).find((r) => r.checked)!.value).toBe('30d')
    expect(values(el)).toEqual(['72', '104', '58'])

    mounted!.unmount()
    const el2 = await open(`${historyPath}&range=fortnight`)
    expect(radios(el2).find((r) => r.checked)!.value).toBe('all')
    expect(values(el2)).toHaveLength(4)
  })

  it('keeps the range when going back from a reading', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'list').mockResolvedValue({ data: [jane], page: 1, limit: 100, total: 1, totalPages: 1 })
    const list = readings()
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page(list))
    vi.spyOn(api.observations, 'get').mockResolvedValue(list[0]!)
    const el = await open(historyPath)
    await choose(el, '30 days')
    el.querySelector<HTMLAnchorElement>('tr[data-reading] a')!.click()
    await settle()
    expect(mounted!.router.currentRoute.value.path).toBe(`/observations/${list[0]!.id}`)
    mounted!.router.back()
    await settle()
    await settle()
    expect(query().range).toBe('30d')
    expect(radios(mounted!.el).find((r) => r.checked)!.value).toBe('30d')
    expect(values(mounted!.el)).toEqual(['72', '104', '58'])
  })

  it('loads older pages until the readings reach the start of a wider range', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    // A reading a day for 400 days, a hundred to a page.
    const all = Array.from({ length: 400 }, (_, i) => heart(i + 1, 70))
    let release: (() => void) | undefined
    const list = vi.spyOn(api.patients, 'observations').mockImplementation(async (_id, q) => {
      const p = q?.page ?? 1
      if (p === 2) await new Promise<void>((r) => (release = r))
      return page(all.slice((p - 1) * 100, p * 100), 400, p)
    })
    const el = await open(historyPath)

    // 90 days are on the first page: nothing more to load, and no Show older readings.
    await choose(el, '90 days')
    expect(list).toHaveBeenCalledTimes(1)
    expect(el.querySelector('[data-readings-count]')!.textContent!.trim()).toBe('89 readings in the last 90 days')
    expect(byText(el, 'button', 'Show older readings')).toBeUndefined()

    // A year needs older pages. Placeholders show meanwhile.
    await choose(el, '1 year')
    const busy = el.querySelector('[data-range-loading]')!
    expect(busy.getAttribute('aria-busy')).toBe('true')
    expect(busy.getAttribute('aria-label')).toBe('Loading readings from the last year')
    expect(el.querySelector('tr[data-reading]')).toBeNull()
    release!()
    for (let i = 0; i < 4; i++) await settle()
    // Up to the page whose oldest reading is older than a year, and no further.
    expect(list.mock.calls.map((c) => c[1]?.page)).toEqual([1, 2, 3, 4])
    expect(el.querySelector('[data-range-loading]')).toBeNull()
    const start = new Date()
    start.setFullYear(start.getFullYear() - 1)
    const inYear = all.filter((o) => Date.parse(o.effectiveDateTime) >= start.getTime()).length
    expect(inYear).toBeGreaterThan(360)
    expect(el.querySelectorAll('tr[data-reading]')).toHaveLength(inYear)
    expect(el.querySelector('[data-readings-count]')!.textContent!.trim()).toBe(`${inYear} readings in the last year`)
    expect(byText(el, 'button', 'Show older readings')).toBeUndefined()

    // Every page is loaded now, so All lists them all.
    await choose(el, 'All')
    expect(el.querySelector('[data-readings-count]')!.textContent!.trim()).toBe('400 readings')
  })

  it('says when a range has no readings, with the latest date and a way to every reading', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page([heart(40, 72), heart(50, 70)]))
    const el = await open(`${historyPath}&range=30d`)
    const empty = el.querySelector('[data-range-empty]')!
    expect(empty.textContent).toContain('No readings in the last 30 days')
    expect(empty.textContent).toContain('The latest reading for Jane Doe was taken on')
    // Still the sign's page: its name, and the control to pick another range.
    expect(el.querySelector('h1')!.textContent!.trim()).toBe('Heart rate')
    expect(el.querySelector('[data-range-control]')).not.toBeNull()
    expect(el.querySelector('table')).toBeNull()

    byText<HTMLButtonElement>(empty, 'button', 'Show all readings')!.click()
    await settle()
    await settle()
    expect(query()).toEqual({ system: LOINC })
    expect(el.querySelectorAll('tr[data-reading]')).toHaveLength(2)
    // The button went away with the message; focus is on the range control, now All.
    expect(document.activeElement).toBe(radios(el).find((r) => r.value === 'all'))
  })

  it('says older readings could not be loaded for a range, with Try again', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    const first = Array.from({ length: 100 }, (_, i) => heart(i * 0.1, 70))
    const second = [heart(20, 66), heart(40, 64)]
    const unavailable = new ApiError({ type: 'about:blank', title: 'Service Unavailable', status: 503, code: 'unavailable', detail: 'Try again shortly.', requestId: 'r' })
    let fail = true
    vi.spyOn(api.patients, 'observations').mockImplementation(async (_id, q) => {
      if (q?.page === 2) {
        if (fail) throw unavailable
        return page(second, 102, 2)
      }
      return page(first, 102)
    })
    const el = await open(`${historyPath}&range=30d`)
    // What is loaded shows, and the page says the rest could not be.
    expect(el.querySelector('[data-readings-count]')!.textContent!.trim()).toBe('Newest 100 in the last 30 days')
    expect(el.querySelector('[role="alert"]')!.textContent).toBe('Older readings could not be loaded.')
    fail = false
    byText<HTMLButtonElement>(el, 'button', 'Try again')!.click()
    await settle()
    await settle()
    expect(el.querySelector('[data-readings-count]')!.textContent!.trim()).toBe('101 readings in the last 30 days')
    expect(el.querySelector('[aria-live="polite"]')!.textContent).toBe('Showing 101 readings in the last 30 days.')
    expect(el.querySelector('[role="alert"]')).toBeNull()
  })
})

describe('blood pressure on the history page', () => {
  const bp = (days: number, sys: number, dia: number): Observation => ({
    ...heart(days, 0),
    code: { coding: [{ system: LOINC, code: '85354-9', display: 'Blood pressure panel' }] },
    valueQuantity: undefined,
    component: [
      { code: { coding: [{ system: LOINC, code: '8480-6' }] }, valueQuantity: { value: sys, unit: 'mm[Hg]' }, referenceRange: [{ high: { value: 130, unit: 'mm[Hg]' } }] },
      { code: { coding: [{ system: LOINC, code: '8462-4' }] }, valueQuantity: { value: dia, unit: 'mm[Hg]' }, referenceRange: [{ high: { value: 85, unit: 'mm[Hg]' } }] },
    ],
  })

  it('draws systolic and diastolic, and lists each reading as one value said "over"', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page([bp(0, 142, 84), bp(7, 138, 86), bp(40, 126, 80)]))
    const el = await open(`/patients/${ID}/vitals/85354-9?system=${LOINC}&range=30d`)
    const figure = el.querySelector('figure[data-history-chart]')!
    expect(figure.querySelectorAll('svg path[stroke-dasharray]')).toHaveLength(1)
    const legend = [...figure.querySelectorAll('[data-chart-legend] li')].map((li) => li.textContent!.trim())
    expect(legend.slice(0, 2)).toEqual(['Systolic', 'Diastolic'])
    const rows = [...el.querySelectorAll<HTMLElement>('tr[data-reading]')]
    expect(rows).toHaveLength(2)
    const value = rows[0]!.querySelector('[data-reading-value]')!
    expect(value.textContent).toBe('142/84')
    expect(value.getAttribute('aria-hidden')).toBe('true')
    expect(value.nextElementSibling!.textContent).toBe('142 over 84')
    expect(rows[0]!.querySelector('[data-reading-range]')!.textContent!.trim()).toBe('Systolic above')
    expect(rows[1]!.querySelector('[data-reading-range]')!.textContent!.trim()).toBe('Systolic above, diastolic above')
  })
})

describe('printing the history page', () => {
  it('names the patient on paper, offers Print, and draws the chart at the page width', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(page(readings()))
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    const el = await open(historyPath)
    const banner = el.querySelector('[data-print-banner]')!
    expect(banner.classList.contains('print:block')).toBe(true)
    expect(banner.textContent).toContain('HealthHub vital sign history for Jane Doe')

    const svg = () => el.querySelector('figure[data-history-chart] svg')!
    const before = svg().getAttribute('width')
    byText<HTMLButtonElement>(el, 'button', 'Print')!.click()
    await flush()
    expect(print).toHaveBeenCalledTimes(1)
    expect(banner.textContent).toContain(', printed ')
    // The chart's own print listener redraws it for paper.
    window.dispatchEvent(new Event('beforeprint'))
    await flush()
    expect(svg().getAttribute('width')).toBe('680')
    window.dispatchEvent(new Event('afterprint'))
    await flush()
    expect(svg().getAttribute('width')).toBe(before)
    // The hover tip and its guide are screen only.
    svg().dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 0 }))
    await flush()
    expect(el.querySelector('[data-chart-tip]')!.classList.contains('print:hidden')).toBe(true)
    expect(el.querySelector('[data-crosshair]')!.classList.contains('print:hidden')).toBe(true)
  })
})

describe('links to the history', () => {
  it('gives each coded sign on the overview a History link after its sentence', async () => {
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue({ ...page([heart(0, 72)], 4), limit: 1 })
    vi.spyOn(api.patients, 'vitalSigns').mockResolvedValue(page([...readings(), heart(1, 16, { code: { text: 'Pain score' }, valueQuantity: { value: 3, unit: '' } })]))
    const el = await open(`/patients/${ID}`)
    const [hr, pain] = [...el.querySelectorAll<HTMLElement>('[data-vital]')]
    const link = hr!.querySelector<HTMLAnchorElement>('[data-vital-history]')!
    expect(link.getAttribute('href')).toBe(historyPath)
    expect(link.textContent!.trim()).toBe('Heart rate History')
    expect(link.querySelector('.sr-only')!.textContent).toBe('Heart rate ')
    // After the sentence, so screen readers hear the reading first.
    const sentence = hr!.querySelector('[data-vital-sentence]')!
    expect(sentence.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // A sign known only by its text cannot be looked up by code.
    expect(pain!.querySelector('[data-vital-history]')).toBeNull()

    link.click()
    await settle()
    expect(mounted!.router.currentRoute.value.fullPath).toBe(historyPath)
  })

  it('links a vital sign observation to its history, but not a laboratory result', async () => {
    const reading = heart(0, 72)
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'list').mockResolvedValue({ data: [jane], page: 1, limit: 100, total: 1, totalPages: 1 })
    const get = vi.spyOn(api.observations, 'get').mockResolvedValue(reading)
    const el = await open(`/observations/${reading.id}`)
    await settle()
    const link = el.querySelector<HTMLAnchorElement>('[data-history-link]')!
    expect(link.getAttribute('href')).toBe(historyPath)
    expect(link.textContent!.replace(/\s+/g, ' ').trim()).toBe('History of Heart rate')

    mounted!.unmount()
    get.mockResolvedValue({ ...reading, category: [{ coding: [{ code: 'laboratory' }] }] })
    const el2 = await open(`/observations/${reading.id}`)
    await settle()
    expect(el2.querySelector('[data-history-link]')).toBeNull()
  })
})
