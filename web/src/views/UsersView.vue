<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '@/api'
import type { Page, UserInfo } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { initials, isPastEnd, userName } from '@/lib/format'
import { compactQuery, qint, replaceQuery, RESULTS_FOCUS, useFocusAfterLoad } from '@/lib/query'
import AppIcon from '@/components/AppIcon.vue'
import EmptyState from '@/components/EmptyState.vue'
import ListPastEnd from '@/components/ListPastEnd.vue'
import ListStatus from '@/components/ListStatus.vue'
import PageHeader from '@/components/PageHeader.vue'
import PaginationBar from '@/components/PaginationBar.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import RelativeTime from '@/components/RelativeTime.vue'
import RoleBadges from '@/components/RoleBadges.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import TableSkeleton from '@/components/TableSkeleton.vue'

const auth = useAuthStore()
const canEdit = computed(() => auth.can('users', 'update'))
const route = useRoute()
const router = useRouter()

const page = ref<Page<UserInfo> | null>(null)
const loading = ref(false)
const error = ref<unknown>(null)
const pageNo = computed(() => qint(route.query, 'page', 1))
const limit = computed(() => qint(route.query, 'limit', 20, 1, 100))

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    page.value = await api.users.list({ page: pageNo.value, limit: limit.value })
  } catch (err) {
    error.value = err
    page.value = null
  } finally {
    loading.value = false
  }
}

function go(p: number, l = limit.value): void {
  void replaceQuery(router, compactQuery({ page: p > 1 ? p : undefined, limit: l === 20 ? undefined : l }))
}

/** The page asked for is past the end of the results. */
const pastEnd = computed(() => isPastEnd(page.value))
const focusAfterLoad = useFocusAfterLoad(loading)

/** Goes back to a page with results, from a page past the end. */
function goToPage(n: number): void {
  go(n)
  focusAfterLoad(...RESULTS_FOCUS)
}

watch(() => route.query, () => void load(), { immediate: true })
</script>

<template>
  <div>
    <PageHeader title="Users" description="Staff accounts and their roles, sorted by email.">
      <template #actions>
        <RouterLink v-if="auth.can('users', 'create')" to="/users/new" class="btn btn-primary">
          <AppIcon name="plus" class="size-4" /> New user
        </RouterLink>
      </template>
    </PageHeader>

    <ListStatus :page="page" :loading="loading" :noun="['user', 'users']" />
    <div class="table-card" data-results>
      <ProblemAlert v-if="error && !page" panel :error="error" :retry="load" />
      <template v-else>
        <div v-if="page?.data.length !== 0" class="table-scroll">
          <table role="table" :class="['table-base table-stack', { 'table-loading': loading && page }]" :aria-busy="loading">
            <caption class="sr-only">Users</caption>
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col" class="w-[34%]">User</th>
                <th role="columnheader" scope="col">Roles</th>
                <th role="columnheader" scope="col">Status</th>
                <th role="columnheader" scope="col">Last sign in</th>
                <th v-if="canEdit" role="columnheader" scope="col" class="hidden w-px md:table-cell"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              <TableSkeleton v-if="loading && !page" :rows="4" :cols="['', '', '', '', ...(canEdit ? ['hidden md:table-cell'] : [])]" />
              <tr v-for="u in page?.data ?? []" :key="u.id" role="row" :class="canEdit ? 'row-link' : 'row-hover'">
                <td role="cell" class="cell-primary">
                  <div class="flex items-center gap-3">
                    <span
                      class="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      aria-hidden="true"
                    >
                      {{ initials(userName(u)) }}
                    </span>
                    <div class="min-w-0">
                      <p class="truncate font-medium text-slate-900 dark:text-white">
                        <RouterLink v-if="canEdit" :to="`/users/${u.id}`" class="link row-link-target">{{ userName(u) }}</RouterLink>
                        <template v-else>{{ userName(u) }}</template>
                        <span v-if="u.id === auth.user?.id" class="text-muted ml-1 text-xs font-normal">(you)</span>
                      </p>
                      <p class="text-muted truncate text-xs">{{ u.email }}</p>
                    </div>
                  </div>
                </td>
                <td role="cell" data-label="Roles"><RoleBadges :roles="u.roles" class="justify-end md:justify-start" /></td>
                <td role="cell" data-label="Status">
                  <StatusBadge :tone="u.active ? 'success' : 'neutral'" dot>{{ u.active ? 'Active' : 'Deactivated' }}</StatusBadge>
                </td>
                <!-- The exact time shows under the relative one from xl. At
                     1024 pixels it made the table 19 pixels wider than its
                     card. Every other column is already at its content
                     width there, and the User column could only give up
                     that much by cutting short a typical email address. -->
                <td role="cell" class="whitespace-nowrap tabular-nums" data-label="Last sign in">
                  <RelativeTime v-if="u.lastLoginAt" :value="u.lastLoginAt" absolute-from="xl" />
                  <span v-else class="text-muted">Never</span>
                </td>
                <td v-if="canEdit" role="cell" class="cell-actions hidden text-right md:table-cell">
                  <RouterLink :to="`/users/${u.id}`" class="btn btn-secondary btn-sm" :aria-label="`Edit ${userName(u)}`">
                    <AppIcon name="pencil" class="size-4" /> Edit
                  </RouterLink>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <ListPastEnd v-if="page && pastEnd" :page="page" :noun="['user', 'users']" @go="goToPage" />
        <EmptyState v-else-if="page && page.data.length === 0" title="No users yet" icon="users" illustrated>
          Staff accounts appear here once they are created.<template v-if="auth.can('users', 'create')"> Create one for each person who needs to sign in.</template>
          <template v-if="auth.can('users', 'create')" #actions>
            <RouterLink to="/users/new" class="btn btn-primary"><AppIcon name="plus" class="size-4" /> New user</RouterLink>
          </template>
        </EmptyState>
        <PaginationBar
          v-if="page && page.total > 0 && !pastEnd"
          :page="page.page"
          :limit="page.limit"
          :total="page.total"
          :total-pages="page.totalPages"
          @update:page="(p) => go(p)"
          @update:limit="(l) => go(1, l)"
        />
      </template>
    </div>
  </div>
</template>
