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
  // Time left on each toast, and when its clock last started, so a paused
  // toast resumes with what it had left rather than starting over.
  const remaining = new Map<number, number>()
  const started = new Map<number, number>()
  let next = 1

  function dismiss(id: number): void {
    clearTimeout(timers.get(id))
    timers.delete(id)
    remaining.delete(id)
    started.delete(id)
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  function run(id: number, ms: number): void {
    remaining.set(id, ms)
    started.set(id, Date.now())
    timers.set(
      id,
      setTimeout(() => dismiss(id), ms),
    )
  }

  /**
   * Stops a toast's clock while the pointer is over it or focus is in it, so
   * nobody loses a message they are reading or about to dismiss.
   */
  function pause(id: number): void {
    const timer = timers.get(id)
    if (timer === undefined) return
    clearTimeout(timer)
    timers.delete(id)
    remaining.set(id, Math.max(0, (remaining.get(id) ?? 0) - (Date.now() - (started.get(id) ?? Date.now()))))
  }

  /** Restarts a paused toast's clock, with at least two seconds to go. */
  function resume(id: number): void {
    if (timers.has(id) || !remaining.has(id)) return
    run(id, Math.max(2000, remaining.get(id) ?? 0))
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
    run(id, timeoutMs)
  }

  return {
    toasts,
    dismiss,
    pause,
    resume,
    success: (m: string) => push('success', m),
    error: (m: string) => push('error', m, 8000),
    info: (m: string) => push('info', m),
  }
})
