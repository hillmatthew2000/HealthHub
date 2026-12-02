import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface Toast {
  id: number
  kind: 'success' | 'error' | 'info'
  message: string
}

/** At most this many toasts show at once; the oldest goes first. */
export const MAX_TOASTS = 3

export const useToastStore = defineStore('toast', () => {
  const toasts = ref<Toast[]>([])
  const timers = new Map<number, ReturnType<typeof setTimeout>>()
  let next = 1

  function dismiss(id: number): void {
    clearTimeout(timers.get(id))
    timers.delete(id)
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  function push(kind: Toast['kind'], message: string, timeoutMs = 5000): void {
    // The same message again (a double click, a retried save) restarts the
    // existing toast instead of stacking a copy.
    const dup = toasts.value.find((t) => t.kind === kind && t.message === message)
    if (dup) dismiss(dup.id)
    while (toasts.value.length >= MAX_TOASTS) {
      const oldest = toasts.value[0]
      if (!oldest) break
      dismiss(oldest.id)
    }
    const id = next++
    toasts.value.push({ id, kind, message })
    timers.set(
      id,
      setTimeout(() => dismiss(id), timeoutMs),
    )
  }

  return {
    toasts,
    dismiss,
    success: (m: string) => push('success', m),
    error: (m: string) => push('error', m, 8000),
    info: (m: string) => push('info', m),
  }
})
