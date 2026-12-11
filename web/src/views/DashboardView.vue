<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { api } from '@/api'
import type { Observation } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { isAbnormal, observationPatientId, observationListValue, observationTitle, shortId, sentenceCase, userName } from '@/lib/format'
import { HEALTH_LABELS, useHealth } from '@/lib/health'
import { usePatientNames } from '@/lib/patientNames'
import AppIcon, { type IconName } from '@/components/AppIcon.vue'
import EmptyState from '@/components/EmptyState.vue'
import ObservationStatus from '@/components/ObservationStatus.vue'
import PageHeader from '@/components/PageHeader.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import RelativeTime from '@/components/RelativeTime.vue'
import StatusBadge from '@/components/StatusBadge.vue'

const auth = useAuthStore()
const patientNames = usePatientNames()
const health = useHealth()

interface Stat {
  key: string
  label: string
  icon: IconName
  to: string
  value: number | null
  error?: unknown
}

const stats = ref<Stat[]>([])
const preliminary = ref<number | null>(null)
const recent = ref<Observation[]>([])
const recentError = ref<unknown>(null)
const loadingRecent = ref(true)

const today = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())

const greeting = computed(() => {
  const h = new Date().getHours()
  const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
  return auth.user ? `${part}, ${auth.user.firstName || userName(auth.user)}` : part
})

const canPatients = computed(() => auth.can('patients', 'read'))
const canObservations = computed(() => auth.can('observations', 'read'))
const noAccess = computed(() => !canPatients.value && !canObservations.value && !auth.isAdmin)

function statValue(key: string): number | null {
  return stats.value.find((s) => s.key === key)?.value ?? null
}

/** A short line under each total, from figures the dashboard already loads. */
function statHint(s: Stat): string {
  if (s.value === null || s.error) return ''
  if (s.key === 'patients') {
    const inactive = statValue('active') === null ? null : s.value - (statValue('active') ?? 0)
    return inactive === null ? 'All patient records' : `${inactive.toLocaleString()} inactive`
  }
  if (s.key === 'active') {
    const total = statValue('patients')
    return total ? `${Math.round((s.value / total) * 100)}% of all records` : 'Records in active use'
  }
  if (s.key === 'observations') {
    return preliminary.value === null ? 'All recorded results' : `${preliminary.value.toLocaleString()} preliminary`
  }
  if (s.key === 'users') return 'Including deactivated'
  return ''
}

/**
 * What a screen reader says for a total's card: its name, its figure and the
 * line under it, as one phrase. While the figure loads it says so, instead of
 * a bare number or nothing.
 */
function statSummary(s: Stat): string {
  if (s.error) return `${s.label}: unavailable`
  if (s.value === null) return `${s.label}: loading`
  const hint = statHint(s)
  return `${s.label}: ${s.value.toLocaleString()}${hint ? `, ${hint.charAt(0).toLowerCase()}${hint.slice(1)}` : ''}`
}

const statsLoading = computed(() => stats.value.some((s) => s.value === null && !s.error))

/**
 * One polite message for the whole row of totals, instead of one per card:
 * "Loading totals" while any is pending, then every figure once they have
 * all arrived, so a screen reader hears them together, once.
 */
const statsStatus = computed(() => {
  if (stats.value.length === 0) return ''
  if (statsLoading.value) return 'Loading totals.'
  const parts = stats.value.map((s) => (s.error ? `${s.label} unavailable` : `${s.label} ${s.value?.toLocaleString()}`))
  return `Totals loaded. ${parts.join(', ')}.`
})

const activeShare = computed(() => {
  const total = statValue('patients')
  const active = statValue('active')
  return total && active !== null ? Math.round((active / total) * 100) : null
})

