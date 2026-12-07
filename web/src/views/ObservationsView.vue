<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '@/api'
import type { Observation, ObservationQuery, ObservationStatus, Page } from '@/api/types'
import { OBSERVATION_STATUSES } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { isPastEnd, observationPatientId, observationStatusLabel } from '@/lib/format'
import { CATEGORIES } from '@/lib/observationForm'
import { usePatientNames } from '@/lib/patientNames'
import { compactQuery, focusFirstVisible, qint, qs, replaceQuery, RESULTS_FOCUS, useFocusAfterLoad } from '@/lib/query'
import { focusFirstInvalid } from '@/lib/formErrors'
import { isIsoDate, isUuid } from '@/lib/validation'
import AppIcon from '@/components/AppIcon.vue'
import EmptyState from '@/components/EmptyState.vue'
import ListPastEnd from '@/components/ListPastEnd.vue'
import ListStatus from '@/components/ListStatus.vue'
import ObservationTable from '@/components/ObservationTable.vue'
import PageHeader from '@/components/PageHeader.vue'
import PaginationBar from '@/components/PaginationBar.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const patientNames = usePatientNames()

const filters = reactive({ status: '', category: '', code: '', from: '', to: '', patient: '' })
const localErrors = reactive<Record<string, string>>({})
const page = ref<Page<Observation> | null>(null)
const loading = ref(false)
const error = ref<unknown>(null)

const keys = ['status', 'category', 'code', 'from', 'to', 'patient'] as const
const pageNo = computed(() => qint(route.query, 'page', 1))
const limit = computed(() => qint(route.query, 'limit', 20, 1, 100))
const hasFilters = computed(() => keys.some((k) => qs(route.query, k)))
const activeFilters = computed(() => keys.filter((k) => qs(route.query, k)).length)
// On phones the filter form starts collapsed so results are visible first.
const filtersOpen = ref(false)

/** The page asked for is past the end of the results. */
const pastEnd = computed(() => isPastEnd(page.value))
const focusAfterLoad = useFocusAfterLoad(loading)

/** Goes back to a page with results, from a page past the end. */
function goToPage(n: number): void {
  apply({ page: n > 1 ? n : undefined })
  focusAfterLoad(...RESULTS_FOCUS)
}

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  const status = qs(route.query, 'status')
  const query: ObservationQuery = {
    page: pageNo.value,
    limit: limit.value,
    status: (OBSERVATION_STATUSES as readonly string[]).includes(status) ? (status as ObservationStatus) : undefined,
    category: qs(route.query, 'category') || undefined,
    code: qs(route.query, 'code') || undefined,
    from: qs(route.query, 'from') || undefined,
    to: qs(route.query, 'to') || undefined,
    patient: qs(route.query, 'patient') || undefined,
  }
  try {
    page.value = await api.observations.list(query)
    patientNames.load(page.value.data.map(observationPatientId))
  } catch (err) {
    error.value = err
    page.value = null
  } finally {
    loading.value = false
  }
}

function validate(): boolean {
  for (const k of Object.keys(localErrors)) delete localErrors[k]
  if (filters.patient && !isUuid(filters.patient)) localErrors.patient = 'must be a patient ID (UUID)'
  if (filters.from && !isIsoDate(filters.from)) localErrors.from = 'must be a date'
  if (filters.to && !isIsoDate(filters.to)) localErrors.to = 'must be a date'
  if (filters.from && filters.to && filters.from > filters.to) localErrors.from = 'must not be after the end date'
  return Object.keys(localErrors).length === 0
}

function apply(extra: Record<string, string | number | undefined> = {}): void {
  if (!validate()) {
    void focusFirstInvalid(document.getElementById('observation-filters') ?? document)
    return
  }
  void replaceQuery(
    router,
    compactQuery({
      ...Object.fromEntries(keys.map((k) => [k, filters[k].trim()])),
      limit: limit.value === 20 ? undefined : limit.value,
      ...extra,
    }),
  )
}

function clear(): void {
  for (const k of keys) filters[k] = ''
  apply()
  // Clear goes once nothing is filtered: move to the filters, or on phones
  // to the button that opens them.
  focusFirstVisible('#f-status', '[aria-controls="observation-filters"]')
}

watch(
  () => route.query,
  () => {
    for (const k of keys) filters[k] = qs(route.query, k)
    void load()
  },
  { immediate: true },
)
</script>

