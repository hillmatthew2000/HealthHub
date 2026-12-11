<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '@/api'
import type { Observation, Page, Patient } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import {
  age,
  formatDate,
  formatName,
  isAbnormal,
  isPastEnd,
  observationListValue,
  observationTitle,
  patientName,
  sentenceCase,
} from '@/lib/format'
import { usePrint } from '@/lib/print'
import { VITALS_LIMIT } from '@/lib/vitals'
import { compactQuery, qint, qs, replaceQuery, RESULTS_FOCUS, useFocusAfterLoad } from '@/lib/query'
import AppIcon from '@/components/AppIcon.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import ListPastEnd from '@/components/ListPastEnd.vue'
import ListStatus from '@/components/ListStatus.vue'
import ObservationStatus from '@/components/ObservationStatus.vue'
import ObservationTable from '@/components/ObservationTable.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHeaderSkeleton from '@/components/PageHeaderSkeleton.vue'
import PaginationBar from '@/components/PaginationBar.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import RecordId from '@/components/RecordId.vue'
import RelativeTime from '@/components/RelativeTime.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import VitalSignsCard from '@/components/VitalSignsCard.vue'

const props = defineProps<{ id: string }>()
const auth = useAuthStore()
const toast = useToastStore()
const router = useRouter()
const route = useRoute()

const patient = ref<Patient | null>(null)
const error = ref<unknown>(null)
const tab = ref<'overview' | 'observations'>('overview')

const obs = ref<Page<Observation> | null>(null)
const obsError = ref<unknown>(null)
const obsLoading = ref(false)
const obsPage = ref(1)
const obsLimit = ref(20)
// How many observations the patient has, shown on the tab before it is
// opened. Null while unknown; the tab then shows no count.
const obsCount = ref<number | null>(null)
const countPending = ref(false)
// The newest observation, which the count's one item page already carries
// (the API lists them newest first), shown on the overview. Undefined while
// unknown, null when the patient has none.
const latest = ref<Observation | null | undefined>(undefined)
const latestError = ref(false)
// The patient's recent vital signs, for the summary on the overview. Asked
// for only once the overview shows, so the Observations tab makes no extra
// request. Undefined until it arrives, and while it fails.
const vitals = ref<Page<Observation> | undefined>(undefined)
const vitalsError = ref(false)
let vitalsFor: string | null = null

const confirmDelete = ref(false)
const deleting = ref(false)
const deleteError = ref<unknown>(null)

const canObservations = computed(() => auth.can('observations', 'read'))
// Placeholders for the header buttons this role will see, sized like them,
// so the tabs and cards do not move down when the record arrives.
const actionPlaceholders = computed(() => [
  ...(auth.can('observations', 'create') ? ['w-20 sm:w-40'] : []),
  ...(auth.can('patients', 'update') ? ['w-20'] : []),
  'w-21 max-sm:hidden',
  ...(auth.can('patients', 'delete') ? ['w-24'] : []),
])
const { printedAt, print } = usePrint()

async function load(): Promise<void> {
  error.value = null
  patient.value = null
  try {
    patient.value = await api.patients.get(props.id)
  } catch (err) {
    error.value = err
  }
}

async function loadObservations(): Promise<void> {
  if (!canObservations.value) return
  obsLoading.value = true
  obsError.value = null
  try {
    obs.value = await api.patients.observations(props.id, { page: obsPage.value, limit: obsLimit.value })
    obsCount.value = obs.value.total
    // The first page starts with the newest, so the overview keeps in step.
    if (obs.value.page === 1) {
      latest.value = obs.value.data[0] ?? null
      latestError.value = false
    }
  } catch (err) {
    obsError.value = err
  } finally {
    obsLoading.value = false
  }
}

// The list endpoint reports the total with any page, so asking for a page of
// one is a cheap count, and that one item is the newest observation. A
// failure only leaves the count off the tab, and says so on the overview.
async function loadCount(): Promise<void> {
  if (!canObservations.value) return
  const id = props.id
  countPending.value = true
  latestError.value = false
  try {
    const page = await api.patients.observations(id, { limit: 1 })
    if (id === props.id && obsCount.value === null) obsCount.value = page.total
    if (id === props.id && latest.value === undefined) latest.value = page.data[0] ?? null
  } catch {
    // The tab still works without a count.
    if (id === props.id && latest.value === undefined) latestError.value = true
  } finally {
    if (id === props.id) countPending.value = false
  }
}

