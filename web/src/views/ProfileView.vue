<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { api } from '@/api'
import type { UserInfo } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime, initials, userName } from '@/lib/format'
import { ROLE_DESCRIPTIONS, ROLE_LABELS, ROLE_TONES } from '@/lib/permissions'
import AppIcon from '@/components/AppIcon.vue'
import CopyButton from '@/components/CopyButton.vue'
import PageHeader from '@/components/PageHeader.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import StatusBadge from '@/components/StatusBadge.vue'

const auth = useAuthStore()
const profile = ref<UserInfo | null>(auth.user)
const error = ref<unknown>(null)

async function load(): Promise<void> {
  error.value = null
  try {
    profile.value = await api.auth.profile()
    auth.setUser(profile.value)
  } catch (e) {
    error.value = e
  }
}

onMounted(load)
</script>

<template>
  <div class="max-w-3xl">
    <PageHeader title="Profile" description="Your account details. An administrator manages your roles.">
      <template #actions>
        <RouterLink to="/profile/email" class="btn btn-secondary"><AppIcon name="user" class="size-4" /> Change email</RouterLink>
        <RouterLink to="/profile/password" class="btn btn-secondary"><AppIcon name="key" class="size-4" /> Change password</RouterLink>
      </template>
    </PageHeader>

    <ProblemAlert v-if="error" :error="error" :retry="load" class="mb-4" />

    <section v-if="profile" class="card overflow-hidden" aria-label="Account">
      <div class="flex flex-wrap items-center gap-4 border-b border-slate-200 p-5 dark:border-slate-800">
        <span
          class="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-100 text-lg font-semibold text-brand-800 dark:bg-brand-900 dark:text-brand-200"
          aria-hidden="true"
        >
          {{ initials(userName(profile)) }}
        </span>
        <div class="min-w-0 flex-1">
          <p class="text-lg font-semibold break-words">{{ userName(profile) }}</p>
          <p class="text-muted text-sm break-all">{{ profile.email }}</p>
        </div>
        <StatusBadge :tone="profile.active ? 'success' : 'neutral'" dot>{{ profile.active ? 'Active' : 'Deactivated' }}</StatusBadge>
      </div>
      <dl class="grid gap-5 p-5 sm:grid-cols-2">
        <div class="sm:col-span-2">
          <dt class="term">Roles</dt>
          <dd class="mt-2 space-y-2">
            <div v-for="r in profile.roles" :key="r" class="flex flex-wrap items-baseline gap-2">
              <StatusBadge :tone="ROLE_TONES[r] ?? 'neutral'">{{ ROLE_LABELS[r] ?? r }}</StatusBadge>
              <span class="text-sm text-slate-600 dark:text-slate-300">{{ ROLE_DESCRIPTIONS[r] }}</span>
            </div>
            <p v-if="profile.roles.length === 0" class="text-muted text-sm">No roles assigned. Ask an administrator for access.</p>
          </dd>
        </div>
        <div>
          <dt class="term">Last sign in</dt>
          <dd class="mt-1 text-sm">
            <template v-if="profile.lastLoginAt">{{ formatDateTime(profile.lastLoginAt) }}</template>
            <span v-else class="text-muted">Never</span>
          </dd>
        </div>
        <div>
          <dt class="term">Account created</dt>
          <dd class="mt-1 text-sm">{{ formatDateTime(profile.createdAt) }}</dd>
        </div>
        <div>
          <dt class="term">Session expires</dt>
          <dd class="mt-1 text-sm">
            {{ auth.expiresAt ? formatDateTime(new Date(auth.expiresAt).toISOString()) : '' }}
            <span class="text-muted block text-xs">Renewed automatically while you are active.</span>
          </dd>
        </div>
        <div>
          <dt class="term">User ID</dt>
          <dd class="mt-1 flex items-center gap-1">
            <span class="min-w-0 font-mono text-xs break-all select-all">{{ profile.id }}</span>
            <CopyButton :value="profile.id" label="Copy user ID" />
          </dd>
        </div>
      </dl>
    </section>

    <div v-else-if="!error" class="card space-y-4 p-5" aria-busy="true" aria-label="Loading profile">
      <div class="flex items-center gap-4">
        <div class="skeleton size-14 rounded-full" />
        <div class="flex-1 space-y-2">
          <div class="skeleton h-5 w-48" />
          <div class="skeleton h-4 w-36" />
        </div>
      </div>
    </div>
  </div>
</template>
