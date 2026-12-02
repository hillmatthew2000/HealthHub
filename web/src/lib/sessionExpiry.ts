import { computed, onScopeDispose, ref, watch } from 'vue'
import { SESSION_WARNING_MS, useAuthStore } from '@/stores/auth'

/**
 * Tracks how long the current token has left, using the expiry time the API
 * returned at sign in or refresh. warning turns true SESSION_WARNING_MS
 * before expiry. Until then a single timer waits; during the warning a one
 * second tick drives the countdown.
 */
export function useSessionExpiry() {
  const auth = useAuthStore()
  const now = ref(Date.now())
  let wait: ReturnType<typeof setTimeout> | undefined
  let tick: ReturnType<typeof setInterval> | undefined

  function stop(): void {
    clearTimeout(wait)
    clearInterval(tick)
    wait = tick = undefined
  }

  function plan(): void {
    stop()
    now.value = Date.now()
    const expiresAt = auth.expiresAt
    if (!expiresAt) return
    const untilWarning = expiresAt - SESSION_WARNING_MS - now.value
    if (untilWarning > 0) {
      wait = setTimeout(plan, untilWarning)
      return
    }
    tick = setInterval(() => {
      now.value = Date.now()
      if (now.value >= expiresAt) stop()
    }, 1000)
  }

  watch(() => auth.expiresAt, plan, { immediate: true })
  onScopeDispose(stop)

  const remainingMs = computed(() => (auth.expiresAt ? auth.expiresAt - now.value : 0))
  const warning = computed(() => remainingMs.value > 0 && remainingMs.value <= SESSION_WARNING_MS)
  const secondsLeft = computed(() => Math.max(0, Math.ceil(remainingMs.value / 1000)))

  return { warning, secondsLeft }
}

/** A countdown such as "1:05". */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
