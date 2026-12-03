import type { Patient } from '@/api/types'

// The API matches one whole family name, not case sensitive, and has no
// given name filter. Text of several words can mean a family name of several
// words ("van der Berg") or given names followed by a family name ("Anna
// Berg"). The second is searched as the last word alone, and the results are
// narrowed here to patients whose given names start with the words before it.

/** A family name search narrowed to the given names typed before it. */
export interface GivenFamilySearch {
  family: string
  given: string[]
}

/** The search text with its spaces collapsed. */
export function collapseSpaces(q: string): string {
  return q.trim().replace(/\s+/g, ' ')
}

/**
 * Reads text of several words as given names then a family name. Returns
 * null when that reading does not apply: one word, digits or an email
 * address (searched as contacts or dates instead), or a last word of a
 * single letter, which is more likely an initial than a family name.
 */
export function givenFamilySearch(q: string): GivenFamilySearch | null {
  const s = collapseSpaces(q)
  if (!s || /\d/.test(s) || s.includes('@')) return null
  const words = s.split(' ')
  if (words.length < 2) return null
  const family = words[words.length - 1]!
  if (family.length < 2) return null
  return { family, given: words.slice(0, -1) }
}

function fold(s: string): string {
  return s.toLocaleLowerCase()
}

/**
 * True when each typed word starts one of the given names of the same name
 * entry, in any order, not case sensitive. "Anna" and "Ann M" both match
 * Anna Maria; "Maria" matches too, since people often go by a middle name.
 */
export function matchesGivenNames(p: Pick<Patient, 'name'>, given: string[]): boolean {
  if (given.length === 0) return true
  const wanted = given.map(fold)
  return (p.name ?? []).some((n) => {
    const names = (n.given ?? []).flatMap((g) => g.split(/\s+/)).filter(Boolean).map(fold)
    return wanted.every((w) => names.some((g) => g.startsWith(w)))
  })
}

/** Completes "patients with ..." for a given and family name search. */
export function describeGivenFamily(s: GivenFamilySearch): string {
  const given = s.given.join(' ')
  return `the family name "${s.family}" and ${s.given.length > 1 ? 'given names' : 'a given name'} starting "${given}"`
}
