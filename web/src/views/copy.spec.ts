import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import type { Observation } from '@/api/types'
import { OBSERVATION_STATUSES } from '@/api/types'
import { observationStatusLabel } from '@/lib/format'
import { resetHealth } from '@/lib/health'
import { openInLayout, pageOf } from '@/test/layout'
import { mount, type Mounted } from '@/test/mount'
import ObservationStatus from '@/components/ObservationStatus.vue'
import LoginView from './LoginView.vue'
import ObservationsView from './ObservationsView.vue'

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
