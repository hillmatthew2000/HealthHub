import { describe, expect, it } from 'vitest'
import css from './style.css?inline'
import loginView from './views/LoginView.vue?raw'
import { contrast, flatten, resolve, ruleColors } from './test/styles'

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

    it(`draws the red edge of an invalid field at least 3:1 in the ${theme} theme`, () => {
      const rule = ruleColors(css, ".input[aria-invalid='true']")
      const edge = resolve(css, rule[theme]['border-color'] ?? rule.light['border-color']!)
      expect(edge).toBe(resolve(css, 'var(--color-red-500)'))
      for (const [where, bg] of Object.entries(surfaces(theme))) {
        expect(contrast(edge, bg), `invalid field edge on the ${where}`).toBeGreaterThanOrEqual(3)
      }
    })

    it(`draws the border of a checked choice at least 3:1 in the ${theme} theme`, () => {
      // The border sits between the card around the choice and the choice's
      // own checked fill, so it needs 3:1 against both.
      const checked = ruleColors(css, '.choice', '&:has(*:is(:checked))')
      const pick = (property: string) => checked[theme][property] ?? checked.light[property]!
      const edge = resolve(css, pick('border-color'))
      const card = surfaces(theme).card
      const fill = flatten(resolve(css, pick('background-color')), card)
      expect(contrast(edge, card), 'checked choice edge on the card').toBeGreaterThanOrEqual(3)
      expect(contrast(edge, fill), 'checked choice edge on its own fill').toBeGreaterThanOrEqual(3)
      // A checked choice must look different from an unchecked one.
      expect(edge).not.toBe(color('.choice', theme, 'border-color'))
    })

    it(`draws the focus ring at least 3:1 in the ${theme} theme`, () => {
      const ring = color(':focus-visible', theme, 'outline-color')
      for (const [where, bg] of Object.entries(surfaces(theme))) {
        expect(contrast(ring, bg), `focus ring on the ${where}`).toBeGreaterThanOrEqual(3)
      }
    })
  }

  it('reads the dark checked fill as the colour it shows over the card', () => {
    expect(flatten('color-mix(in srgb, #000000 40%, transparent)', '#ffffff')).toBe('#999999')
    expect(flatten('#123456', '#ffffff')).toBe('#123456')
    expect(ruleColors(css, '.choice', '&:has(*:is(:checked))').dark['background-color']).toMatch(/^color-mix\(in srgb, /)
  })

  it('takes the light field edge from its named theme colour', () => {
    expect(ruleColors(css, '.input').light['border-color']).toBe('var(--color-field-edge)')
    expect(ruleColors(css, '.input').dark['border-color']).toBe('var(--color-slate-500)')
  })

  it("keeps the login panel's secondary text 4.5:1 where its gradient is lightest", () => {
    // The panel runs from brand-700 to slate-900; its smaller text was
    // brand-100 at 80% opacity, 4.3:1 on brand-700.
    const classes = [...loginView.matchAll(/class="([^"]*text-brand-100[^"]*)"/g)].map((m) => m[1]!)
    expect(classes.length).toBeGreaterThan(0)
    for (const c of classes) expect(c.split(/\s+/)).toContain('text-brand-100')
    expect(loginView).toContain('from-brand-700')
    expect(contrast(resolve(css, 'var(--color-brand-100)'), resolve(css, 'var(--color-brand-700)'))).toBeGreaterThanOrEqual(4.5)
  })
})
