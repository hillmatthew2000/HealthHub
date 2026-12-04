import { describe, expect, it } from 'vitest'
import css from './style.css?inline'
import { contrast, resolve, ruleColors } from './test/styles'

// The compiled stylesheet, checked for the contrast of the edges and rings
// that show where a control is (WCAG 1.4.11 asks for 3:1).
const color = (selector: string, theme: 'light' | 'dark', property: string) => {
  const rule = ruleColors(css, selector)
  const value = rule[theme][property] ?? rule.light[property]
  if (!value) throw new Error(`${selector} sets no ${property}`)
  return resolve(css, value)
}
const surfaces = (theme: 'light' | 'dark') => ({
  card: color('.card', theme, 'background-color'),
  page: color('body', theme, 'background-color'),
})

describe('stylesheet contrast', () => {
  it('measures contrast as WCAG does', () => {
    expect(contrast('#fff', '#000')).toBeCloseTo(21, 5)
    expect(contrast('#767676', '#fff')).toBeCloseTo(4.54, 2)
    // The old light field edge, slate-300 on white, was about 1.5:1.
    expect(contrast(resolve(css, 'var(--color-slate-300)'), '#fff')).toBeLessThan(1.6)
  })

  for (const theme of ['light', 'dark'] as const) {
    it(`gives form fields an edge of at least 3:1 in the ${theme} theme`, () => {
      const edge = color('.input', theme, 'border-color')
      for (const [where, bg] of Object.entries(surfaces(theme))) {
        expect(contrast(edge, bg), `field edge on the ${where}`).toBeGreaterThanOrEqual(3)
      }
    })

    it(`gives checkboxes and radio buttons an edge of at least 3:1 in the ${theme} theme`, () => {
      const edge = color('.checkbox', theme, 'border-color')
      for (const [where, bg] of Object.entries(surfaces(theme))) {
        expect(contrast(edge, bg), `checkbox edge on the ${where}`).toBeGreaterThanOrEqual(3)
      }
    })

    it(`draws the focus ring at least 3:1 in the ${theme} theme`, () => {
      const ring = color(':focus-visible', theme, 'outline-color')
      for (const [where, bg] of Object.entries(surfaces(theme))) {
        expect(contrast(ring, bg), `focus ring on the ${where}`).toBeGreaterThanOrEqual(3)
      }
    })
  }

  it('takes the light field edge from its named theme colour', () => {
    expect(ruleColors(css, '.input').light['border-color']).toBe('var(--color-field-edge)')
    expect(ruleColors(css, '.input').dark['border-color']).toBe('var(--color-slate-500)')
  })
})
