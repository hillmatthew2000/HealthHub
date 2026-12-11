<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '@/api'
import type { Observation, Patient } from '@/api/types'
import { formatDate, patientName } from '@/lib/format'
import {
  DEFAULT_HISTORY_RANGE,
  HISTORY_RANGES,
  parseHistoryRange,
  rangeCovered,
  rangeStart,
  rangeWords,
  readingsSince,
  type HistoryRange,
} from '@/lib/historyRange'
import { usePrint } from '@/lib/print'
import { compactQuery, focusFirstVisible, qs, replaceQuery } from '@/lib/query'
import { vitalHistory, type VitalReading } from '@/lib/vitals'
import AppIcon from '@/components/AppIcon.vue'
import DateTimeStack from '@/components/DateTimeStack.vue'
import EmptyState from '@/components/EmptyState.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHeaderSkeleton from '@/components/PageHeaderSkeleton.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import RangeKey from '@/components/RangeKey.vue'
import SegmentedChoice from '@/components/SegmentedChoice.vue'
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
//
// A time range (?range) narrows the chart and the table to the last 7, 30
// or 90 days or the last year. It is applied here, to the readings already
// loaded; when they do not reach back far enough, older pages load until
// they do.

const props = defineProps<{ id: string; code: string }>()
const route = useRoute()
const router = useRouter()
const { printedAt, print } = usePrint()

/** The most the API returns in one page. */
const PAGE_SIZE = 100
/** At most this many more pages load on their own to fill a time range. */
const FILL_PAGES = 10

const patient = ref<Patient | null>(null)
const patientError = ref<unknown>(null)
const observations = ref<Observation[]>([])
const total = ref(0)
const pagesLoaded = ref(0)
const readingsError = ref<unknown>(null)
const loadingMore = ref(false)
const moreError = ref<unknown>(null)
// Older pages loading on their own to fill the time range.
const filling = ref(false)
// What the live region says after older readings load.
const announcement = ref('')
// The time ranges count back from here. It moves on with each load and
// each change of range, not while the page sits open.
const now = ref(Date.now())

const system = computed(() => qs(route.query, 'system'))
const code = computed(() => (system.value ? `${system.value}|${props.code}` : props.code))
const range = computed(() => parseHistoryRange(qs(route.query, 'range')))
const start = computed(() => rangeStart(range.value, now.value))
const loadKey = () => `${props.id} ${code.value}`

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
  const key = loadKey()
  readingsError.value = null
  moreError.value = null
  pagesLoaded.value = 0
  now.value = Date.now()
  try {
    const page = await fetchPage(1)
    if (key !== loadKey()) return
    observations.value = page.data
    total.value = page.total
    pagesLoaded.value = 1
  } catch (err) {
    if (key === loadKey()) readingsError.value = err
  }
}

/** Loads the next page of older readings. Says whether it did. */
async function loadOlder(announce = true): Promise<boolean> {
  const key = loadKey()
  loadingMore.value = true
  moreError.value = null
  announcement.value = ''
  try {
    const page = await fetchPage(pagesLoaded.value + 1)
    if (key !== loadKey()) return false
    const seen = new Set(observations.value.map((o) => o.id))
    observations.value = [...observations.value, ...page.data.filter((o) => !seen.has(o.id))]
    // A page with nothing on it means there is nothing older, whatever the total said.
    total.value = page.data.length ? page.total : observations.value.length
    pagesLoaded.value++
    if (announce) announcement.value = `Showing ${observations.value.length} of ${total.value} readings.`
    return true
  } catch (err) {
    if (key === loadKey()) moreError.value = err
    return false
  } finally {
    loadingMore.value = false
  }
}

const more = computed(() => observations.value.length < total.value)
const covered = computed(() => rangeCovered(observations.value, start.value, !more.value))

/**
 * Loads older pages until the readings reach back to the start of the time
 * range, at most FILL_PAGES at a time. On its own the page shows
 * placeholders meanwhile; from the Show older readings button the button
 * shows it is busy, and the live region says how many show after.
 */