async function loadStats(): Promise<void> {
  const defs: (Omit<Stat, 'value'> & { load: () => Promise<number> })[] = []
  if (canPatients.value)
    defs.push({ key: 'patients', label: 'Patients', icon: 'patients', to: '/patients', load: async () => (await api.patients.list({ limit: 1 })).total })
  if (canPatients.value)
    defs.push({
      key: 'active',
      label: 'Active patients',
      icon: 'heart',
      to: '/patients?active=true',
      load: async () => (await api.patients.list({ limit: 1, active: true })).total,
    })
  if (canObservations.value)
    defs.push({
      key: 'observations',
      label: 'Observations',
      icon: 'beaker',
      to: '/observations',
      load: async () => (await api.observations.list({ limit: 1 })).total,
    })
  if (auth.can('users', 'read'))
    defs.push({ key: 'users', label: 'Staff accounts', icon: 'users', to: '/users', load: async () => (await api.users.list({ limit: 1 })).total })

  stats.value = defs.map(({ load: _load, ...d }) => ({ ...d, value: null }))
  const jobs = defs.map(async (d, i) => {
    const stat = stats.value[i]
    if (!stat) return
    try {
      stat.value = await d.load()
    } catch (err) {
      stat.error = err
    }
  })
  if (canObservations.value) {
    jobs.push(
      api.observations
        .list({ limit: 1, status: 'preliminary' })
        .then((p) => void (preliminary.value = p.total))
        .catch(() => undefined),
    )
  }
  await Promise.all(jobs)
}

async function loadRecent(): Promise<void> {
  if (!canObservations.value) return
  loadingRecent.value = true
  recentError.value = null
  try {
    recent.value = (await api.observations.list({ limit: 6 })).data
    patientNames.load(recent.value.map(observationPatientId))
  } catch (err) {
    recentError.value = err
  } finally {
    loadingRecent.value = false
  }
}

interface Action {
  to: string
  label: string
  text: string
  icon: IconName
}

const actions = computed<Action[]>(() => {
  const a: Action[] = []
  if (auth.can('patients', 'create')) a.push({ to: '/patients/new', label: 'New patient', text: 'Register a patient record', icon: 'plus' })
  if (auth.can('observations', 'create'))
    a.push({ to: '/observations/new', label: 'New observation', text: 'Record a result or vital sign', icon: 'beaker' })
  if (canPatients.value) a.push({ to: '/patients', label: 'Find a patient', text: 'Search by name, contact or birth date', icon: 'search' })
  if (auth.can('audit-log', 'read')) a.push({ to: '/audit', label: 'Review audit events', text: 'See who viewed and changed records', icon: 'shield' })
  return a
})

const healthTone = computed(
  () =>
    ({
      ok: 'text-emerald-700 dark:text-emerald-300',
      degraded: 'text-amber-700 dark:text-amber-300',
      down: 'text-red-700 dark:text-red-300',
      unknown: 'text-slate-600 dark:text-slate-300',
    })[health.state.value],
)
const healthDot = computed(
  () => ({ ok: 'bg-emerald-500', degraded: 'bg-amber-500', down: 'bg-red-500', unknown: 'bg-slate-400' })[health.state.value],
)
const checking = ref(false)
async function checkNow(): Promise<void> {
  checking.value = true
  try {
    await health.check()
  } finally {
    checking.value = false
  }
}

onMounted(() => {
  health.start()
  void loadStats()
  void loadRecent()
})
onBeforeUnmount(health.stop)
</script>

