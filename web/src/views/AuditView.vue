<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '@/api'
import type { AuditEvent, AuditQuery, AuditResourceType, Page, UserInfo } from '@/api/types'
import { AUDIT_RESOURCE_TYPES } from '@/api/types'
import { isPastEnd, shortId, sentenceCase, userName } from '@/lib/format'
import { compactQuery, focusFirstVisible, qint, qs, replaceQuery, RESULTS_FOCUS, useFocusAfterLoad } from '@/lib/query'
import { focusFirstInvalid } from '@/lib/formErrors'
import { isIsoDate, isUuid } from '@/lib/validation'
import AppIcon from '@/components/AppIcon.vue'
import ClientAddress from '@/components/ClientAddress.vue'
import EmptyState from '@/components/EmptyState.vue'
import ListPastEnd from '@/components/ListPastEnd.vue'
import ListStatus from '@/components/ListStatus.vue'
import PageHeader from '@/components/PageHeader.vue'
import PaginationBar from '@/components/PaginationBar.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import RelativeTime from '@/components/RelativeTime.vue'
import StatusBadge, { type Tone } from '@/components/StatusBadge.vue'
import TableSkeleton from '@/components/TableSkeleton.vue'

const route = useRoute()
const router = useRouter()

const keys = ['actor', 'resource', 'resourceType', 'from', 'to'] as const
const filters = reactive<Record<(typeof keys)[number], string>>({ actor: '', resource: '', resourceType: '', from: '', to: '' })
const localErrors = reactive<Record<string, string>>({})
const page = ref<Page<AuditEvent> | null>(null)
const loading = ref(false)
const error = ref<unknown>(null)
const users = ref<Map<string, UserInfo>>(new Map())

const pageNo = computed(() => qint(route.query, 'page', 1))
const limit = computed(() => qint(route.query, 'limit', 50, 1, 100))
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

const actionTones: Record<string, Tone> = { create: 'success', read: 'info', list: 'neutral', update: 'warning', delete: 'danger' }