<template>
  <div>
    <PageHeader title="Observations" description="Lab results, vital signs and other clinical measurements, newest first.">
      <template #actions>
        <RouterLink v-if="auth.can('observations', 'create')" to="/observations/new" class="btn btn-primary">
          <AppIcon name="plus" class="size-4" /> New observation
        </RouterLink>
      </template>
    </PageHeader>

    <button
      type="button"
      class="btn btn-secondary mb-3 w-full justify-between md:hidden"
      aria-controls="observation-filters"
      :aria-expanded="filtersOpen"
      @click="filtersOpen = !filtersOpen"
    >
      <span class="flex items-center gap-2">
        <AppIcon name="filter" class="size-4" /> Filters
        <span v-if="activeFilters" class="rounded-full bg-brand-600 px-1.5 text-xs text-white forced-colors:outline forced-colors:-outline-offset-1">{{ activeFilters }}</span>
      </span>
      <AppIcon name="chevron-right" :class="filtersOpen ? 'size-4 rotate-90 transition-transform' : 'size-4 transition-transform'" />
    </button>

    <form
      id="observation-filters"
      :class="['card mb-4 p-4 md:block', filtersOpen ? 'block' : 'hidden']"
      role="search"
      aria-label="Filter observations"
      novalidate
      @submit.prevent="apply()"
    >
      <!-- Two rows of four on wide screens, the actions closing the second
           row level with the inputs; two columns on tablets, one on phones.
           Six in a row clipped the Code placeholder and the dates on laptops. -->
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <label for="f-status" class="label">Status</label>
          <select id="f-status" v-model="filters.status" class="input">
            <option value="">Any</option>
            <option v-for="s in OBSERVATION_STATUSES" :key="s" :value="s">{{ observationStatusLabel(s) }}</option>
          </select>
        </div>
        <div>
          <label for="f-category" class="label">Category</label>
          <select id="f-category" v-model="filters.category" class="input">
            <option value="">Any</option>
            <option v-for="c in CATEGORIES" :key="c.code" :value="c.code">{{ c.display }}</option>
          </select>
        </div>
        <div>
          <label for="f-code" class="label">Code</label>
          <input id="f-code" v-model="filters.code" class="input" placeholder="8867-4 or system|code" />
        </div>
        <div>
          <label for="f-patient" class="label">Patient ID</label>
          <input
            id="f-patient"
            v-model="filters.patient"
            class="input font-mono"
            placeholder="UUID"
            :aria-invalid="localErrors.patient ? 'true' : undefined"
            :aria-describedby="localErrors.patient ? 'f-patient-err' : undefined"
          />
          <p v-if="localErrors.patient" id="f-patient-err" class="field-error">Patient ID {{ localErrors.patient }}</p>
        </div>
        <div>
          <label for="f-from" class="label">From</label>
          <input
            id="f-from"
            v-model="filters.from"
            type="date"
            class="input"
            :aria-invalid="localErrors.from ? 'true' : undefined"
            :aria-describedby="localErrors.from ? 'f-from-err' : undefined"
          />
          <p v-if="localErrors.from" id="f-from-err" class="field-error">From {{ localErrors.from }}</p>
        </div>
        <div>
          <label for="f-to" class="label">To</label>
          <input
            id="f-to"
            v-model="filters.to"
            type="date"
            class="input"
            :aria-invalid="localErrors.to ? 'true' : undefined"
            :aria-describedby="localErrors.to ? 'f-to-err' : undefined"
          />
          <p v-if="localErrors.to" id="f-to-err" class="field-error">To {{ localErrors.to }}</p>
        </div>
        <div class="form-actions max-xl:mt-1 sm:col-span-2 xl:pt-6.5">
          <button v-if="hasFilters" type="button" class="btn btn-secondary" @click="clear">Clear filters</button>
          <button type="submit" class="btn btn-primary"><AppIcon name="filter" class="size-4" /> Apply filters</button>
        </div>
      </div>
    </form>

    <ListStatus :page="page" :loading="loading" :noun="['observation', 'observations']" :filtered="hasFilters" />
    <div class="table-card" data-results>
      <ProblemAlert v-if="error && !page" panel :error="error" :retry="load" />
      <template v-else>
        <ObservationTable v-if="page?.data.length !== 0" :observations="page?.data ?? []" :loading="loading" show-patient :patient-name="patientNames.nameOf" />
        <ListPastEnd v-if="page && pastEnd" :page="page" :noun="['observation', 'observations']" :filtered="hasFilters" @go="goToPage" />
        <EmptyState
          v-else-if="page && page.data.length === 0"
          :title="hasFilters ? 'No matching observations' : 'No observations yet'"
          :icon="hasFilters ? 'search' : 'beaker'"
          :illustrated="!hasFilters"
        >
          <template v-if="hasFilters">Try widening the date range or removing a filter.</template>
          <template v-else>
            Results recorded for patients appear here.<template v-if="auth.can('observations', 'create')"> Record the first one to get started.</template>
          </template>
          <template v-if="hasFilters || auth.can('observations', 'create')" #actions>
            <button v-if="hasFilters" type="button" class="btn btn-secondary" @click="clear">Clear filters</button>
            <RouterLink v-else to="/observations/new" class="btn btn-primary"><AppIcon name="plus" class="size-4" /> New observation</RouterLink>
          </template>
        </EmptyState>
        <PaginationBar
          v-if="page && page.total > 0 && !pastEnd"
          :page="page.page"
          :limit="page.limit"
          :total="page.total"
          :total-pages="page.totalPages"
          @update:page="(p) => apply({ page: p > 1 ? p : undefined })"
          @update:limit="(l) => apply({ limit: l === 20 ? undefined : l })"
        />
      </template>
    </div>
  </div>
</template>