async function loadVitals(): Promise<void> {
  if (!canObservations.value) return
  const id = props.id
  vitalsFor = id
  vitalsError.value = false
  try {
    const page = await api.patients.vitalSigns(id, VITALS_LIMIT)
    if (id === props.id) vitals.value = page
  } catch {
    // Only the summary says so; the rest of the record is unaffected.
    if (id === props.id) vitalsError.value = true
  }
}

watch(() => props.id, () => {
  tab.value = 'overview'
  obs.value = null
  obsCount.value = null
  latest.value = undefined
  latestError.value = false
  vitals.value = undefined
  vitalsError.value = false
  vitalsFor = null
  obsPage.value = 1
  obsLimit.value = 20
  void load()
  void loadCount()
}, { immediate: true })

// The open tab and the observations page live in the address, as on the
// other lists, so Back from an observation, Forward and reload all return to
// the same page: ?tab=observations&page=2. Without a tab the record opens on
// the overview, and the observations page last shown is kept for when the
// tab is opened again.
watch(
  () => route.query,
  (q) => {
    // The page being left sees the next page's address first: ignore it.
    if (route.params.id !== props.id) return
    const observations = canObservations.value && qs(q, 'tab') === 'observations'
    tab.value = observations ? 'observations' : 'overview'
    if (!observations) return
    obsPage.value = qint(q, 'page', 1)
    obsLimit.value = qint(q, 'limit', 20, 1, 100)
  },
  { immediate: true },
)

/** Shows a tab, and for observations a page of them, and records it in the address. */
function show(to: 'overview' | 'observations', page = obsPage.value, limit = obsLimit.value): void {
  tab.value = to
  obsPage.value = page
  obsLimit.value = limit
  const query =
    to === 'observations'
      ? compactQuery({ tab: to, page: page > 1 ? page : undefined, limit: limit === 20 ? undefined : limit })
      : {}
  void replaceQuery(router, query)
}

// The first time a record's overview shows, ask for its vital signs.
watch(
  [() => props.id, tab],
  () => {
    if (tab.value === 'overview' && vitalsFor !== props.id) void loadVitals()
  },
  { immediate: true },
)

watch(
  [() => props.id, tab, obsPage, obsLimit],
  () => {
    if (tab.value === 'observations') void loadObservations()
  },
  { immediate: true },
)

// Observations removed elsewhere can leave the page shown past the end.
const obsPastEnd = computed(() => isPastEnd(obs.value))
const focusAfterObservations = useFocusAfterLoad(obsLoading)

function goToObservationsPage(n: number): void {
  show('observations', n)
  focusAfterObservations(...RESULTS_FOCUS)
}

async function remove(): Promise<void> {
  deleting.value = true
  deleteError.value = null
  try {
    await api.patients.remove(props.id)
    toast.success('Patient deleted.')
    await router.push('/patients')
  } catch (err) {
    deleteError.value = err
  } finally {
    deleting.value = false
  }
}

/** Opens the Observations tab from the overview, with focus on the tab. */
function seeAllObservations(): void {
  show('observations')
  document.getElementById('tab-observations')?.focus()
}

function onTabKey(e: KeyboardEvent): void {
  if (!canObservations.value) return
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    show(tab.value === 'overview' ? 'observations' : 'overview')
    document.getElementById(`tab-${tab.value}`)?.focus()
  }
}
</script>

