import { onScopeDispose, readonly, ref } from 'vue'

// A shared clock for relative times. One timer serves every subscriber and
// stops when the last one goes away.

const now = ref(Date.now())
let users = 0
let timer: ReturnType<typeof setInterval> | undefined

export function useNow(intervalMs = 30_000) {
  if (users++ === 0) {
    now.value = Date.now()
    timer = setInterval(() => (now.value = Date.now()), intervalMs)
  }
  onScopeDispose(() => {
    if (--users === 0 && timer) {
      clearInterval(timer)
      timer = undefined
    }
  })
  return readonly(now)
}