async function loadUsers(): Promise<void> {
  try {
    const p = await api.users.list({ limit: 100 })
    users.value = new Map(p.data.map((u) => [u.id, u]))
  } catch {
    // Names are a convenience; IDs still show.
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  const rt = qs(route.query, 'resourceType')
  const q: AuditQuery = {
    page: pageNo.value,
    limit: limit.value,
    actor: qs(route.query, 'actor') || undefined,
    resource: qs(route.query, 'resource') || undefined,
    resourceType: (AUDIT_RESOURCE_TYPES as readonly string[]).includes(rt) ? (rt as AuditResourceType) : undefined,
    from: qs(route.query, 'from') || undefined,
    to: qs(route.query, 'to') || undefined,
  }
  try {
    page.value = await api.audit.list(q)
  } catch (e) {
    error.value = e
    page.value = null
  } finally {
    loading.value = false
  }
}

function validate(): boolean {
  for (const k of Object.keys(localErrors)) delete localErrors[k]
  if (filters.actor && !isUuid(filters.actor)) localErrors.actor = 'must be a user ID (UUID)'
  if (filters.resource && !isUuid(filters.resource)) localErrors.resource = 'must be a record ID (UUID)'
  if (filters.from && !isIsoDate(filters.from)) localErrors.from = 'must be a date'
  if (filters.to && !isIsoDate(filters.to)) localErrors.to = 'must be a date'
  if (filters.from && filters.to && filters.from > filters.to) localErrors.from = 'must not be after the end date'
  return Object.keys(localErrors).length === 0
}

function apply(extra: Record<string, string | number | undefined> = {}): void {
  if (!validate()) {
    void focusFirstInvalid(document.getElementById('audit-filters') ?? document)
    return
  }
  void replaceQuery(
    router,
    compactQuery({
      ...Object.fromEntries(keys.map((k) => [k, filters[k].trim()])),
      limit: limit.value === 50 ? undefined : limit.value,
      ...extra,
    }),
  )
}

function filterBy(key: 'actor' | 'resource', value: string | undefined): void {
  if (!value) return
  filters[key] = value
  apply()
  // The row may not survive the new results: show the filter it set instead.
  focusFirstVisible(key === 'actor' ? '#a-actor' : '#a-resource', '[aria-controls="audit-filters"]')
}

function clear(): void {
  for (const k of keys) filters[k] = ''
  apply()
  // Clear goes once nothing is filtered: move to the filters, or on phones
  // to the button that opens them.
  focusFirstVisible('#a-actor', '[aria-controls="audit-filters"]')
}

function resourceLink(type: string, id: string): string | undefined {
  if (type === 'patient') return `/patients/${id}`
  if (type === 'observation') return `/observations/${id}`
  if (type === 'user') return `/users/${id}`
  return undefined
}

watch(
  () => route.query,
  () => {
    for (const k of keys) filters[k] = qs(route.query, k)
    void load()
  },
  { immediate: true },
)
onMounted(() => void loadUsers())
</script>

<template>
  <div>
    <PageHeader title="Audit events" description="Who created, viewed, changed or deleted which records. Newest first; no PHI is stored here." />

    <button
      type="button"
      class="btn btn-secondary mb-3 w-full justify-between md:hidden"
      aria-controls="audit-filters"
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
      id="audit-filters"
      :class="['card mb-4 p-4 md:block', filtersOpen ? 'block' : 'hidden']"
      role="search"
      aria-label="Filter audit events"
      novalidate
      @submit.prevent="apply()"
    >
      <!-- The same grid as the observation filters: two rows of three on wide
           screens with the actions closing the second row level with the
           inputs, two columns on tablets and laptops, one on phones. Five in
           a row clipped the dates at 1024 pixels. -->
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <div>
          <label for="a-actor" class="label">Actor</label>
          <select v-if="users.size" id="a-actor" v-model="filters.actor" class="input">
            <option value="">Anyone</option>
            <option v-for="u in users.values()" :key="u.id" :value="u.id">{{ userName(u) }}</option>
          </select>
          <input
            v-else
            id="a-actor"
            v-model="filters.actor"
            class="input font-mono"
            placeholder="User ID"
            :aria-invalid="localErrors.actor ? 'true' : undefined"
            :aria-describedby="localErrors.actor ? 'a-actor-err' : undefined"
          />
          <p v-if="localErrors.actor" id="a-actor-err" class="field-error">Actor {{ localErrors.actor }}</p>
        </div>
        <div>
          <label for="a-type" class="label">Resource type</label>
          <select id="a-type" v-model="filters.resourceType" class="input">
            <option value="">Any</option>
            <option v-for="t in AUDIT_RESOURCE_TYPES" :key="t" :value="t">{{ sentenceCase(t) }}</option>
          </select>
        </div>
        <div>
          <label for="a-resource" class="label">Record ID</label>
          <input
            id="a-resource"
            v-model="filters.resource"
            class="input font-mono"
            placeholder="UUID"
            :aria-invalid="localErrors.resource ? 'true' : undefined"
            :aria-describedby="localErrors.resource ? 'a-resource-err' : undefined"
          />
          <p v-if="localErrors.resource" id="a-resource-err" class="field-error">Record ID {{ localErrors.resource }}</p>
        </div>
        <div>
          <label for="a-from" class="label">From</label>
          <input
            id="a-from"
            v-model="filters.from"
            type="date"
            class="input"
            :aria-invalid="localErrors.from ? 'true' : undefined"
            :aria-describedby="localErrors.from ? 'a-from-err' : undefined"
          />
          <p v-if="localErrors.from" id="a-from-err" class="field-error">From {{ localErrors.from }}</p>
        </div>
        <div>
          <label for="a-to" class="label">To</label>
          <input
            id="a-to"
            v-model="filters.to"
            type="date"
            class="input"
            :aria-invalid="localErrors.to ? 'true' : undefined"
            :aria-describedby="localErrors.to ? 'a-to-err' : undefined"
          />
          <p v-if="localErrors.to" id="a-to-err" class="field-error">To {{ localErrors.to }}</p>
        </div>
        <div class="form-actions max-sm:mt-1 sm:pt-6.5">
          <button v-if="hasFilters" type="button" class="btn btn-secondary" @click="clear">Clear filters</button>
          <button type="submit" class="btn btn-primary"><AppIcon name="filter" class="size-4" /> Apply filters</button>
        </div>
      </div>
    </form>

    <ListStatus :page="page" :loading="loading" :noun="['audit event', 'audit events']" :filtered="hasFilters" />
    <div class="table-card" data-results>
      <ProblemAlert v-if="error && !page" panel :error="error" :retry="load" />
      <template v-else>
        <!-- Client and Request show from xl. With Client from lg, Records
             had 168 pixels at 1024, so a list event's three ID chips stacked
             and the row grew to 105 pixels. From md to xl the client address
             is a muted line under the actor instead. -->
        <div v-if="page?.data.length !== 0" class="table-scroll">
          <table role="table" :class="['table-base table-stack', { 'table-loading': loading && page }]" :aria-busy="loading">
            <caption class="sr-only">Audit events</caption>
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col">When</th>
                <th role="columnheader" scope="col">Actor</th>
                <th role="columnheader" scope="col">Action</th>
                <th role="columnheader" scope="col">Records</th>
                <th role="columnheader" scope="col" class="hidden xl:table-cell">Client</th>
                <th role="columnheader" scope="col" class="hidden xl:table-cell">Request</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              <TableSkeleton v-if="loading && !page" :rows="8" :cols="['', '', '', '', 'hidden xl:table-cell', 'hidden xl:table-cell']" />
              <tr v-for="e in page?.data ?? []" :key="e.id" role="row" class="row-hover">
                <td role="cell" class="cell-primary whitespace-nowrap tabular-nums"><RelativeTime :value="e.occurredAt" show-absolute /></td>
                <td role="cell" data-label="Actor">
                  <button
                    v-if="e.actorId"
                    type="button"
                    class="link inline-flex min-h-6 items-center text-left"
                    :title="'Show only events by ' + (users.get(e.actorId) ? userName(users.get(e.actorId)) : e.actorId)"
                    @click="filterBy('actor', e.actorId)"
                  >
                    <span class="sr-only">Show only events by </span>{{ users.get(e.actorId) ? userName(users.get(e.actorId)) : shortId(e.actorId) }}
                  </button>
                  <span v-else class="text-muted">Anonymous</span>
                  <!-- Below xl the Client column is hidden, so the address
                       sits under the actor, as Category sits under the
                       observation name. w-0 min-w-full keeps it out of the
                       column's sizing: it fills the width the names give the
                       column, and an IPv6 address wraps rather than widening
                       it, which would push Records' ID chips onto a second
                       line. It wraps after a colon, between groups, and
                       inside a group only if one group cannot fit. -->
                  <span
                    v-if="e.clientIp"
                    class="text-muted hidden w-0 min-w-full font-mono text-xs wrap-anywhere md:block xl:hidden"
                    data-client-line
                    ><span class="sr-only">Client </span><ClientAddress :value="e.clientIp" /></span
                  >
                </td>
                <td role="cell" class="whitespace-nowrap" data-label="Action">
                  <span>
                    <StatusBadge :tone="actionTones[e.action] ?? 'neutral'">{{ sentenceCase(e.action) }}</StatusBadge>
                    <span class="text-muted ml-2">{{ e.resourceType }}</span>
                  </span>
                </td>
                <td role="cell" data-label="Records">
                  <span v-if="e.resourceIds.length === 0" class="text-muted">None</span>
                  <span v-else class="flex flex-wrap items-center justify-end gap-1 md:justify-start">
                    <template v-for="id in e.resourceIds.slice(0, 3)" :key="id">
                      <RouterLink
                        v-if="resourceLink(e.resourceType, id) && e.action !== 'delete'"
                        :to="resourceLink(e.resourceType, id)!"
                        class="inline-flex min-h-6 items-center rounded bg-slate-100 px-1.5 font-mono text-xs text-slate-800 hover:bg-brand-50 hover:text-brand-800 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-brand-950/60 dark:hover:text-brand-200"
                        :title="id"
                      >
                        {{ shortId(id) }}
                      </RouterLink>
                      <span v-else class="inline-flex min-h-6 items-center rounded bg-slate-100 px-1.5 font-mono text-xs dark:bg-slate-800" :title="id">{{ shortId(id) }}</span>
                    </template>
                    <span v-if="e.resourceIds.length > 3" class="text-muted text-xs">+{{ e.resourceIds.length - 3 }} more</span>
                  </span>
                </td>
                <!-- An IPv6 address may wrap after a colon here too, so it
                     does not widen Client and squeeze Records and Request. -->
                <td role="cell" class="hidden font-mono text-xs xl:table-cell" data-client><ClientAddress v-if="e.clientIp" :value="e.clientIp" /></td>
                <td role="cell" class="hidden font-mono text-xs whitespace-nowrap xl:table-cell" :title="e.requestId">{{ shortId(e.requestId) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <ListPastEnd v-if="page && pastEnd" :page="page" :noun="['audit event', 'audit events']" :filtered="hasFilters" @go="goToPage" />
        <EmptyState
          v-else-if="page && page.data.length === 0"
          :title="hasFilters ? 'No matching audit events' : 'No audit events yet'"
          :icon="hasFilters ? 'search' : 'shield'"
          :illustrated="!hasFilters"
        >
          <template v-if="hasFilters">Try widening the date range or removing a filter.</template>
          <template v-else>Sign ins, record views and changes appear here as staff use HealthHub.</template>
          <template v-if="hasFilters" #actions>
            <button type="button" class="btn btn-secondary" @click="clear">Clear filters</button>
          </template>
        </EmptyState>
        <PaginationBar
          v-if="page && page.total > 0 && !pastEnd"
          :page="page.page"
          :limit="page.limit"
          :total="page.total"
          :total-pages="page.totalPages"
          :limits="[25, 50, 100]"
          @update:page="(p) => apply({ page: p > 1 ? p : undefined })"
          @update:limit="(l) => apply({ limit: l === 50 ? undefined : l })"
        />
      </template>
    </div>
  </div>
</template>