async function fill(fromButton = false): Promise<void> {
  if (filling.value || loadingMore.value || start.value === undefined || !pagesLoaded.value) return
  if (!fromButton) filling.value = true
  try {
    for (let i = 0; i < FILL_PAGES && !covered.value; i++) {
      if (!(await loadOlder(false))) break
    }
  } finally {
    filling.value = false
  }
  if (fromButton && !moreError.value) announcement.value = `Showing ${countText.value.replace(/^Newest/, 'the newest')}.`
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

// A narrower range is already loaded; a wider one may need older pages.
watch([start, () => pagesLoaded.value > 0], ([s, loaded], [before]) => {
  if (s !== before) moreError.value = null
  if (loaded) void fill()
})

async function setRange(next: HistoryRange): Promise<void> {
  now.value = Date.now()
  await replaceQuery(router, compactQuery({ system: system.value, range: next === DEFAULT_HISTORY_RANGE ? undefined : next }))
}

/** From the empty range: every reading, with focus on the range control that now says All. */
async function showAll(): Promise<void> {
  await setRange('all')
  await nextTick()
  focusFirstVisible('[data-range-control] input:checked')
}

// Everything loaded, for the page title and to tell an empty range from a
// sign with no readings at all; and the readings in the range.
const whole = computed(() => vitalHistory(observations.value))
const history = computed(() => vitalHistory(readingsSince(observations.value, start.value)))
const title = computed(() => whole.value.name || 'Vital sign history')
const ready = computed(() => !!patient.value && (pagesLoaded.value > 0 || !!readingsError.value))
const charted = computed(() => history.value.series[0]?.points.length ?? 0)
const ranged = computed(() => history.value.series.some((s) => s.range))
// Blood pressure: the value reads "142/84", said as "142 over 84".
const pressure = computed(() => history.value.series.length === 2)
const words = computed(() => rangeWords(range.value))
// Older readings to offer: every page for All, else only while the range is not filled.
const offerOlder = computed(() => (start.value === undefined ? more.value : !covered.value))

const countText = computed(() => {
  const n = history.value.readings.length
  const noun = n === 1 ? 'reading' : 'readings'
  if (start.value === undefined) return more.value ? `Newest ${observations.value.length} of ${total.value}` : `${n} ${noun}`
  return covered.value ? `${n} ${noun} in ${words.value}` : `Newest ${n} in ${words.value}`
})

function olderClick(): void {
  if (start.value === undefined) void loadOlder()
  else void fill(true)
}

/** Where a reading sits against the normal range, in words. */
function rangeCell(r: VitalReading): { text: string; side?: 'high' | 'low' } {
  if (!r.outside) return { text: 'Not compared' }
  if (!r.outside.length) return { text: 'Within' }
  // "Systolic above, diastolic above": sentence case, so only the first word is capitalized.
  const text = r.outside.map((o) => `${o.label ? `${o.label.toLowerCase()} ` : ''}${o.side === 'high' ? 'above' : 'below'}`).join(', ')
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
      <p class="mb-4 hidden border-b border-slate-300 pb-2 text-xs print:block" data-print-banner>
        HealthHub vital sign history for {{ patientName(patient) }}<template v-if="printedAt">, printed {{ printedAt }}</template>. Confidential: contains
        personal health information.
      </p>
      <!-- Without readings the sign has no name to show, and the title already says what the page is. -->
      <PageHeader :title="title" :description="whole.name ? `Vital sign history for ${patientName(patient)}.` : undefined">
        <template v-if="!readingsError && whole.readings.length" #actions>
          <SegmentedChoice
            :model-value="range"
            legend="Time range"
            name="vital-history-range"
            :options="HISTORY_RANGES"
            class="w-full sm:w-auto"
            data-range-control
            @update:model-value="setRange"
          />
          <button type="button" class="btn btn-secondary max-sm:hidden" @click="print"><AppIcon name="printer" class="size-4" /> Print</button>
        </template>
      </PageHeader>

      <ProblemAlert v-if="readingsError" :error="readingsError" :retry="loadReadings" title="The readings could not be loaded" />

      <div v-else-if="filling" class="space-y-6" aria-busy="true" :aria-label="`Loading readings from ${words}`" data-range-loading>
        <div class="card space-y-4 p-5">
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
            <p class="text-muted text-sm tabular-nums" data-readings-count>{{ countText }}</p>
          </div>
          <div class="table-scroll">
            <table role="table" class="table-base table-stack">
              <caption class="sr-only">{{ title }} readings<template v-if="words"> in {{ words }}</template>, newest first</caption>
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
                    <span class="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-1 md:justify-start print:justify-start">
                      <template v-if="r.value && pressure && r.value.includes('/')">
                        <span class="font-mono whitespace-nowrap tabular-nums" aria-hidden="true" data-reading-value>{{ r.value }}</span>
                        <span class="sr-only">{{ r.value.replace('/', ' over ') }}</span>
                      </template>
                      <span v-else-if="r.value" class="font-mono whitespace-nowrap tabular-nums" data-reading-value>{{ r.value }}</span>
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
            v-if="offerOlder || history.excluded || moreError"
            class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm sm:px-5 dark:border-slate-800"
            data-readings-footer
          >
            <p v-if="history.excluded" class="text-muted text-xs" data-excluded>
              {{ history.excluded }} {{ history.excluded === 1 ? 'reading entered in error or canceled is' : 'readings entered in error or canceled are' }} not shown.
            </p>
            <p v-if="moreError" class="text-sm text-red-700 dark:text-red-300" role="alert">Older readings could not be loaded.</p>
            <button v-if="offerOlder" type="button" class="btn btn-secondary btn-sm ml-auto print:hidden" :disabled="loadingMore" @click="olderClick">
              <Spinner v-if="loadingMore" />
              <AppIcon v-else-if="moreError" name="refresh" class="size-4" />
              {{ loadingMore ? 'Loading...' : moreError ? 'Try again' : 'Show older readings' }}
            </button>
          </div>
          <p class="sr-only" aria-live="polite">{{ announcement }}</p>
        </section>
      </div>

      <section v-else-if="whole.readings.length" class="card" data-range-empty>
        <!-- Until older pages reach the start of the range, it cannot say there are none. -->
        <EmptyState :title="covered ? `No readings in ${words}` : `Readings from ${words} not loaded yet`" icon="clock">
          <template v-if="moreError"><span class="text-red-700 dark:text-red-300" role="alert">Older readings could not be loaded.</span> </template>
          The latest reading for {{ patientName(patient) }} was taken on {{ formatDate(whole.readings[0]!.observation.effectiveDateTime) }}.
          <template v-if="history.excluded"> {{ history.excluded }} entered in error or canceled {{ history.excluded === 1 ? 'is' : 'are' }} not shown.</template>
          <template #actions>
            <button v-if="!covered" type="button" class="btn btn-secondary" :disabled="loadingMore" @click="olderClick">
              <Spinner v-if="loadingMore" />
              <AppIcon v-else-if="moreError" name="refresh" class="size-4" />
              {{ loadingMore ? 'Loading...' : moreError ? 'Try again' : 'Show older readings' }}
            </button>
            <button type="button" class="btn btn-secondary" @click="showAll">Show all readings</button>
          </template>
        </EmptyState>
      </section>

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
