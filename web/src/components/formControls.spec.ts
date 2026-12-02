import { describe, expect, it } from 'vitest'

const sources = import.meta.glob<string>('/src/**/*.vue', { query: '?raw', import: 'default', eager: true })

describe('checkboxes and radio buttons', () => {
  it('all use the shared checkbox style, so they match the brand in both themes', () => {
    const inputs = Object.entries(sources).flatMap(([file, src]) =>
      [...src.matchAll(/<input\b[^>]*type="(?:checkbox|radio)"[^>]*>/g)].map((m) => ({ file, tag: m[0] })),
    )
    expect(inputs.length).toBeGreaterThan(0)
    for (const { file, tag } of inputs) expect(tag, file).toMatch(/class="[^"]*\bcheckbox\b/)
  })
})
