import { afterEach, describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import { emptyComponentRow } from '@/lib/observationForm'
import { flush, mount, type Mounted } from '@/test/mount'
import ObservationComponentsEditor from './ObservationComponentsEditor.vue'
import PaginationBar from './PaginationBar.vue'

const sources = import.meta.glob<string>('/src/**/*.vue', { query: '?raw', import: 'default', eager: true })

let mounted: Mounted | undefined
afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

describe('checkboxes and radio buttons', () => {
  it('all use the shared checkbox style, so they match the brand in both themes', () => {
    const inputs = Object.entries(sources).flatMap(([file, src]) =>
      [...src.matchAll(/<input\b[^>]*type="(?:checkbox|radio)"[^>]*>/g)].map((m) => ({ file, tag: m[0] })),
    )
    expect(inputs.length).toBeGreaterThan(0)
    // A segmented control hides its radio buttons and draws each choice as
    // its label, styled by .segment in style.css; the rest use .checkbox.
    for (const { file, tag } of inputs) {
      if (file.endsWith('/SegmentedChoice.vue')) expect(tag, file).toMatch(/class="sr-only"/)
      else expect(tag, file).toMatch(/class="[^"]*\bcheckbox\b/)
    }
    expect(sources['/src/components/SegmentedChoice.vue']).toMatch(/<label[^>]*class="segment"/)
  })
})

describe('PaginationBar on phones', () => {
  it('lets rows per page and the page buttons wrap rather than cut off Next', async () => {
    mounted = await mount(PaginationBar, { page: 1, limit: 20, total: 3, totalPages: 1 })
    await flush()
    const next = mounted.el.querySelector('[aria-label="Next page"]')!
    const controls = next.parentElement!.parentElement!
    expect(controls.className).toContain('flex-wrap')
  })
})

describe('component rows on phones', () => {
  it('keeps comparator, value and unit together, on one row where the card has room', async () => {
    const props = reactive({ modelValue: [emptyComponentRow()], errors: {} })
    mounted = await mount(ObservationComponentsEditor, props)
    const row = mounted.el.querySelector<HTMLElement>('[data-quantity-row]')!
    const labels = [...row.querySelectorAll('label')].map((l) => l.textContent!.replace('*', '').trim())
    expect(labels).toEqual(['Comparator', 'Value', 'Unit'])
    // Three columns on phones once the card is 16rem wide, stacked below that,
    // the same three columns in the row's four sixths from 640 to 767 pixels,
    // and the row's own places in the six columns from md up.
    expect(row.className).toContain('max-sm:@min-[16rem]:grid-cols-[5.5rem_minmax(0,1fr)_minmax(0,1fr)]')
    expect(row.className).toContain('sm:max-md:grid-cols-[5.5rem_minmax(0,1fr)_minmax(0,1fr)]')
    expect(row.className).toContain('md:grid-cols-subgrid')
    expect(row.className.split(/\s+/)).not.toContain('sm:grid-cols-subgrid')
    expect(row.parentElement!.className).toContain('@container')
    // Each field keeps its own label.
    for (const input of row.querySelectorAll('input, select')) expect(row.querySelector(`label[for="${input.id}"]`)).not.toBeNull()
  })

  it('spans Unit over two of the six columns only from md up, so it fits the three column row below that', async () => {
    const props = reactive({ modelValue: [emptyComponentRow()], errors: {} })
    mounted = await mount(ObservationComponentsEditor, props)
    const row = mounted.el.querySelector<HTMLElement>('[data-quantity-row]')!
    const unit = [...row.children].find((c) => c.querySelector('label')?.textContent?.trim() === 'Unit')!
    expect(unit.className).toContain('md:col-span-2')
    expect(unit.className.split(/\s+/)).not.toContain('sm:col-span-2')
  })

  it('gives Name, Code and Code system a third each from 640 to 767 pixels, and keeps the sixths elsewhere', async () => {
    const props = reactive({ modelValue: [emptyComponentRow()], errors: {} })
    mounted = await mount(ObservationComponentsEditor, props)
    const field = (label: string) =>
      [...mounted!.el.querySelectorAll<HTMLElement>('[data-field], div')].find((d) => d.querySelector(':scope > label')?.textContent?.replace('*', '').trim() === label)!
    const classes = (label: string) => field(label).className.split(/\s+/)
    expect(classes('Name')).toEqual(expect.arrayContaining(['sm:col-span-3', 'sm:max-md:col-span-2']))
    expect(classes('Code')).toEqual(expect.arrayContaining(['sm:col-span-1', 'sm:max-md:col-span-2']))
    expect(classes('Code system')).toContain('sm:col-span-2')
    expect(classes('Code system').some((c) => c.startsWith('sm:max-md:'))).toBe(false)
  })

  it('leaves the row out for a value that is not a quantity', async () => {
    const props = reactive({ modelValue: [{ ...emptyComponentRow(), valueType: 'string' as const }], errors: {} })
    mounted = await mount(ObservationComponentsEditor, props)
    expect(mounted.el.querySelector('[data-quantity-row]')).toBeNull()
  })
})
