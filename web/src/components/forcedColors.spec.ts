import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { api } from '@/api'
import { flush, mount, type Mounted } from '@/test/mount'
import AppLayout from '@/layouts/AppLayout.vue'
import auditView from '@/views/AuditView.vue?raw'
import observationsView from '@/views/ObservationsView.vue?raw'
import healthBadge from './HealthBadge.vue?raw'
import patientPicker from './PatientPicker.vue?raw'
import StatusBadge from './StatusBadge.vue'

// Windows high contrast (forced-colors: active) replaces colours with the
// system's, and drops background fills and box shadows. Anything that shows
// a state or an edge only by a fill or a ring needs something the system
// still draws: a border, an outline, or a system colour such as Highlight.

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

const classesOf = (el: Element) => el.className.split(/\s+/)

describe('forced colors', () => {
  it('marks the current page in the main nav with a Highlight bar, not only a fill', async () => {
    vi.spyOn(api.health, 'ready').mockResolvedValue({ ok: true, status: 'ready' })
    mounted = await mount(AppLayout, {}, {}, [
      { path: '/', component: { render: () => h('h1', { id: 'page-title', tabindex: -1 }, 'Dashboard') } },
      { path: '/:rest(.*)*', component: { render: () => null } },
    ])
    await mounted.router.push('/')
    await flush()
    const links = [...mounted.el.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Main"] a')]
    const current = links.filter((a) => a.getAttribute('aria-current') === 'page')
    expect(current).toHaveLength(1)
    expect(classesOf(current[0]!)).toEqual(expect.arrayContaining(['forced-colors:before:bg-[color:Highlight]', 'forced-colors:before:w-1']))
    for (const a of links) if (a !== current[0]) expect(a.className).not.toContain('Highlight')
  })

  it('outlines a status badge and draws its dot in the text colour', async () => {
    mounted = await mount(StatusBadge, { tone: 'success', dot: true }, { default: () => 'Active' })
    const badge = mounted.el.firstElementChild!
    expect(classesOf(badge)).toEqual(expect.arrayContaining(['forced-colors:outline', 'forced-colors:-outline-offset-1']))
    expect(classesOf(badge.querySelector('[aria-hidden="true"]')!)).toContain('forced-colors:bg-[color:CanvasText]')
  })

  it('outlines the health badge, draws its dot and drops the ping', () => {
    expect(healthBadge).toContain('ring-1 ring-inset forced-colors:outline forced-colors:-outline-offset-1')
    expect(healthBadge).toMatch(/motion-safe:animate-ping forced-colors:hidden/)
    expect(healthBadge).toContain("'relative inline-flex size-2 rounded-full forced-colors:bg-[color:CanvasText]'")
  })

  it('outlines the option the arrow keys are on in the patient picker', () => {
    const active = /i === active \? '([^']*)'/.exec(patientPicker)![1]!.split(/\s+/)
    expect(active).toEqual(expect.arrayContaining(['forced-colors:outline-2', 'forced-colors:-outline-offset-2', 'forced-colors:outline-[color:Highlight]']))
  })

  it('outlines the count of active filters on the Filters button', () => {
    for (const source of [auditView, observationsView]) {
      const chip = /<span v-if="activeFilters" class="([^"]*)"/.exec(source)![1]!.split(/\s+/)
      expect(chip).toEqual(expect.arrayContaining(['bg-brand-600', 'forced-colors:outline', 'forced-colors:-outline-offset-1']))
    }
  })
})
