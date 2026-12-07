<script setup lang="ts">
import { computed } from 'vue'
import type { Observation, Page } from '@/api/types'
import { formatRelative } from '@/lib/format'
import { useNow } from '@/lib/now'
import { summarizeVitals, trendText, vitalSentence, type VitalSummary } from '@/lib/vitals'
import AppIcon from './AppIcon.vue'
import RelativeTime from './RelativeTime.vue'
import StatusBadge from './StatusBadge.vue'
import VitalTrend from './VitalTrend.vue'

// The latest reading of each vital sign on the patient record overview, with
// a small trend line where there are enough readings. It loads on its own:
// while it loads, or if it fails, the rest of the record is already there.
// Each sign is a list item whose visible parts are hidden from screen
// readers, which hear one sentence instead: "72 per minute, taken 12
// minutes ago, trend rising over 5 readings."
const props = defineProps<{ page: Page<Observation> | null | undefined; error: boolean }>()
defineEmits<{ retry: [] }>()

const now = useNow()
const vitals = computed(() => (props.page ? summarizeVitals(props.page.data) : []))
// The summary covers only the readings asked for; say so when there are more.
const partial = computed(() => !!props.page && props.page.total > props.page.data.length)

const hasTrend = (v: VitalSummary) => v.series.some((s) => s.trend)
function label(v: VitalSummary): string {
  const text = trendText(v)
  return text.charAt(0).toUpperCase() + text.slice(1)
}
</script>

<template>
  <section class="card" aria-labelledby="vitals-title" data-vitals>
    <div class="card-header">
      <h2 id="vitals-title" class="card-title">Vital signs</h2>
    </div>

    <div v-if="vitals.length" class="card-body">
      <ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" role="list">
        <li
          v-for="v in vitals"
          :key="v.key"
          class="flex min-w-0 flex-col gap-1 rounded-lg border border-slate-200 p-3 dark:border-slate-800"
          data-vital
        >
          <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <RouterLink :to="`/observations/${v.latest.id}`" class="link min-w-0 text-sm font-medium break-words">{{ v.name }}</RouterLink>
            <span class="text-muted text-xs" aria-hidden="true" data-vital-when><RelativeTime :value="v.latest.effectiveDateTime" /></span>
          </div>
          <!-- The value, with its trend line beside it where there is room. -->
          <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1" aria-hidden="true">
            <p class="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
              <span class="font-mono text-xl font-semibold break-all text-slate-900 tabular-nums dark:text-white" data-vital-value>{{ v.value }}</span>
              <span v-if="v.unit" class="text-muted font-mono text-sm break-all" data-vital-unit>{{ v.unit }}</span>
              <StatusBadge v-if="v.abnormal" tone="danger">Abnormal</StatusBadge>
            </p>
            <VitalTrend v-if="hasTrend(v)" :series="v.series" />
          </div>
          <p class="text-muted mt-auto text-xs" aria-hidden="true" data-vital-trend-text>{{ label(v) }}</p>
          <p class="sr-only" data-vital-sentence>{{ vitalSentence(v, formatRelative(v.latest.effectiveDateTime, now)) }}</p>
        </li>
      </ul>
      <p v-if="partial" class="text-muted mt-3 text-xs" data-vitals-partial>From the {{ page!.data.length }} most recent readings.</p>
    </div>

    <div v-else-if="page" class="card-body text-muted text-sm" data-vitals-empty>No vital signs recorded yet.</div>

    <div v-else-if="error" class="card-body flex flex-wrap items-center justify-between gap-3 text-sm" data-vitals-error>
      <p class="text-muted">Vital signs could not be loaded.</p>
      <button type="button" class="btn btn-secondary btn-sm print:hidden" @click="$emit('retry')">
        <AppIcon name="refresh" class="size-4" /> Try again
      </button>
    </div>

    <div v-else class="card-body" aria-busy="true" aria-label="Loading vital signs" data-vitals-loading>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <div v-for="i in 3" :key="i" :class="['space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800', i > 1 ? 'max-sm:hidden' : '', i > 2 ? 'max-xl:hidden' : '']">
          <div class="skeleton h-4 w-24" />
          <div class="skeleton h-6 w-20" />
          <div class="skeleton h-3 w-32" />
        </div>
      </div>
    </div>
  </section>
</template>
