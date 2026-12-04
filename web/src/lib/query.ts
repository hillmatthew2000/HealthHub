import { nextTick, watch, type Ref } from 'vue'
import type { LocationQuery, Router } from 'vue-router'

/** Reads a single string from a route query value. */
export function qs(q: LocationQuery, key: string): string {
  const v = q[key]
  const s = Array.isArray(v) ? v[0] : v
  return typeof s === 'string' ? s : ''
}

export function qint(q: LocationQuery, key: string, def: number, min = 1, max = Number.MAX_SAFE_INTEGER): number {
  const n = Number.parseInt(qs(q, key), 10)
  return Number.isFinite(n) && n >= min && n <= max ? n : def
}

/** Drops empty values so URLs stay short. */
export function compactQuery(q: Record<string, string | number | boolean | undefined>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === '' || v === null) continue
    out[k] = String(v)
  }
  return out
}

// Filters, paging and rows per page change a list page's query, not the page.
// The layout moves focus to the page heading after a navigation so screen
// readers announce the new page; for these it must not, or a keyboard user
// who pressed Apply is sent back to the top. replaceQuery marks the one
// navigation it starts, and the layout asks with isQuietNavigation.
let quietPath: string | null = null

/** Replaces the current page's query, leaving focus where the user is. */
export async function replaceQuery(router: Router, query: Record<string, string>): Promise<void> {
  const to = router.resolve({ query })
  quietPath = to.fullPath
  const failure = await router.replace(to)
  // Nothing changed (the same filters again), so nothing will ask.
  if (failure && quietPath === to.fullPath) quietPath = null
}

/** Whether the navigation to this path came from replaceQuery. Answers once. */
export function isQuietNavigation(fullPath: string): boolean {
  const quiet = quietPath === fullPath
  quietPath = null
  return quiet
}

/**
 * Focuses the first element that matches one of the selectors and can be
 * seen, in order. Used when the control a user just pressed goes away, such
 * as Clear once nothing is filtered, so focus does not fall to the page body.
 */
export function focusFirstVisible(...selectors: string[]): void {
  for (const sel of selectors) {
    const el = document.querySelector<HTMLElement>(sel)
    if (!el || el.closest('[hidden]') || (el as HTMLButtonElement).disabled) continue
    if (typeof el.checkVisibility === 'function' && !el.checkVisibility()) continue
    el.focus()
    return
  }
}

/**
 * Focus for when the control a user pressed goes away with the list it
 * belonged to, such as the way back from a page past the end. Call the
 * returned function with selectors before the list reloads; once it has,
 * the first of them that can be seen takes focus, so it does not fall to
 * the page body.
 */
export function useFocusAfterLoad(loading: Ref<boolean>): (...selectors: string[]) => void {
  let pending: string[] | null = null
  watch(loading, async (now) => {
    if (now || !pending) return
    const selectors = pending
    pending = null
    await nextTick()
    focusFirstVisible(...selectors)
  })
  return (...selectors) => {
    pending = selectors
  }
}

/** Where focus goes in a list once it has moved to a page that has records: the first result, else the paging buttons. */
export const RESULTS_FOCUS = ['[data-results] tbody a[href]', '[data-results] nav button:not(:disabled)', '#page-title'] as const
