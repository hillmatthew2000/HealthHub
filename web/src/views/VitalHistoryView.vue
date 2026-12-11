<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '@/api'
import type { Observation, Patient } from '@/api/types'
import { patientName } from '@/lib/format'
import { qs } from '@/lib/query'
import { vitalHistory, type VitalReading } from '@/lib/vitals'
import AppIcon from '@/components/AppIcon.vue'
import DateTimeStack from '@/components/DateTimeStack.vue'
import EmptyState from '@/components/EmptyState.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHeaderSkeleton from '@/components/PageHeaderSkeleton.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import RangeKey from '@/components/RangeKey.vue'
import Spinner from '@/components/Spinner.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import TableSkeleton from '@/components/TableSkeleton.vue'
import VitalHistoryChart from '@/components/VitalHistoryChart.vue'

// The full history of one vital sign for one patient, opened from the
// Vital signs card on the record overview: a larger trend chart and a table
// of every reading, each linking to its observation. The readings come from
// the patient observations route the overview already uses, filtered to the
// sign's code (with its system, from ?system) and to vital signs, a hundred
// at a time, newest first. Older pages load on request.

const props = defineProps<{ id: string; code: string }>()
const route = useRoute()

/** The most the API returns in one page. */
const PAGE_SIZE = 100

const patient = ref<Patient | null>(null)
const patientError = ref<unknown>(null)
const observations = ref<Observation[]>([])
const total = ref(0)
const pagesLoaded = ref(0)
const readingsError = ref<unknown>(null)
const loadingMore = ref(false)
const moreError = ref<unknown>(null)
// What the live region says after older readings load.
const announcement = ref('')

const system = computed(() => qs(route.query, 'system'))
const code = computed(() => (system.value ? `${system.value}|${props.code}` : props.code))

async function loadPatient(): Promise<void> {
  patientError.value = null
  try {
    patient.value = await api.patients.get(props.id)
  } catch (err) {
    patientError.value = err
  }
}

function fetchPage(page: number) {
  return api.patients.observations(props.id, { category: 'vital-signs', code: code.value, limit: PAGE_SIZE, page })
}

async function loadReadings(): Promise<void> {
  const key = `${props.id} ${code.value}`
  readingsError.value = null
  pagesLoaded.value = 0
  try {
    const page = await fetchPage(1)
    if (key !== `${props.id} ${code.value}`) return
    observations.value = page.data
    total.value = page.total
    pagesLoaded.value = 1
  } catch (err) {
    if (key === `${props.id} ${code.value}`) readingsError.value = err
  }
}

async function loadOlder(): Promise<void> {
  loadingMore.value = true
  moreError.value = null
  announcement.value = ''
  try {
    const page = await fetchPage(pagesLoaded.value + 1)
    const seen = new Set(observations.value.map((o) => o.id))
    observations.value = [...observations.value, ...page.data.filter((o) => !seen.has(o.id))]
    total.value = page.total
    pagesLoaded.value++
    announcement.value = `Showing ${observations.value.length} of ${page.total} readings.`
  } catch (err) {
    moreError.value = err
  } finally {
    loadingMore.value = false
  }
}

watch(
  [() => props.id, code],
  () => {
    patient.value = null
    observations.value = []
    total.value = 0
    moreError.value = null
    announcement.value = ''
    void loadPatient()
    void loadReadings()
  },
  { immediate: true },
)

const history = computed(() => vitalHistory(observations.value))
const title = computed(() => history.value.name || 'Vital sign history')
const ready = computed(() => !!patient.value && (pagesLoaded.value > 0 || !!readingsError.value))
const charted = computed(() => history.value.series[0]?.points.length ?? 0)
const ranged = computed(() => history.value.series.some((s) => s.range))
const more = computed(() => observations.value.length < total.value)

/** Where a reading sits against the normal range, in words. */
function rangeCell(r: VitalReading): { text: string; side?: 'high' | 'low' } {
  if (!r.outside) return { text: 'Not compared' }
  if (!r.outside.length) return { text: 'Within' }
  const text = r.outside.map((o) => `${o.label ? `${o.label} ` : ''}${o.side === 'high' ? 'above' : 'below'}`).join(', ')
  return { text: text.charAt(0).toUpperCase() + text.slice(1), side: r.outside[0]!.side }
}
</script>