<template>
  <div>
    <PageHeader :title="greeting" description="An overview of HealthHub records you can access.">
      <template #eyebrow>
        <p class="text-muted mb-1 text-sm font-medium">{{ today }}</p>
      </template>
      <template #actions>
        <RouterLink v-if="auth.can('patients', 'create')" to="/patients/new" class="btn btn-secondary">
          <AppIcon name="plus" class="size-4" /> New patient
        </RouterLink>
        <RouterLink v-if="auth.can('observations', 'create')" to="/observations/new" class="btn btn-primary">
          <AppIcon name="plus" class="size-4" /> New observation
        </RouterLink>
      </template>
    </PageHeader>

    <div v-if="noAccess" class="card">
      <EmptyState title="No access yet" icon="shield">
        Your account has no roles, so there is nothing to show. Ask an administrator to assign you a role.
      </EmptyState>
    </div>

    <template v-else>
      <p class="sr-only" role="status" data-stats-status>{{ statsStatus }}</p>
      <section aria-label="Totals" :aria-busy="statsLoading" class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <RouterLink
          v-for="s in stats"
          :key="s.key"
          :to="s.to"
          :aria-label="statSummary(s)"
          class="card card-link group relative flex flex-col gap-3 p-5"
        >
          <div class="flex items-start justify-between gap-3">
            <p class="text-sm font-medium text-slate-600 dark:text-slate-300">{{ s.label }}</p>
            <span class="rounded-lg bg-brand-50 p-2 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
              <AppIcon :name="s.icon" class="size-5" />
            </span>
          </div>
          <p class="text-3xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-white">
            <span v-if="s.error" class="text-base font-medium text-red-700 dark:text-red-400" :title="String(s.error)">Unavailable</span>
            <span v-else-if="s.value === null" class="skeleton inline-block h-8 w-16 align-middle" aria-hidden="true" />
            <span v-else>{{ s.value.toLocaleString() }}</span>
          </p>
          <div v-if="s.key === 'active' && activeShare !== null" class="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
            <div class="h-full rounded-full bg-brand-500" :style="{ width: `${activeShare}%` }" />
          </div>
          <p class="text-muted flex items-center justify-between text-xs">
            <span>{{ statHint(s) || ' ' }}</span>
            <AppIcon name="chevron-right" class="size-4 transition-transform group-hover:translate-x-0.5 group-focus-visible:translate-x-0.5" />
          </p>
        </RouterLink>
      </section>

      <div class="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section v-if="canObservations" class="card overflow-hidden lg:col-span-2" aria-labelledby="recent-title">
          <!-- One row at every width: wrapped under the description, the
               link's padding left it indented from the title on phones. -->
          <div class="card-header flex-nowrap items-start" data-recent-header>
            <div class="min-w-0">
              <h2 id="recent-title" class="card-title">Recent observations</h2>
              <p class="text-muted text-sm">The latest results recorded, newest first.</p>
            </div>
            <RouterLink to="/observations" class="btn btn-ghost btn-sm -my-1 shrink-0">
              View all <AppIcon name="chevron-right" class="size-4" />
            </RouterLink>
          </div>
          <ProblemAlert v-if="recentError" panel :error="recentError" :retry="loadRecent" />
          <ul v-else-if="loadingRecent" class="divide-y divide-slate-100 dark:divide-slate-800" aria-busy="true" aria-label="Loading observations">
            <li v-for="i in 5" :key="i" class="flex items-center gap-4 px-5 py-4">
              <div class="flex-1 space-y-2">
                <div class="skeleton h-4 w-1/3" />
                <div class="skeleton h-3 w-1/2" />
              </div>
              <div class="skeleton h-5 w-24" />
            </li>
          </ul>
          <EmptyState v-else-if="recent.length === 0" title="No observations yet" icon="beaker" illustrated>
            Results recorded for patients appear here.<template v-if="auth.can('observations', 'create')"> Record the first one to get started.</template>
            <template v-if="auth.can('observations', 'create')" #actions>
              <RouterLink to="/observations/new" class="btn btn-primary"><AppIcon name="plus" class="size-4" /> New observation</RouterLink>
            </template>
          </EmptyState>
          <ul v-else class="divide-y divide-slate-100 dark:divide-slate-800">
            <li v-for="o in recent" :key="o.id">
              <RouterLink
                :to="`/observations/${o.id}`"
                class="list-link flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:gap-4"
              >
                <div class="min-w-0 flex-1">
                  <p class="font-medium break-words text-slate-900 dark:text-white">{{ observationTitle(o) }}</p>
                  <p class="text-muted text-xs break-words">
                    {{ patientNames.nameOf(observationPatientId(o)) ?? `Patient ${shortId(observationPatientId(o))}` }}
                    · <RelativeTime :value="o.effectiveDateTime" />
                  </p>
                </div>
                <div class="flex flex-wrap items-center gap-2 sm:justify-end">
                  <span v-if="observationListValue(o)" class="font-mono text-sm text-slate-800 tabular-nums dark:text-slate-100">{{
                    observationListValue(o)
                  }}</span>
                  <span v-else class="text-muted text-sm">No value</span>
                  <StatusBadge v-if="isAbnormal(o)" tone="danger">Abnormal</StatusBadge>
                  <ObservationStatus :status="o.status" />
                </div>
              </RouterLink>
            </li>
          </ul>
        </section>

        <div :class="['space-y-6', canObservations ? '' : 'lg:col-span-3 lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0']">
          <section v-if="actions.length" class="card" aria-labelledby="actions-title">
            <div class="card-header">
              <h2 id="actions-title" class="card-title">Quick actions</h2>
            </div>
            <ul class="p-2">
              <li v-for="a in actions" :key="a.to">
                <RouterLink :to="a.to" class="list-link group flex items-center gap-3 rounded-lg px-3 py-2.5">
                  <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 transition-colors group-focus-visible:bg-brand-50 group-focus-visible:text-brand-700 text-slate-600 group-hover:bg-brand-50 group-hover:text-brand-700 dark:bg-slate-800 dark:text-slate-300 dark:group-hover:bg-brand-950/60 dark:group-focus-visible:bg-brand-950/60 dark:group-hover:text-brand-300 dark:group-focus-visible:text-brand-300">
                    <AppIcon :name="a.icon" class="size-5" />
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block text-sm font-medium text-slate-900 dark:text-white">{{ a.label }}</span>
                    <span class="text-muted block text-xs">{{ a.text }}</span>
                  </span>
                  <AppIcon name="chevron-right" class="text-muted size-4 transition-transform group-hover:translate-x-0.5 group-focus-visible:translate-x-0.5" />
                </RouterLink>
              </li>
            </ul>
          </section>

          <section class="card" aria-labelledby="status-title">
            <div class="card-header">
              <h2 id="status-title" class="card-title">System status</h2>
              <button type="button" class="btn btn-ghost btn-sm" :disabled="checking" @click="checkNow">
                <AppIcon name="refresh" :class="checking ? 'size-4 motion-safe:animate-spin' : 'size-4'" /> Check now
              </button>
            </div>
            <dl class="card-body space-y-3 text-sm">
              <div class="flex items-center justify-between gap-3">
                <dt class="text-muted flex items-center gap-2"><AppIcon name="server" class="size-4" /> API</dt>
                <dd :class="['flex items-center gap-2 font-medium', healthTone]" role="status">
                  <span :class="['size-2 rounded-full', healthDot]" aria-hidden="true" />
                  {{ HEALTH_LABELS[health.state.value] }}
                </dd>
              </div>
              <div v-for="(v, k) in health.result.value?.checks ?? {}" :key="k" class="flex items-center justify-between gap-3">
                <dt class="text-muted pl-6">{{ sentenceCase(String(k)) }}</dt>
                <dd class="font-medium text-slate-800 dark:text-slate-200">{{ String(v).toLowerCase() === 'ok' ? 'OK' : sentenceCase(String(v)) }}</dd>
              </div>
              <div v-if="health.result.value?.version" class="flex items-center justify-between gap-3">
                <dt class="text-muted pl-6">Version</dt>
                <dd class="font-mono text-xs text-slate-800 dark:text-slate-200">{{ health.result.value.version }}</dd>
              </div>
              <p v-if="health.checkedAt.value" class="text-muted border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                Last checked {{ health.checkedAt.value.toLocaleTimeString() }}. Checks again every 30 seconds.
              </p>
            </dl>
          </section>
        </div>
      </div>
    </template>
  </div>
</template>
