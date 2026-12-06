import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import type { AuditEvent, Observation, Patient } from '@/api/types'
import { OBSERVATION_STATUSES } from '@/api/types'
import { observationStatusLabel, sentenceCase } from '@/lib/format'
import { resetHealth } from '@/lib/health'
import { admin, openInLayout, pageOf } from '@/test/layout'
import { byText, mount, type Mounted } from '@/test/mount'
import ObservationStatus from '@/components/ObservationStatus.vue'
import AuditView from './AuditView.vue'
import LoginView from './LoginView.vue'
import ObservationsView from './ObservationsView.vue'
import PatientDetailView from './PatientDetailView.vue'

// Copy shown to users is in American English. Only labels change: values the
// API sends or reads, such as the FHIR status "cancelled", stay as they are.

let mounted: Mounted | undefined

beforeEach(() => {
  vi.spyOn(api.health, 'ready').mockResolvedValue({ ok: true, status: 'ready' })
})

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  resetHealth()
})

// Every component's source, to check the copy it ships.
const sources = import.meta.glob<string>(['../**/*.vue', '../lib/**/*.ts', '../api/**/*.ts', '../stores/**/*.ts', '!../**/*.spec.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

/** The source without comments, where British spelling does not reach users. */
function withoutComments(src: string): string {
  return src
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
}

describe('American English', () => {
  it('uses American spelling in the copy every page ships', () => {
    const british =
      /\b(authoris|organis|recognis|summaris|apologis|customis|prioritis|minimis|finalis|normalis|anonymis|colour|behaviour|honour|favourite|licence|centre|catalogue|travell|cancell(ed|ing))\w*/gi
    const found: string[] = []
    for (const [file, src] of Object.entries(sources)) {
      // The FHIR status code is spelled "cancelled" by the API: a value or a
      // key, not copy.
      const text = withoutComments(src).replace(/(['"])cancelled\1|\bcancelled(?=:)/g, '')
      for (const m of text.matchAll(british)) found.push(`${file}: ${m[0]}`)
    }
    expect(found).toEqual([])
  })

  it('says authorized staff only on the sign in page', async () => {
    mounted = await mount(LoginView)
    expect(mounted.el.textContent).toContain('Authorized staff only. Access is logged.')
  })

  it('labels the cancelled status Canceled and keeps the other labels', () => {
    expect(observationStatusLabel('cancelled')).toBe('Canceled')
    expect(observationStatusLabel('final')).toBe('Final')
    expect(OBSERVATION_STATUSES.map(observationStatusLabel)).not.toContain('Cancelled')
  })

  it('shows Canceled on the status badge', async () => {
    mounted = await mount(ObservationStatus, { status: 'cancelled' })
    expect(mounted.el.textContent?.trim()).toBe('Canceled')
  })

  it('offers Canceled as a status filter but still sends cancelled', async () => {
    vi.spyOn(api.observations, 'list').mockResolvedValue(pageOf<Observation>([], 0))
    mounted = await openInLayout('/observations', { observations: ObservationsView })
    const option = [...mounted.el.querySelectorAll<HTMLOptionElement>('#f-status option')].find((o) => o.textContent?.trim() === 'Canceled')
    expect(option?.value).toBe('cancelled')
  })
})

describe('labels and messages', () => {
  it('writes codes as sentence case labels, with acronyms upper case', () => {
    expect(sentenceCase('entered-in-error')).toBe('Entered in error')
    expect(sentenceCase('effective-period')).toBe('Effective period')
    expect(sentenceCase('nickname')).toBe('Nickname')
    expect(sentenceCase('sms')).toBe('SMS')
    expect(sentenceCase('url')).toBe('URL')
    expect(OBSERVATION_STATUSES.map(observationStatusLabel)).toEqual([
      'Registered',
      'Preliminary',
      'Final',
      'Amended',
      'Corrected',
      'Canceled',
      'Entered in error',
      'Unknown',
    ])
  })

  it('shows Entered in error on the status badge', async () => {
    mounted = await mount(ObservationStatus, { status: 'entered-in-error' })
    expect(mounted.el.textContent?.trim()).toBe('Entered in error')
  })

  it('labels contact kinds SMS and URL on a patient record, and name uses in sentence case', async () => {
    const id = '11111111-1111-4111-8111-111111111111'
    const jane: Patient = {
      id,
      active: true,
      name: [{ use: 'official', given: ['Jane'], family: 'Doe' }],
      gender: 'female',
      telecom: [
        { system: 'sms', value: '555-0101', use: 'mobile' },
        { system: 'url', value: 'https://example.com/jane', use: 'work' },
      ],
      createdAt: '',
      updatedAt: '',
    }
    vi.spyOn(api.patients, 'get').mockResolvedValue(jane)
    vi.spyOn(api.patients, 'observations').mockResolvedValue(pageOf<Observation>([], 0))
    mounted = await openInLayout(`/patients/${id}`, { 'patients/:id': PatientDetailView })
    const text = mounted.el.textContent!
    expect(text).toContain('SMS')
    expect(text).toContain('URL')
    expect(text).not.toMatch(/\bSms\b|\bUrl\b/)
    expect(text).toContain('Official name')
  })

  it('suggests the same next step as the observations list when audit filters match nothing', async () => {
    vi.spyOn(api.users, 'list').mockResolvedValue(pageOf([admin]))
    vi.spyOn(api.audit, 'list').mockResolvedValue(pageOf<AuditEvent>([], 0))
    mounted = await openInLayout('/audit?resourceType=user', { audit: AuditView })
    expect(mounted.el.textContent).toContain('No matching audit events')
    expect(mounted.el.textContent).toContain('Try widening the date range or removing a filter.')
  })

  it('names the failure in the sign in alert as other forms do', async () => {
    vi.spyOn(api.auth, 'login').mockRejectedValue(new Error('The email address or password is incorrect.'))
    mounted = await mount(LoginView)
    const email = mounted.el.querySelector<HTMLInputElement>('input[type="email"]')!
    email.value = 'jane@example.com'
    email.dispatchEvent(new Event('input'))
    const password = mounted.el.querySelector<HTMLInputElement>('input[type="password"]')!
    password.value = 'not-the-password'
    password.dispatchEvent(new Event('input'))
    mounted.el.querySelector('form')!.requestSubmit()
    await new Promise((r) => setTimeout(r, 0))
    await new Promise((r) => setTimeout(r, 0))
    expect(byText(mounted.el, '[role="alert"]', 'Could not sign in')).toBeTruthy()
    expect(mounted.el.textContent).not.toContain('Sign in failed')
  })

  it('tells screen readers the same as the visible text when a patient search fails', async () => {
    const src = Object.entries(sources).find(([f]) => f.endsWith('/PatientPicker.vue'))![1]
    const visible = 'The search failed. Check your connection and try again.'
    // The visible line and the live status say the same thing.
    expect(src.split(visible).length - 1).toBe(2)
  })
})