<template>
  <div>
    <RouterLink :to="`/patients/${id}`" class="back-link" data-back
      ><AppIcon name="arrow-left" class="size-4" /> {{ patient ? patientName(patient) : 'Patient record' }}</RouterLink
    >

    <template v-if="patientError">
      <h1 id="page-title" tabindex="-1" class="sr-only">Vital sign history</h1>
      <ProblemAlert :error="patientError" :retry="loadPatient" not-found="Patient not found" />
    </template>

    <template v-else-if="ready && patient">
      <!-- Without readings the sign has no name to show, and the title already says what the page is. -->
      <PageHeader :title="title" :description="history.name ? `Vital sign history for ${patientName(patient)}.` : undefined" />

      <ProblemAlert v-if="readingsError" :error="readingsError" :retry="loadReadings" title="The readings could not be loaded" />

      <div v-else-if="history.readings.length" class="space-y-6">
        <section class="card" aria-labelledby="trend-title" data-trend>
          <div class="card-header"><h2 id="trend-title" class="card-title">Trend</h2></div>
          <div class="card-body">
            <VitalHistoryChart v-if="charted >= 2" :series="history.series" :unit="history.unit" />
            <p v-else class="text-muted text-sm" data-no-chart>
              A chart appears once there are two or more numeric readings in the same unit. The reading is listed below.
            </p>
          </div>
        </section>

        <section class="table-card" aria-labelledby="readings-title" data-readings>
          <div class="card-header">
            <h2 id="readings-title" class="card-title">Readings</h2>
            <p class="text-muted text-sm tabular-nums" data-readings-count>
              <template v-if="more">Newest {{ observations.length }} of {{ total }}</template>
              <template v-else>{{ history.readings.length }} {{ history.readings.length === 1 ? 'reading' : 'readings' }}</template>
            </p>
          </div>
          <div class="table-scroll">
            <table role="table" class="table-base table-stack">
              <caption class="sr-only">{{ title }} readings, newest first</caption>
              <thead role="rowgroup">
                <tr role="row">
                  <th role="columnheader" scope="col">Taken</th>
                  <th role="columnheader" scope="col">Value</th>
                  <th role="columnheader" scope="col">Unit</th>
                  <th v-if="ranged" role="columnheader" scope="col">Normal range</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                <tr v-for="r in history.readings" :key="r.observation.id" role="row" class="row-link" data-reading>
                  <td role="cell" class="cell-primary">
                    <RouterLink :to="`/observations/${r.observation.id}`" class="link row-link-target"
                      ><DateTimeStack :value="r.observation.effectiveDateTime"
                    /></RouterLink>
                  </td>
                  <td role="cell" data-label="Value">
                    <span class="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-1 md:justify-start">
                      <span v-if="r.value" class="font-mono whitespace-nowrap tabular-nums" data-reading-value>{{ r.value }}</span>
                      <span v-else class="text-muted whitespace-nowrap">No value</span>
                      <StatusBadge v-if="r.abnormal" tone="danger">Abnormal</StatusBadge>
                    </span>
                  </td>
                  <td role="cell" data-label="Unit">
                    <span v-if="r.unit" class="font-mono break-all">{{ r.unit }}</span>
                    <span v-else class="text-muted">None</span>
                  </td>
                  <td v-if="ranged" role="cell" data-label="Normal range" data-reading-range>
                    <span :class="['inline-flex items-center gap-1.5', rangeCell(r).side ? 'font-medium text-slate-900 dark:text-white' : 'text-muted']"
                      ><RangeKey v-if="rangeCell(r).side" :kind="rangeCell(r).side!" />{{ rangeCell(r).text }}</span
                    >
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div
            v-if="more || history.excluded || moreError"
            class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm sm:px-5 dark:border-slate-800"
            data-readings-footer
          >
            <p v-if="history.excluded" class="text-muted text-xs" data-excluded>
              {{ history.excluded }} {{ history.excluded === 1 ? 'reading entered in error or canceled is' : 'readings entered in error or canceled are' }} not shown.
            </p>
            <p v-if="moreError" class="text-sm text-red-700 dark:text-red-300" role="alert">Older readings could not be loaded.</p>
            <button v-if="more" type="button" class="btn btn-secondary btn-sm ml-auto print:hidden" :disabled="loadingMore" @click="loadOlder">
              <Spinner v-if="loadingMore" />
              <AppIcon v-else-if="moreError" name="refresh" class="size-4" />
              {{ loadingMore ? 'Loading...' : moreError ? 'Try again' : 'Show older readings' }}
            </button>
          </div>
          <p class="sr-only" aria-live="polite">{{ announcement }}</p>
        </section>
      </div>

      <section v-else class="card" data-history-empty>
        <EmptyState title="No readings recorded yet" icon="heart" illustrated>
          No readings of this vital sign are recorded for {{ patientName(patient) }}.
          <template v-if="history.excluded"> {{ history.excluded }} entered in error or canceled {{ history.excluded === 1 ? 'is' : 'are' }} not shown.</template>
          <template #actions>
            <RouterLink :to="`/patients/${id}`" class="btn btn-secondary"><AppIcon name="arrow-left" class="size-4" /> Back to the record</RouterLink>
          </template>
        </EmptyState>
      </section>
    </template>

    <div v-else aria-busy="true" aria-label="Loading vital sign history">
      <PageHeaderSkeleton description />
      <div class="space-y-6">
        <div class="card space-y-4 p-5" data-trend-skeleton>
          <div class="skeleton h-5 w-20" />
          <div class="skeleton h-48 w-full sm:h-60" />
        </div>
        <div class="table-card" aria-hidden="true">
          <table class="table-base">
            <tbody>
              <TableSkeleton :cols="['', '', '', '']" :rows="5" />
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>
