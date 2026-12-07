<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '@/api'
import type { Gender, Page, Patient, PatientQuery } from '@/api/types'
import { GENDERS } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { age, formatDate, isPastEnd, patientName, sentenceCase } from '@/lib/format'
import { parsePatientSearch } from '@/lib/patientForm'
import { collapseSpaces, describeGivenFamily, givenFamilySearch, matchesGivenNames } from '@/lib/patientSearch'
import { compactQuery, focusFirstVisible, qint, qs, replaceQuery, RESULTS_FOCUS, useFocusAfterLoad } from '@/lib/query'
import AppIcon from '@/components/AppIcon.vue'
import EmptyState from '@/components/EmptyState.vue'
import ListPastEnd from '@/components/ListPastEnd.vue'
import ListStatus from '@/components/ListStatus.vue'
import PageHeader from '@/components/PageHeader.vue'
import PaginationBar from '@/components/PaginationBar.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import TableSkeleton from '@/components/TableSkeleton.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const filters = reactive({ q: '', gender: '', active: '', match: '' })
const page = ref<Page<Patient> | null>(null)
const loading = ref(false)
const error = ref<unknown>(null)

const pageNo = computed(() => qint(route.query, 'page', 1))
const limit = computed(() => qint(route.query, 'limit', 20, 1, 100))

// Text of several words can be one family name ("van der Berg") or given
// names then a family name ("Anna Berg"). The API matches whole family
// names only, so the second searches the last word and keeps the patients
// whose given names start with the words before it. That narrowing happens
// here, over at most SCAN_LIMIT patients of that family name.
const SCAN_LIMIT = 100
/** How the text in the box reads as given names then a family name, if it can. */
const typedSplit = computed(() => givenFamilySearch(filters.q))
/** The given and family name search the page shows, from the URL. */
const appliedSplit = computed(() => (qs(route.query, 'match') === 'given' ? givenFamilySearch(qs(route.query, 'q')) : null))
/** Patients with that family name before narrowing, and whether one request could not check them all. */
const familyTotal = ref(0)
const scanTruncated = ref(false)

const searchMode = computed(() => {
  const p = parsePatientSearch(filters.q)
  if (p.birthdate) return 'birth date'
  if (p.telecom) return 'phone or email'
  if (typedSplit.value && filters.match === 'given') return describeGivenFamily(typedSplit.value)
  if (p.family) return 'family name'
  return ''
})

function syncFromRoute(): void {
  filters.q = qs(route.query, 'q')
  filters.gender = qs(route.query, 'gender')
  filters.active = qs(route.query, 'active')
  filters.match = qs(route.query, 'match') === 'given' ? 'given' : ''
}

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  const narrowing: Pick<PatientQuery, 'gender' | 'active'> = {
    gender: (GENDERS as readonly string[]).includes(qs(route.query, 'gender')) ? (qs(route.query, 'gender') as Gender) : undefined,
    active: qs(route.query, 'active') === 'true' ? true : qs(route.query, 'active') === 'false' ? false : undefined,
  }
  const split = appliedSplit.value
  try {
    if (split) {
      const all = await api.patients.list({ family: split.family, ...narrowing, page: 1, limit: SCAN_LIMIT })
      const kept = all.data.filter((p) => matchesGivenNames(p, split.given))
      familyTotal.value = all.total
      scanTruncated.value = all.total > all.data.length
      const totalPages = Math.max(1, Math.ceil(kept.length / limit.value))
      // A page past the end stays as asked, as the API leaves it on every
      // other list, so it says "There is no page 4" rather than quietly
      // showing the last page under an address that names another.
      const n = pageNo.value
      page.value = { data: kept.slice((n - 1) * limit.value, n * limit.value), page: n, limit: limit.value, total: kept.length, totalPages }
    } else {
      scanTruncated.value = false
      page.value = await api.patients.list({ page: pageNo.value, limit: limit.value, ...parsePatientSearch(qs(route.query, 'q')), ...narrowing })
    }
  } catch (err) {
    error.value = err
    page.value = null
  } finally {
    loading.value = false
  }
}

function apply(extra: Record<string, string | number | undefined> = {}): void {
  void replaceQuery(
    router,
    compactQuery({
      q: filters.q.trim(),
      gender: filters.gender,
      active: filters.active,
      match: typedSplit.value && filters.match === 'given' ? 'given' : undefined,
      limit: limit.value === 20 ? undefined : limit.value,
      ...extra,
    }),
  )
}

/** Runs the search again, reading the text as given names then a family name. */
function searchGivenFamily(): void {
  filters.match = 'given'
  apply()
  // The button goes with the empty result; the choice it made stays.
  void nextTick(() => focusFirstVisible('input[name="patient-match"]:checked', '#patient-search'))
}

function clear(): void {
  filters.q = ''
  filters.gender = ''
  filters.active = ''
  filters.match = ''
  apply()
  // Clear goes once nothing is filtered, so start the next search instead.
  focusFirstVisible('#patient-search')
}

/** The whole text found nobody as one family name, so the other reading is worth offering. */
const offerGivenFamily = computed(() => !appliedSplit.value && !!givenFamilySearch(qs(route.query, 'q')) && page.value?.total === 0)
const appliedText = computed(() => collapseSpaces(qs(route.query, 'q')))

const hasFilters = computed(() => !!(qs(route.query, 'q') || qs(route.query, 'gender') || qs(route.query, 'active')))

/** The page asked for is past the end of the results. */
const pastEnd = computed(() => isPastEnd(page.value))
const focusAfterLoad = useFocusAfterLoad(loading)

/** Goes back to a page with results, from a page past the end. */
function goToPage(n: number): void {
  apply({ page: n > 1 ? n : undefined })
  focusAfterLoad(...RESULTS_FOCUS)
}

