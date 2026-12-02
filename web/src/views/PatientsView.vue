<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '@/api'
import type { Gender, Page, Patient, PatientQuery } from '@/api/types'
import { GENDERS } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { age, formatDate, patientName, titleCase } from '@/lib/format'
import { parsePatientSearch } from '@/lib/patientForm'
import { compactQuery, qint, qs } from '@/lib/query'
import AppIcon from '@/components/AppIcon.vue'
import EmptyState from '@/components/EmptyState.vue'
import PageHeader from '@/components/PageHeader.vue'
import PaginationBar from '@/components/PaginationBar.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import TableSkeleton from '@/components/TableSkeleton.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const filters = reactive({ q: '', gender: '', active: '' })
const page = ref<Page<Patient> | null>(null)
const loading = ref(false)
const error = ref<unknown>(null)

const pageNo = computed(() => qint(route.query, 'page', 1))
const limit = computed(() => qint(route.query, 'limit', 20, 1, 100))
const searchMode = computed(() => {
  const p = parsePatientSearch(filters.q)
  if (p.birthdate) return 'birth date'
  if (p.telecom) return 'phone or email'
  if (p.family) return 'family name'
  return ''
})

function syncFromRoute(): void {
  filters.q = qs(route.query, 'q')
  filters.gender = qs(route.query, 'gender')
  filters.active = qs(route.query, 'active')
}

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  const query: PatientQuery = {
    page: pageNo.value,
    limit: limit.value,
    ...parsePatientSearch(qs(route.query, 'q')),
    gender: (GENDERS as readonly string[]).includes(qs(route.query, 'gender')) ? (qs(route.query, 'gender') as Gender) : undefined,
    active: qs(route.query, 'active') === 'true' ? true : qs(route.query, 'active') === 'false' ? false : undefined,
  }
  try {
    page.value = await api.patients.list(query)
  } catch (err) {
    error.value = err
    page.value = null
  } finally {
    loading.value = false
  }
}

function apply(extra: Record<string, string | number | undefined> = {}): void {
  void router.replace({
    query: compactQuery({ q: filters.q.trim(), gender: filters.gender, active: filters.active, limit: limit.value === 20 ? undefined : limit.value, ...extra }),
  })
}

function clear(): void {
  filters.q = ''
  filters.gender = ''
  filters.active = ''
  apply()
}

const hasFilters = computed(() => !!(qs(route.query, 'q') || qs(route.query, 'gender') || qs(route.query, 'active')))

watch(
  () => route.query,
  () => {
    syncFromRoute()
    void load()
  },
  { immediate: true },
)
</script>

<template>
  <div>
    <PageHeader title="Patients" description="Demographic records. Names and contact details are encrypted at rest.">
      <template #actions>
        <RouterLink v-if="auth.can('patients', 'create')" to="/patients/new" class="btn btn-primary">
          <AppIcon name="plus" class="size-4" /> New patient
        </RouterLink>
      </template>
    </PageHeader>

    <form class="card mb-4 p-4" role="search" aria-label="Search patients" @submit.prevent="apply()">
      <div class="grid grid-cols-2 gap-3 md:grid-cols-[minmax(0,1fr)_11rem_12rem_auto]">
        <div class="col-span-2 md:col-span-1">
          <label for="patient-search" class="label">Search</label>
          <div class="relative">
            <AppIcon name="search" class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
            <input
              id="patient-search"
              v-model="filters.q"
              type="search"
              class="input pl-9"
              placeholder="Family name, phone, email or YYYY-MM-DD"
              aria-describedby="patient-search-hint"
              enterkeyhint="search"
            />
          </div>
        </div>
        <div>
          <label for="patient-gender" class="label">Gender</label>
          <select id="patient-gender" v-model="filters.gender" class="input" @change="apply()">
            <option value="">Any gender</option>
            <option v-for="g in GENDERS" :key="g" :value="g">{{ titleCase(g) }}</option>
          </select>
        </div>
        <div>
          <label for="patient-active" class="label">Status</label>
          <select id="patient-active" v-model="filters.active" class="input" @change="apply()">
            <option value="">Any status</option>
            <option value="true">Active only</option>
            <option value="false">Inactive only</option>
          </select>
        </div>
        <div class="col-span-2 flex items-end gap-2 md:col-span-1">
          <button type="submit" class="btn btn-primary flex-1 md:flex-none"><AppIcon name="search" class="size-4" /> Search</button>
          <button v-if="hasFilters" type="button" class="btn btn-secondary flex-1 md:flex-none" @click="clear">Clear</button>
        </div>
      </div>
      <p id="patient-search-hint" class="field-hint">
        Exact match, not case sensitive.
        <span v-if="searchMode" class="font-medium text-slate-700 dark:text-slate-300">Searching by {{ searchMode }}.</span>
      </p>
    </form>

    <div class="table-card">
      <div v-if="error && !page" class="p-5"><ProblemAlert :error="error" :retry="load" /></div>
      <template v-else>
        <ProblemAlert v-if="error" :error="error" :retry="load" class="m-4" />
        <div class="table-scroll">
          <table role="table" :class="['table-base table-stack', { 'table-loading': loading && page }]" :aria-busy="loading">
            <caption class="sr-only">Patients</caption>
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col" class="w-[30%]">Name</th>
                <th role="columnheader" scope="col">Gender</th>
                <th role="columnheader" scope="col">Birth date</th>
                <th role="columnheader" scope="col" class="hidden md:table-cell">Contact</th>
                <th role="columnheader" scope="col">Status</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              <TableSkeleton v-if="loading && !page" :cols="['', '', '', 'hidden md:table-cell', '']" />
              <tr v-for="p in page?.data ?? []" :key="p.id" role="row" class="row-hover">
                <td role="cell" class="cell-primary">
                  <RouterLink :to="`/patients/${p.id}`" class="link">{{ patientName(p) }}</RouterLink>
                </td>
                <td role="cell" data-label="Gender">{{ titleCase(p.gender) }}</td>
                <td role="cell" class="whitespace-nowrap tabular-nums" data-label="Birth date">
                  <template v-if="p.birthDate">
                    {{ formatDate(p.birthDate) }}
                    <span v-if="age(p.birthDate) !== undefined" class="text-muted">({{ age(p.birthDate) }}y)</span>
                  </template>
                  <span v-else class="text-muted">Not recorded</span>
                </td>
                <td role="cell" class="hidden max-w-xs truncate md:table-cell" data-label="Contact">
                  <template v-if="p.telecom?.[0]?.value">{{ p.telecom[0].value }}</template>
                  <span v-else class="text-muted">None</span>
                </td>
                <td role="cell" data-label="Status">
                  <StatusBadge :tone="p.active ? 'success' : 'neutral'" dot>{{ p.active ? 'Active' : 'Inactive' }}</StatusBadge>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <EmptyState v-if="page && page.data.length === 0" :title="hasFilters ? 'No matching patients' : 'No patients yet'" icon="patients">
          <template v-if="hasFilters">Search matches whole values exactly. Check the spelling, or search by another field.</template>
          <template v-else-if="auth.can('patients', 'create')">Create the first patient record to get started.</template>
          <template v-else>Patient records appear here once staff create them.</template>
          <template v-if="hasFilters || auth.can('patients', 'create')" #actions>
            <button v-if="hasFilters" type="button" class="btn btn-secondary" @click="clear">Clear search</button>
            <RouterLink v-else to="/patients/new" class="btn btn-primary"><AppIcon name="plus" class="size-4" /> New patient</RouterLink>
          </template>
        </EmptyState>
        <PaginationBar
          v-if="page && page.total > 0"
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
