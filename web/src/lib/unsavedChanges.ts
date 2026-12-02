import { onBeforeUnmount, onMounted, readonly, ref } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, type RouteLocationNormalized } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

// Warns before a form with unsaved changes is left. In-app navigation (links,
// the back button, sign out) asks through one app-styled dialog that
// UnsavedChangesDialog renders; closing or reloading the tab falls back to
// the browser's own prompt.

type Resolver = (leave: boolean) => void

const prompt = ref<Resolver | null>(null)
const open = ref(false)
const guards = new Set<() => boolean>()

/** Whether the leave dialog is waiting for an answer. */
export const leavePromptOpen = readonly(open)

/** Answers the open leave dialog: true discards the changes and leaves. */
export function resolveLeave(leave: boolean): void {
  const r = prompt.value
  prompt.value = null
  open.value = false
  r?.(leave)
}

/** True when any mounted form has unsaved changes. */
export function hasUnsavedChanges(): boolean {
  return [...guards].some((dirty) => dirty())
}

/**
 * Resolves true when it is fine to leave: nothing is unsaved, or the user
 * chose to discard their changes.
 */
export function confirmDiscard(): Promise<boolean> {
  if (!hasUnsavedChanges()) return Promise.resolve(true)
  // A second request while the dialog is open replaces the first.
  prompt.value?.(false)
  open.value = true
  return new Promise<boolean>((resolve) => {
    prompt.value = resolve
  })
}

function onBeforeUnload(e: BeforeUnloadEvent): void {
  if (!hasUnsavedChanges()) return
  e.preventDefault()
  // Older browsers need returnValue set to show the prompt.
  e.returnValue = ''
}

/**
 * Guards the calling form. isDirty reports whether there are unsaved
 * changes. Call allowLeave() just before navigating away on purpose, for
 * example after a successful save.
 */
export function useUnsavedChanges(isDirty: () => boolean) {
  const auth = useAuthStore()
  let bypass = false
  const dirty = () => !bypass && isDirty()

  async function guard(to: RouteLocationNormalized, from: RouteLocationNormalized): Promise<boolean> {
    // Signed out (manually, by expiry or by a 401): nothing can be saved, so
    // never block the way to the sign-in page.
    if (!auth.isAuthenticated || to.fullPath === from.fullPath) return true
    return confirmDiscard()
  }

  onBeforeRouteLeave(guard)
  onBeforeRouteUpdate((to, from) => (to.path === from.path ? true : guard(to, from)))

  onMounted(() => {
    if (guards.size === 0) window.addEventListener('beforeunload', onBeforeUnload)
    guards.add(dirty)
  })
  onBeforeUnmount(() => {
    guards.delete(dirty)
    if (guards.size === 0) window.removeEventListener('beforeunload', onBeforeUnload)
  })

  return {
    allowLeave(): void {
      bypass = true
    },
  }
}

/** A stable snapshot of a form value, for comparing against later. */
export function snapshot(value: unknown): string {
  return JSON.stringify(value)
}

/** Clears module state between tests. */
export function resetUnsavedChanges(): void {
  resolveLeave(false)
  guards.clear()
  window.removeEventListener('beforeunload', onBeforeUnload)
}