/** Why a search found nobody, naming what was searched, and what to try next. */
const noMatchText = computed(() => {
  const narrowed = !!(qs(route.query, 'gender') || qs(route.query, 'active'))
  const text = appliedText.value
  if (!text) return 'No patient matches the gender and status chosen.'
  const p = parsePatientSearch(qs(route.query, 'q'))
  const also = narrowed ? ' The gender or status filter may also be hiding a match.' : ''
  if (p.birthdate) return `No patient was born on ${formatDate(p.birthdate)}.${also}`
  if (p.telecom) return `No patient has the phone number or email "${text}". Enter it in full, as it was recorded.${also}`
  return `No patient has the family name "${text}". Names must match in full, so check the spelling, or search by phone, email or birth date.${also}`
})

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
              placeholder="Name, phone, email or YYYY-MM-DD"
              aria-describedby="patient-search-hint"
              enterkeyhint="search"
            />
          </div>
        </div>
        <div>
          <label for="patient-gender" class="label">Gender</label>
          <select id="patient-gender" v-model="filters.gender" class="input" @change="apply()">
            <option value="">Any gender</option>
            <option v-for="g in GENDERS" :key="g" :value="g">{{ sentenceCase(g) }}</option>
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
          <button v-if="hasFilters" type="button" class="btn btn-secondary flex-1 md:flex-none" @click="clear">Clear search</button>
        </div>
      </div>
      <p id="patient-search-hint" class="field-hint">
        Exact match, not case sensitive.
        <span v-if="searchMode" class="font-medium text-slate-700 dark:text-slate-300">Searching by {{ searchMode }}.</span>
      </p>
      <fieldset v-if="typedSplit" class="mt-3">
        <legend class="label">Read the name as</legend>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label class="choice py-2.5">
            <input v-model="filters.match" type="radio" name="patient-match" value="" class="checkbox mt-0.5" @change="apply()" />
            <span class="min-w-0 text-sm">
              <span class="block font-medium text-slate-900 dark:text-white">One family name</span>
              <span class="text-muted block text-xs break-words">Family name "{{ collapseSpaces(filters.q) }}"</span>
            </span>
          </label>
          <label class="choice py-2.5">
            <input v-model="filters.match" type="radio" name="patient-match" value="given" class="checkbox mt-0.5" @change="apply()" />
            <span class="min-w-0 text-sm">
              <span class="block font-medium text-slate-900 dark:text-white">Given name, then family name</span>
              <span class="text-muted block text-xs break-words">
                Family name "{{ typedSplit.family }}", given {{ typedSplit.given.length > 1 ? 'names' : 'name' }} starting "{{
                  typedSplit.given.join(' ')
                }}"
              </span>
            </span>
          </label>
        </div>
      </fieldset>
    </form>

    <ListStatus :page="page" :loading="loading" :noun="['patient', 'patients']" :filtered="hasFilters" />
    <div class="table-card" data-results>
      <ProblemAlert v-if="error && !page" panel :error="error" :retry="load" />
      <template v-else>
        <p
          v-if="scanTruncated && appliedSplit && page"
          class="flex gap-2 border-b border-slate-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-slate-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <AppIcon name="info" class="size-4 shrink-0" />
          <span>
            Checked the first {{ SCAN_LIMIT }} of {{ familyTotal }} patients with the family name "{{ appliedSplit.family }}". Add a gender or
            status filter to check the rest.
          </span>
        </p>
        <!-- Column headings over no rows say nothing: the empty state stands alone. -->
        <div v-if="page?.data.length !== 0" class="table-scroll">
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
              <tr v-for="p in page?.data ?? []" :key="p.id" role="row" class="row-link">
                <td role="cell" class="cell-primary">
                  <RouterLink :to="`/patients/${p.id}`" class="link row-link-target">{{ patientName(p) }}</RouterLink>
                </td>
                <td role="cell" data-label="Gender">{{ sentenceCase(p.gender) }}</td>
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
        <ListPastEnd v-if="page && pastEnd" :page="page" :noun="['patient', 'patients']" :filtered="hasFilters" @go="goToPage" />
        <EmptyState
          v-else-if="page && page.data.length === 0"
          :title="hasFilters ? 'No matching patients' : 'No patients yet'"
          :icon="hasFilters ? 'search' : 'patients'"
          :illustrated="!hasFilters"
        >
          <template v-if="appliedSplit && familyTotal > 0">
            {{ familyTotal === 1 ? 'The one patient' : `None of the ${familyTotal} patients` }} with the family name "{{ appliedSplit.family }}"
            {{ familyTotal === 1 ? 'does not have' : 'has' }} a given name starting "{{ appliedSplit.given.join(' ') }}".
          </template>
          <template v-else-if="offerGivenFamily">
            No patient has the family name "{{ appliedText }}". If it is a given name then a family name, search it that way.
          </template>
          <template v-else-if="hasFilters">{{ noMatchText }}</template>
          <template v-else>
            Patient records appear here once they are created.<template v-if="auth.can('patients', 'create')"> Create the first one to get started.</template>
          </template>
          <template v-if="hasFilters || auth.can('patients', 'create')" #actions>
            <button v-if="offerGivenFamily" type="button" class="btn btn-primary" @click="searchGivenFamily">
              <AppIcon name="search" class="size-4" /> Search as given and family name
            </button>
            <button v-if="hasFilters" type="button" class="btn btn-secondary" @click="clear">Clear search</button>
            <!-- Not found is often the moment to register someone. -->
            <RouterLink v-if="!offerGivenFamily && auth.can('patients', 'create')" to="/patients/new" class="btn btn-primary">
              <AppIcon name="plus" class="size-4" /> New patient
            </RouterLink>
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
