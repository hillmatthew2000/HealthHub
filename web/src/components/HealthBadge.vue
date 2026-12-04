<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { HEALTH_LABELS, useHealth } from '@/lib/health'

// Shows whether the API and its database are up, from the shared health
// poll. compact hides the text on small screens, keeping an accessible name.
const props = withDefaults(defineProps<{ intervalMs?: number; detailed?: boolean; compact?: boolean }>(), {
  intervalMs: 30_000,
  detailed: false,
  compact: false,
})

const health = useHealth(props.intervalMs)
const { result, checkedAt, state } = health

const label = computed(() => HEALTH_LABELS[state.value])

const tone = computed(
  () =>
    ({
      ok: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20 dark:bg-emerald-950/50 dark:text-emerald-300',
      degraded: 'bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-950/50 dark:text-amber-300',
      down: 'bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-950/50 dark:text-red-300',
      unknown: 'bg-slate-100 text-slate-700 ring-slate-500/20 dark:bg-slate-800 dark:text-slate-300',
    })[state.value],
)

const dot = computed(
  () => ({ ok: 'bg-emerald-500', degraded: 'bg-amber-500', down: 'bg-red-500', unknown: 'bg-slate-400' })[state.value],
)

const title = computed(() => {
  const parts = [label.value]
  if (result.value?.version) parts.push(`version ${result.value.version}`)
  if (result.value?.checks) parts.push(...Object.entries(result.value.checks).map(([k, v]) => `${k} ${v}`))
  if (checkedAt.value) parts.push(`checked ${checkedAt.value.toLocaleTimeString()}`)
  return parts.join(', ')
})

onMounted(health.start)
onBeforeUnmount(health.stop)

defineExpose({ check: health.check })
</script>

<template>
  <span
    role="status"
    :title="title"
    :class="[
      'inline-flex items-center gap-2 rounded-full text-xs font-medium ring-1 ring-inset forced-colors:outline forced-colors:-outline-offset-1',
      compact ? 'p-2 sm:px-2.5 sm:py-1' : 'px-2.5 py-1',
      tone,
    ]"
  >
    <span class="relative flex size-2" aria-hidden="true">
      <span v-if="state === 'ok'" :class="['absolute inline-flex size-full rounded-full opacity-50 motion-safe:animate-ping forced-colors:hidden', dot]" />
      <span :class="['relative inline-flex size-2 rounded-full forced-colors:bg-[color:CanvasText]', dot]" />
    </span>
    <span :class="compact ? 'sr-only sm:not-sr-only' : ''">{{ label }}</span>
    <span v-if="detailed && result?.version" class="font-mono opacity-80">{{ result.version }}</span>
  </span>
</template>
