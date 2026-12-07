import { afterEach, describe, expect, it, vi } from 'vitest'
import css from '../style.css?inline'
import { api } from '@/api'
import type { AuditEvent, Observation, Patient, UserInfo } from '@/api/types'
import { resetHealth } from '@/lib/health'
import { openInLayout, pageOf } from '@/test/layout'
import { type Mounted } from '@/test/mount'
import { ruleText } from '@/test/styles'
import dashboard from './DashboardView.vue?raw'
import passwordInput from '@/components/PasswordInput.vue?raw'
import toastHost from '@/components/ToastHost.vue?raw'
import AuditView from './AuditView.vue'
import ObservationsView from './ObservationsView.vue'
import PatientsView from './PatientsView.vue'
import UsersView from './UsersView.vue'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  resetHealth()
})

const ID = '11111111-1111-4111-8111-111111111111'
const jane: Patient = { id: ID, active: true, name: [{ given: ['Jane'], family: 'Doe' }], gender: 'female', createdAt: '', updatedAt: '' }
const reading: Observation = {
  id: '22222222-2222-4222-8222-222222222222',
  status: 'final',
  code: { text: 'Heart rate' },
  subject: { reference: `Patient/${ID}` },
  effectiveDateTime: '2026-12-06T20:48:00Z',
  valueQuantity: { value: 72, unit: '/min' },
  createdAt: '',
  updatedAt: '',
}
const parker: UserInfo = {
  id: 'p2',
  email: 'parker@example.com',
  firstName: 'Parker',
  lastName: 'Practitioner',
  roles: ['practitioner'],
  active: true,
  createdAt: '2026-09-01T00:00:00Z',
}

describe('rows that open a record', () => {
  it('stretch the main link over the row, with other links and buttons above it', () => {
    expect(ruleText(css, '.table-base tbody tr.row-link')).toMatch(/position: relative;/)
    const after = ruleText(css, '.row-link-target::after')
    expect(after).toMatch(/content: '';/)
    expect(after).toMatch(/position: absolute;/)
    expect(after).toMatch(/inset: 0px;/)
    expect(ruleText(css, '.row-link :is(a, button):not(.row-link-target)')).toMatch(/position: relative;\s*z-index: 1;/)
  })

  it('tint on hover, press and keyboard focus, and ring the whole row with the keyboard', () => {
    const row = ruleText(css, '.table-base tbody tr.row-link')
    expect(row).toMatch(/&:hover \{\s*@media \(hover: hover\) \{\s*background-color: var\(--color-slate-50\);/)
    expect(row).toMatch(/&:active \{\s*background-color: var\(--color-slate-100\);/)
    expect(row).toMatch(/&:has\(\*:is\(\.row-link-target:focus-visible\)\) \{\s*background-color: var\(--color-slate-50\);/)
    // The ring moves from the name to the row. It is written out in full:
    // the link's own outline style is none, which Tailwind's outline
    // variable would hand down to the pseudo element.
    expect(ruleText(css, '.row-link-target:focus-visible')).toMatch(/outline-style: none;/)
    expect(ruleText(css, '.row-link-target:focus-visible::after')).toMatch(/outline: 2px solid var\(--color-brand-600\);\s*outline-offset: -2px;/)
    expect(ruleText(css, '.dark .row-link-target:focus-visible::after')).toMatch(/outline-color: var\(--color-brand-400\);/)
  })

  it('are the patient, observation and user rows, but not audit events, which open nothing', async () => {
    vi.spyOn(api.health, 'ready').mockResolvedValue({ ok: true, status: 'ready' })
    vi.spyOn(api.patients, 'list').mockResolvedValue(pageOf([jane]))
    vi.spyOn(api.observations, 'list').mockResolvedValue(pageOf([reading]))
    vi.spyOn(api.users, 'list').mockResolvedValue(pageOf([parker]))
    const event: AuditEvent = { id: 1, occurredAt: '2026-12-06T20:48:00Z', action: 'read', resourceType: 'patient', resourceIds: [ID] }
    vi.spyOn(api.audit, 'list').mockResolvedValue(pageOf([event]))
    const pages = [
      ['/patients', PatientsView, 'Jane Doe'],
      ['/observations', ObservationsView, 'Heart rate'],
      ['/users', UsersView, 'Parker Practitioner'],
    ] as const
    for (const [path, page, name] of pages) {
      mounted = await openInLayout(path, { [path.slice(1)]: page })
      const row = mounted.el.querySelector('tbody tr')!
      expect(row.className, path).toBe('row-link')
      const targets = row.querySelectorAll('.row-link-target')
      expect(targets, path).toHaveLength(1)
      expect(targets[0]!.textContent!.trim(), path).toBe(name)
      mounted.unmount()
      mounted = undefined
    }
    mounted = await openInLayout('/audit', { audit: AuditView })
    const row = mounted.el.querySelector('tbody tr')!
    expect(row.className).toBe('row-hover')
    expect(row.querySelector('.row-link-target')).toBeNull()
  })
})

describe('pressed and hover states', () => {
  it('takes each button a step darker while pressed, and keeps a disabled button at rest', () => {
    const pressed = (selector: string) => /&:active \{\s*background-color: var\(--color-([a-z]+-\d+)\);/.exec(ruleText(css, selector))?.[1]
    expect(pressed('.btn-primary')).toBe('brand-800')
    expect(pressed('.btn-secondary')).toBe('slate-100')
    expect(pressed('.btn-danger')).toBe('red-800')
    expect(pressed('.btn-danger-soft')).toBe('red-100')
    expect(pressed('.btn-ghost')).toBe('slate-200')
    expect(ruleText(css, '.btn-primary')).toMatch(/&:disabled \{\s*&:active \{\s*background-color: var\(--color-brand-600\);/)
  })

  it('animates only colors and shadows on cards and list rows that are links', () => {
    const card = ruleText(css, '.card-link')
    expect(card).toMatch(/transition-property: border-color,box-shadow;/)
    expect(card).toMatch(/&:active \{\s*border-color: var\(--color-brand-400\);/)
    const list = ruleText(css, '.list-link')
    expect(list).toMatch(/transition-property: color, background-color/)
    expect(list).toMatch(/&:active \{\s*background-color: var\(--color-slate-100\);/)
    expect(list).toMatch(/&:focus-visible \{\s*outline-offset: calc\(2px \* -1\);/)
  })

  it('uses the shared styles on the dashboard, which show keyboard focus as hover does', () => {
    expect(dashboard).toContain('class="card card-link group relative')
    expect(dashboard.match(/class="list-link /g)).toHaveLength(2)
    // The chevrons move on keyboard focus as on hover.
    expect(dashboard.match(/group-hover:translate-x-0\.5 group-focus-visible:translate-x-0\.5/g)).toHaveLength(2)
    expect(dashboard).not.toMatch(/\stransition\s/)
  })

  it('gives small icon buttons the same hover and pressed steps', () => {
    const icon = ruleText(css, '.icon-button')
    expect(icon).toMatch(/&:active \{\s*background-color: var\(--color-slate-200\);/)
    expect(icon).toMatch(/transition-property: color, background-color/)
    expect(toastHost).toContain('class="icon-button -m-1 size-9')
    // Inset by a pixel so its tint stays inside the field's edge.
    expect(passwordInput).toContain('class="icon-button absolute inset-y-px right-px')
  })
})