<template>
  <div>
    <RouterLink to="/patients" class="back-link"><AppIcon name="arrow-left" class="size-4" /> Patients</RouterLink>

    <template v-if="error">
      <h1 id="page-title" tabindex="-1" class="sr-only">Patient</h1>
      <ProblemAlert :error="error" :retry="load" not-found="Patient not found" />
    </template>

    <template v-else-if="patient">
      <p class="mb-4 hidden border-b border-slate-300 pb-2 text-xs print:block">
        HealthHub patient record<template v-if="printedAt">, printed {{ printedAt }}</template>. Confidential: contains personal health information.
      </p>
      <PageHeader :title="patientName(patient)">
        <template #eyebrow>
          <div class="mb-1.5 flex flex-wrap items-center gap-2">
            <StatusBadge :tone="patient.active ? 'success' : 'neutral'" dot>{{ patient.active ? 'Active' : 'Inactive' }}</StatusBadge>
            <span class="text-muted text-sm">
              {{ sentenceCase(patient.gender) }}<template v-if="age(patient.birthDate) !== undefined"> · {{ age(patient.birthDate) }} years</template>
            </span>
          </div>
        </template>
        <template #actions>
          <RouterLink
            v-if="auth.can('observations', 'create')"
            :to="{ path: '/observations/new', query: { patient: patient.id } }"
            class="btn btn-primary"
          >
            <!-- "New observation", as on every other page. Phones show "New"
                 so the header buttons stay on one row at 360 pixels; the
                 rest of the name stays for screen readers and voice control. -->
            <AppIcon name="plus" class="size-4" /> <span>New<span class="max-sm:sr-only"> observation</span></span>
          </RouterLink>
          <RouterLink v-if="auth.can('patients', 'update')" :to="`/patients/${patient.id}/edit`" class="btn btn-secondary">
            <AppIcon name="pencil" class="size-4" /> Edit
          </RouterLink>
          <button type="button" class="btn btn-secondary max-sm:hidden" @click="print">
            <AppIcon name="printer" class="size-4" /> Print
          </button>
          <button v-if="auth.can('patients', 'delete')" type="button" class="btn btn-danger-soft" @click="confirmDelete = true">
            <AppIcon name="trash" class="size-4" /> Delete
          </button>
        </template>
      </PageHeader>

      <div role="tablist" aria-label="Patient record" class="mb-6 flex gap-1 border-b print:hidden border-slate-200 dark:border-slate-800" @keydown="onTabKey">
        <button
          id="tab-overview"
          type="button"
          role="tab"
          :aria-selected="tab === 'overview'"
          :tabindex="tab === 'overview' ? 0 : -1"
          aria-controls="panel-overview"
          :class="[
            '-mb-px min-h-11 border-b-2 px-4 py-2 text-sm font-medium transition-colors focus-visible:-outline-offset-2',
            tab === 'overview'
              ? 'border-brand-600 text-brand-800 forced-colors:border-b-[3px] forced-colors:border-b-[color:Highlight] dark:border-brand-400 dark:text-brand-200'
              : 'border-transparent text-slate-600 forced-colors:border-b hover:border-slate-300 hover:text-slate-900 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-white',
          ]"
          @click="show('overview')"
        >
          Overview
        </button>
        <button
          v-if="canObservations"
          id="tab-observations"
          type="button"
          role="tab"
          :aria-selected="tab === 'observations'"
          :tabindex="tab === 'observations' ? 0 : -1"
          aria-controls="panel-observations"
          :class="[
            '-mb-px min-h-11 border-b-2 px-4 py-2 text-sm font-medium transition-colors focus-visible:-outline-offset-2',
            tab === 'observations'
              ? 'border-brand-600 text-brand-800 forced-colors:border-b-[3px] forced-colors:border-b-[color:Highlight] dark:border-brand-400 dark:text-brand-200'
              : 'border-transparent text-slate-600 forced-colors:border-b hover:border-slate-300 hover:text-slate-900 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-white',
          ]"
          @click="show('observations')"
        >
          Observations<span
            v-if="obsCount !== null"
            class="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700 tabular-nums forced-colors:outline forced-colors:-outline-offset-1 dark:bg-slate-800 dark:text-slate-300"
            data-count
            ><span class="sr-only"> (</span>{{ obsCount }}<span class="sr-only">)</span></span
          ><span v-else-if="countPending" class="skeleton ml-1.5 inline-block h-4 w-5 align-middle" aria-hidden="true" />
        </button>
      </div>

      <div v-show="tab === 'overview'" id="panel-overview" role="tabpanel" aria-labelledby="tab-overview" class="grid grid-cols-1 gap-6 lg:grid-cols-3 print:!grid print:grid-cols-3 print:gap-4">
        <VitalSignsCard v-if="canObservations" class="lg:col-span-3 print:col-span-3" :patient-id="patient.id" :page="vitals" :error="vitalsError" @retry="loadVitals" />
        <section class="card lg:col-span-2 print:col-span-2" aria-labelledby="demo-title">
          <div class="card-header"><h2 id="demo-title" class="card-title">Demographics</h2></div>
          <div class="card-body space-y-6">
            <dl class="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <div v-for="(n, i) in patient.name" :key="i">
                <dt class="term">{{ n.use ? `${sentenceCase(n.use)} name` : 'Name' }}</dt>
                <dd class="mt-1">{{ formatName(n) }}</dd>
              </div>
              <div>
                <dt class="term">Gender</dt>
                <dd class="mt-1">{{ sentenceCase(patient.gender) }}</dd>
              </div>
              <div>
                <dt class="term">Birth date</dt>
                <dd class="mt-1">
                  <template v-if="patient.birthDate">{{ formatDate(patient.birthDate) }}</template>
                  <span v-else class="text-muted">Not recorded</span>
                </dd>
              </div>
            </dl>

            <div class="border-t border-slate-100 pt-5 dark:border-slate-800">
              <h3 class="mb-3 text-sm font-semibold">Contact</h3>
              <ul v-if="patient.telecom?.length" class="space-y-2 text-sm">
                <li v-for="(t, i) in patient.telecom" :key="i" class="flex flex-wrap items-center gap-2">
                  <StatusBadge>{{ sentenceCase(t.system) }}</StatusBadge>
                  <span class="break-all">{{ t.value }}</span>
                  <span v-if="t.use" class="text-muted">({{ t.use }})</span>
                </li>
              </ul>
              <p v-else class="text-muted text-sm">No contact details recorded.</p>
            </div>

            <div class="border-t border-slate-100 pt-5 dark:border-slate-800">
              <h3 class="mb-3 text-sm font-semibold">Address</h3>
              <div v-if="patient.address?.length" class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <address v-for="(a, i) in patient.address" :key="i" class="text-sm not-italic">
                  <p v-if="a.use || a.type" class="term mb-1">{{ [a.use, a.type].filter(Boolean).join(' · ') }}</p>
                  <p v-if="a.text">{{ a.text }}</p>
                  <p v-for="(l, j) in a.line ?? []" :key="j">{{ l }}</p>
                  <p>{{ [a.city, a.district, a.state, a.postalCode].filter(Boolean).join(', ') }}</p>
                  <p v-if="a.country">{{ a.country }}</p>
                </address>
              </div>
              <p v-else class="text-muted text-sm">No address recorded.</p>
            </div>
          </div>
        </section>

        <div class="space-y-6 self-start">
          <section v-if="canObservations" class="card" aria-labelledby="latest-title" data-latest>
            <div class="card-header">
              <h2 id="latest-title" class="card-title">Latest observation</h2>
              <button v-if="obsCount !== null && obsCount > 1" type="button" class="btn btn-ghost btn-sm -my-1 print:hidden" @click="seeAllObservations">
                See all<span class="sr-only">{{ ` ${obsCount} observations` }}</span> <AppIcon name="chevron-right" class="size-4" />
              </button>
            </div>
            <div v-if="latest" class="card-body text-sm">
              <RouterLink :to="`/observations/${latest.id}`" class="link text-base break-words">{{ observationTitle(latest) }}</RouterLink>
              <p class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span
                  v-if="observationListValue(latest)"
                  class="font-mono text-xl font-semibold break-words text-slate-900 tabular-nums dark:text-white"
                  data-latest-value
                  >{{ observationListValue(latest) }}</span
                >
                <span v-else class="text-muted">No value</span>
                <StatusBadge v-if="isAbnormal(latest)" tone="danger">Abnormal</StatusBadge>
              </p>
              <dl class="mt-4 space-y-4">
                <div>
                  <dt class="term">Effective</dt>
                  <dd class="mt-1"><RelativeTime :value="latest.effectiveDateTime" show-absolute /></dd>
                </div>
                <div>
                  <dt class="term">Status</dt>
                  <dd class="mt-1"><ObservationStatus :status="latest.status" /></dd>
                </div>
              </dl>
            </div>
            <div v-else-if="latest === null" class="card-body text-muted text-sm">No observations recorded yet.</div>
            <div v-else-if="latestError" class="card-body flex flex-wrap items-center justify-between gap-3 text-sm">
              <p class="text-muted">The latest observation could not be loaded.</p>
              <button type="button" class="btn btn-secondary btn-sm print:hidden" @click="loadCount">
                <AppIcon name="refresh" class="size-4" /> Try again
              </button>
            </div>
            <div v-else class="card-body space-y-3" aria-busy="true" aria-label="Loading latest observation">
              <div class="skeleton h-4 w-32" />
              <div class="skeleton h-7 w-28" />
              <div class="skeleton h-3 w-20" />
            </div>
          </section>

          <section class="card" aria-labelledby="record-title">
            <div class="card-header"><h2 id="record-title" class="card-title">Record</h2></div>
            <dl class="card-body space-y-4 text-sm">
              <div>
                <dt class="term">Patient ID</dt>
                <dd class="mt-1"><RecordId :value="patient.id" label="Copy patient ID" /></dd>
              </div>
              <div>
                <dt class="term">Created</dt>
                <dd class="mt-1"><RelativeTime :value="patient.createdAt" show-absolute /></dd>
              </div>
              <div>
                <dt class="term">Last updated</dt>
                <dd class="mt-1"><RelativeTime :value="patient.updatedAt" show-absolute /></dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      <div
        v-if="canObservations"
        v-show="tab === 'observations'"
        id="panel-observations"
        role="tabpanel"
        aria-labelledby="tab-observations"
        class="print:mt-6"
      >
        <h2 class="mb-2 hidden text-base font-semibold print:block">Observations</h2>
        <ListStatus :page="obs" :loading="obsLoading" :noun="['observation', 'observations']" />
        <div class="table-card" data-results>
          <ProblemAlert v-if="obsError" panel :error="obsError" :retry="loadObservations" />
          <template v-else>
            <ObservationTable v-if="obs?.data.length !== 0" :observations="obs?.data ?? []" :loading="obsLoading" />
            <ListPastEnd v-if="obs && obsPastEnd" :page="obs" :noun="['observation', 'observations']" @go="goToObservationsPage" />
            <EmptyState v-else-if="obs && obs.data.length === 0" title="No observations yet" icon="beaker" illustrated>
              Results recorded for {{ patientName(patient) }} appear here.<template v-if="auth.can('observations', 'create')"> Record the first one to get started.</template>
              <template v-if="auth.can('observations', 'create')" #actions>
                <RouterLink :to="{ path: '/observations/new', query: { patient: patient.id } }" class="btn btn-primary">
                  <AppIcon name="plus" class="size-4" /> New observation
                </RouterLink>
              </template>
            </EmptyState>
            <PaginationBar
              v-if="obs && obs.total > 0 && !obsPastEnd"
              :page="obs.page"
              :limit="obs.limit"
              :total="obs.total"
              :total-pages="obs.totalPages"
              @update:page="(p) => show('observations', p)"
              @update:limit="(l) => show('observations', 1, l)"
            />
          </template>
        </div>
      </div>

      <ConfirmDialog
        :open="confirmDelete"
        title="Delete patient?"
        confirm-label="Delete patient"
        busy-label="Deleting..."
        danger
        :busy="deleting"
        :error="deleteError"
        @cancel="(confirmDelete = false), (deleteError = null)"
        @confirm="remove"
      >
        This permanently deletes <strong>{{ patientName(patient) }}</strong> and all of their observations. This cannot be undone.
      </ConfirmDialog>
    </template>

    <div v-else aria-busy="true" aria-label="Loading patient">
      <PageHeaderSkeleton eyebrow :actions="actionPlaceholders" />
      <div class="mb-6 flex gap-1 border-b border-slate-200 dark:border-slate-800" data-tabs-skeleton>
        <div class="-mb-px flex min-h-11 items-center px-4"><div class="skeleton h-4 w-16" /></div>
        <div v-if="canObservations" class="-mb-px flex min-h-11 items-center px-4"><div class="skeleton h-4 w-28" /></div>
      </div>
      <!-- Opened on the Observations tab, the placeholder is that tab's
           table rather than the overview cards, so the page does not change
           shape when the record arrives. -->
      <div v-if="tab === 'observations' && canObservations" class="table-card" aria-hidden="true" data-panel-skeleton="observations">
        <ObservationTable :observations="[]" loading />
      </div>
      <div v-else class="grid grid-cols-1 gap-6 lg:grid-cols-3" data-panel-skeleton="overview">
        <div v-if="canObservations" class="card space-y-4 p-5 lg:col-span-3" data-vitals-skeleton>
          <div class="skeleton h-5 w-28" />
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <div v-for="i in 3" :key="i" :class="['space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800', i > 1 ? 'max-sm:hidden' : '', i > 2 ? 'max-xl:hidden' : '']">
              <div class="skeleton h-4 w-24" />
              <div class="skeleton h-6 w-20" />
              <div class="skeleton h-3 w-32" />
            </div>
          </div>
        </div>
        <div class="card space-y-4 p-5 lg:col-span-2">
          <div class="skeleton h-5 w-36" />
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div v-for="i in 4" :key="i" class="space-y-2">
              <div class="skeleton h-3 w-20" />
              <div class="skeleton h-4 w-40" />
            </div>
          </div>
        </div>
        <div class="space-y-6">
          <div v-if="canObservations" class="card space-y-3 p-5" data-latest-skeleton>
            <div class="skeleton h-5 w-36" />
            <div class="skeleton h-4 w-32" />
            <div class="skeleton h-7 w-28" />
          </div>
          <div class="card space-y-4 p-5">
            <div class="skeleton h-5 w-24" />
            <div v-for="i in 3" :key="i" class="space-y-2">
              <div class="skeleton h-3 w-20" />
              <div class="skeleton h-4 w-3/4" />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
