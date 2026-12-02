import { computed, ref } from 'vue'
import { api } from '@/api'
import type { HealthResult } from '@/api/endpoints'

// One shared poll of GET /health/ready for every component that shows API
// health (the header badge, the dashboard status card), so mounting several
// does not multiply requests. Polling runs while at least one is mounted.

export type HealthState = 'ok' | 'degraded' | 'down' | 'unknown'

export const HEALTH_LABELS: Record<HealthState, string> = {
  ok: 'API healthy',
  degraded: 'API not ready',
  down: 'API unreachable',
  unknown: 'Checking API',
}

const result = ref<HealthResult | null>(null)
const unreachable = ref(false)
const checkedAt = ref<Date | null>(null)
let subscribers = 0
let timer: ReturnType<typeof setInterval> | undefined
let controller: AbortController | undefined

async function check(): Promise<void> {
  controller?.abort()
  const c = new AbortController()
  controller = c
  try {
    result.value = await api.health.ready(c.signal)
    unreachable.value = false
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    result.value = null
    unreachable.value = true
  }
  checkedAt.value = new Date()
}

const state = computed<HealthState>(() => {
  if (unreachable.value) return 'down'
  if (!result.value) return 'unknown'
  return result.value.ok ? 'ok' : 'degraded'
})

export function useHealth(intervalMs = 30_000) {
  /** Starts polling for this subscriber. Pair every start with a stop. */
  function start(): void {
    subscribers++
    if (subscribers === 1) {
      void check()
      timer = setInterval(() => void check(), intervalMs)
    }
  }

  function stop(): void {
    subscribers = Math.max(0, subscribers - 1)
    if (subscribers === 0) {
      clearInterval(timer)
      timer = undefined
      controller?.abort()
    }
  }

  return { result, unreachable, checkedAt, state, check, start, stop }
}

/** Clears shared state. For tests. */
export function resetHealth(): void {
  clearInterval(timer)
  timer = undefined
  controller?.abort()
  controller = undefined
  subscribers = 0
  result.value = null
  unreachable.value = false
  checkedAt.value = null
}
