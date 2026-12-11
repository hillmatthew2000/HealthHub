import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import type { Observation, Patient, UserInfo } from '@/api/types'
import { resetHealth } from '@/lib/health'
import { openInLayout, pageOf, settle } from '@/test/layout'
import { byText, type Mounted } from '@/test/mount'
import DashboardView from './DashboardView.vue'

let mounted: Mounted | undefined

beforeEach(() => {
  vi.spyOn(api.health, 'ready').mockResolvedValue({ ok: true, status: 'ready' })
})

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  resetHealth()
})

describe('dashboard totals', () => {
  it('announces the row of totals once, in one polite message, and names each card with its figure', async () => {
    let release!: () => void
    const held = new Promise<void>((r) => (release = r))
    vi.spyOn(api.patients, 'list').mockImplementation(async (q) => {
      await held
      return pageOf<Patient>([], q?.active ? 9 : 12)
    })
    vi.spyOn(api.observations, 'list').mockImplementation(async (q) => pageOf<Observation>([], q?.status ? 1 : 30))
    vi.spyOn(api.users, 'list').mockResolvedValue(pageOf<UserInfo>([], 6))
    mounted = await openInLayout('/dash', { dash: DashboardView })
    const el = mounted.el

    // While loading: no "Loading" label on each placeholder, one status for the row.
    expect(el.querySelectorAll('[aria-label="Loading"]')).toHaveLength(0)
    const status = el.querySelector('[data-stats-status]')!
    expect(status.getAttribute('role')).toBe('status')
    expect(status.textContent).toBe('Loading totals.')
    expect(el.querySelector('section[aria-label="Totals"]')!.getAttribute('aria-busy')).toBe('true')
    const cards = () => [...el.querySelectorAll<HTMLAnchorElement>('section[aria-label="Totals"] a')]
    expect(cards()[0]!.getAttribute('aria-label')).toBe('Patients: loading')
    expect(cards()[0]!.querySelector('.skeleton')!.getAttribute('aria-hidden')).toBe('true')

    release()
    await settle()
    expect(status.textContent).toBe('Totals loaded. Patients 12, Active patients 9, Observations 30, Staff accounts 6.')
    expect(el.querySelector('section[aria-label="Totals"]')!.getAttribute('aria-busy')).toBe('false')
    expect(cards().map((a) => a.getAttribute('aria-label'))).toEqual([
      'Patients: 12, 3 inactive',
      'Active patients: 9, 75% of all records',
      'Observations: 30, 1 preliminary',
      'Staff accounts: 6, including deactivated',
    ])
  })

  it('says which totals could not load', async () => {
    vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf<Patient>([], 2))
    vi.spyOn(api.observations, 'list').mockResolvedValue(pageOf<Observation>([], 0))
    vi.spyOn(api.users, 'list').mockRejectedValue(new Error('offline'))
    mounted = await openInLayout('/dash', { dash: DashboardView })
    await settle()
    expect(mounted.el.querySelector('[data-stats-status]')!.textContent).toContain('Staff accounts unavailable.')
    expect(byText(mounted.el, 'a', 'Staff accounts')!.getAttribute('aria-label')).toBe('Staff accounts: unavailable')
  })

  it('keeps View all beside the Recent observations title, so it never wraps indented under it', async () => {
    vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf<Patient>([], 2))
    vi.spyOn(api.observations, 'list').mockResolvedValue(pageOf<Observation>([], 0))
    vi.spyOn(api.users, 'list').mockResolvedValue(pageOf<UserInfo>([], 1))
    mounted = await openInLayout('/dash', { dash: DashboardView })
    await settle()
    const header = mounted.el.querySelector('[data-recent-header]')!
    expect(header.classList).toContain('flex-nowrap')
    expect(header.firstElementChild!.classList).toContain('min-w-0')
    expect(byText(header, 'a', 'View all')!.classList).toContain('shrink-0')
  })
})
