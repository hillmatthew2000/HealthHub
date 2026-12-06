// Helpers for tests that read the compiled stylesheet. Vitest compiles
// src/style.css through Tailwind (see test.css in vite.config.ts), so a test
// can import it with ?inline and check the colours it really ships.

type Rgb = [number, number, number]

// Finds a top-level rule by its exact selector and returns the declarations
// it sets directly and those under its dark variant, as Tailwind nests them.
// With a state, such as '&:has(*:is(:checked))', it returns the declarations
// nested under that state instead, in each theme.
export function ruleColors(
  css: string,
  selector: string,
  state?: string,
): { light: Record<string, string>; dark: Record<string, string> } {
  const start = new RegExp(`(^|\\n)\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{`).exec(css)
  if (!start) throw new Error(`no rule for ${selector}`)
  const light: Record<string, string> = {}
  const dark: Record<string, string> = {}
  const path: string[] = []
  let i = start.index + start[0].length
  let text = ''
  for (; i < css.length; i++) {
    const ch = css[i]
    if (ch === '{') {
      path.push(text.trim())
      text = ''
    } else if (ch === '}') {
      if (!path.length) break
      path.pop()
      text = ''
    } else if (ch === ';') {
      const at = text.indexOf(':')
      if (at > 0) {
        const name = text.slice(0, at).trim()
        const value = text.slice(at + 1).trim()
        const want = state ? [state] : []
        const darkPath = ['&:where(.dark, .dark *)', ...want]
        const same = (p: string[]) => p.length === path.length && p.every((x, n) => x === path[n])
        if (same(want)) light[name] = value
        else if (same(darkPath)) dark[name] = value
      }
      text = ''
    } else {
      text += ch
    }
  }
  return { light, dark }
}

// Returns the whole text of a top-level rule, nested rules included, or of
// every rule with that selector joined, as a rule can appear more than once.
export function ruleText(css: string, selector: string): string {
  const head = new RegExp(`(^|\\n)\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{`, 'g')
  const parts: string[] = []
  for (const m of css.matchAll(head)) {
    let depth = 0
    let i = m.index + m[0].length - 1
    for (; i < css.length; i++) {
      if (css[i] === '{') depth++
      else if (css[i] === '}' && --depth === 0) break
    }
    parts.push(css.slice(m.index, i + 1))
  }
  if (!parts.length) throw new Error(`no rule for ${selector}`)
  return parts.join('\n')
}

// Resolves var(--color-...) to the theme value the stylesheet defines.
export function resolve(css: string, value: string): string {
  const v = /^var\((--[\w-]+)\)$/.exec(value.trim())
  if (!v) return value.trim()
  const def = new RegExp(`${v[1]}:\\s*([^;]+);`).exec(css)
  if (!def) throw new Error(`no value for ${v[1]}`)
  return resolve(css, def[1]!)
}

// Linear sRGB for a hex or oklch() colour, the two forms the theme uses.
export function linearRgb(color: string): Rgb {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)
  if (hex) {
    const digits = hex[1]!
    const h = digits.length === 3 ? [...digits].map((c) => c + c).join('') : digits
    return [0, 2, 4].map((i) => {
      const c = parseInt(h.slice(i, i + 2), 16) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }) as Rgb
  }
  const ok = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(color)
  if (!ok) throw new Error(`unsupported colour ${color}`)
  const L = Number(ok[1]) / (ok[2] ? 100 : 1)
  const C = Number(ok[3])
  const h = (Number(ok[4]) * Math.PI) / 180
  const a = C * Math.cos(h)
  const b = C * Math.sin(h)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => Math.min(1, Math.max(0, c))) as Rgb
}

// The colour a translucent colour shows over a background, for the
// color-mix(in srgb, <colour> N%, transparent) fallbacks Tailwind writes for
// opacity modifiers. Other values come back as they are.
export function flatten(value: string, background: string): string {
  const mix = /^color-mix\(in srgb, (.+) ([\d.]+)%, transparent\)$/.exec(value.trim())
  if (!mix) return value.trim()
  const alpha = Number(mix[2]) / 100
  const encode = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
  const fg = linearRgb(mix[1]!).map(encode)
  const bg = linearRgb(background).map(encode)
  return `#${fg.map((c, i) => Math.round((c * alpha + bg[i]! * (1 - alpha)) * 255).toString(16).padStart(2, '0')).join('')}`
}

// The WCAG contrast ratio between two colours.
export function contrast(a: string, b: string): number {
  const lum = (c: string) => {
    const [r, g, bl] = linearRgb(c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const x = lum(a)
  const y = lum(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
