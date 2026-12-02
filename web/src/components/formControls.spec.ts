import { afterEach, describe, expect, it } from 'vitest'
import { flush, mount, type Mounted } from '@/test/mount'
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
    for (const { file, tag } of inputs) expect(tag, file).toMatch(/class="[^"]*\bcheckbox\b/)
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
