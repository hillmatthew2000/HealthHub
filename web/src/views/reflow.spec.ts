import { describe, expect, it } from 'vitest'
import dashboard from './DashboardView.vue?raw'
import patientForm from './PatientFormView.vue?raw'

// Reflow at 320 CSS pixels and with wider text spacing (WCAG 1.4.10 and
// 1.4.12). A grid with no column of its own below its breakpoint sizes its
// one implicit column to its widest content that cannot wrap, such as a
// truncated line or a date field, and then pushes the page sideways. The
// dashboard did this at 320 pixels, and the observation form did with text
// spacing. grid-cols-1 gives a minmax(0, 1fr) column that can shrink.
const sources = import.meta.glob<string>('../**/*.vue', { query: '?raw', import: 'default', eager: true })

function responsiveGridsWithoutColumn(source: string): string[] {
  const found: string[] = []
  for (const [, cls] of source.matchAll(/class="([^"]*)"/g)) {
    const tokens = cls!.split(/\s+/)
    if (!tokens.includes('grid')) continue
    const responsive = tokens.some((t) => /^([\w@[\]-]+:)+grid-cols-/.test(t))
    const base = tokens.some((t) => t.startsWith('grid-cols-'))
    if (responsive && !base) found.push(cls!)
  }
  return found
}

describe('reflow', () => {
  it('finds the grids that lack a column on phones', () => {
    expect(responsiveGridsWithoutColumn('<div class="grid gap-4 sm:grid-cols-2">')).toHaveLength(1)
    expect(responsiveGridsWithoutColumn('<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">')).toHaveLength(0)
    expect(responsiveGridsWithoutColumn('<div class="flex sm:grid-cols-2">')).toHaveLength(0)
  })

  it('gives every grid with columns from a breakpoint up a column that can shrink below it', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(30)
    for (const [file, source] of Object.entries(sources)) {
      expect(responsiveGridsWithoutColumn(source), file).toEqual([])
    }
  })

  it('lets quick action descriptions wrap rather than cut them off', () => {
    const quick = dashboard.slice(dashboard.indexOf('id="actions-title"'), dashboard.indexOf('id="status-title"'))
    expect(quick).toContain('{{ a.text }}')
    const line = quick.split('\n').find((l) => l.includes('{{ a.text }}'))!
    expect(line).not.toContain('truncate')
  })

  it('lets recent observation titles and patient names wrap rather than cut them off', () => {
    const recent = dashboard.slice(dashboard.indexOf('id="recent-title"'), dashboard.indexOf('id="actions-title"'))
    const title = recent.split('\n').find((l) => l.includes('{{ observationTitle(o) }}'))!
    expect(title).not.toContain('truncate')
    expect(title).toContain('break-words')
    const names = recent.slice(recent.indexOf('<ul v-else '))
    expect(names).toContain('patientNames.nameOf(')
    expect(names).not.toContain('truncate')
  })

  it('gives the contact value the first line beside Type from 640 to 767 pixels, and keeps one line from 768', () => {
    const contacts = patientForm.slice(patientForm.indexOf('title="Contact details"'), patientForm.indexOf('contacts.announce'))
    const row = /<fieldset[\s\S]*?class="([^"]*)"/.exec(contacts)![1]!.split(/\s+/)
    expect(row).toContain('sm:grid-cols-[8rem_5rem_1fr]')
    expect(row).toContain('md:grid-cols-[8rem_1fr_8rem_5rem_auto]')
    const value = contacts.slice(contacts.indexOf('<FormField', contacts.indexOf('label="Type"')), contacts.indexOf('label="Value"'))
    expect(value).toContain('class="sm:col-span-2 md:col-span-1"')
  })
})
