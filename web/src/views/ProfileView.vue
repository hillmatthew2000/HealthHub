<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { api } from '@/api'
import type { UserInfo } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { takeAccountChange } from '@/lib/accountChange'
import { initials, userName } from '@/lib/format'
import { ROLE_DESCRIPTIONS, ROLE_LABELS, ROLE_TONES } from '@/lib/permissions'
import AppIcon from '@/components/AppIcon.vue'
import CopyButton from '@/components/CopyButton.vue'
import PageHeader from '@/components/PageHeader.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import RelativeTime from '@/components/RelativeTime.vue'
import StatusBadge from '@/components/StatusBadge.vue'

const auth = useAuthStore()
const profile = ref<UserInfo | null>(auth.user)
const error = ref<unknown>(null)
/** The sign-in detail changed just before arriving here, marked on its row. */
const changed = takeAccountChange()

const sessionEnds = computed(() => (auth.expiresAt ? new Date(auth.expiresAt).toISOString() : undefined))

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
    <PageHeader title="Profile" description="Your account and how you sign in. An administrator manages your roles." />

    <ProblemAlert v-if="error" :error="error" :retry="load" class="mb-4" />

    <div v-if="profile" class="space-y-6">
      <section class="card overflow-hidden" aria-labelledby="profile-account">
        <div class="flex flex-wrap items-center gap-4 border-b border-slate-200 p-5 dark:border-slate-800">
          <span
            class="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-100 text-lg font-semibold text-brand-800 dark:bg-brand-900 dark:text-brand-200"
            aria-hidden="true"
          >
            {{ initials(userName(profile)) }}
          </span>
          <div class="min-w-0 flex-1">
            <h2 id="profile-account" class="text-lg font-semibold break-words text-slate-900 dark:text-white">{{ userName(profile) }}</h2>
            <p class="text-muted text-sm break-all">{{ profile.email }}</p>
          </div>
          <StatusBadge :tone="profile.active ? 'success' : 'neutral'" dot>{{ profile.active ? 'Active' : 'Deactivated' }}</StatusBadge>
        </div>
        <dl class="grid grid-cols-1 gap-5 p-5 sm:grid-cols-2">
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
              <RelativeTime v-if="profile.lastLoginAt" :value="profile.lastLoginAt" show-absolute />
              <span v-else class="text-muted">Never</span>
            </dd>
          </div>
          <div>
            <dt class="term">Account created</dt>
            <dd class="mt-1 text-sm"><RelativeTime :value="profile.createdAt" show-absolute /></dd>
          </div>
          <div class="sm:col-span-2">
            <dt class="term">User ID</dt>
            <dd class="mt-1 flex items-center gap-1">
              <span class="min-w-0 font-mono text-xs break-words select-all">{{ profile.id }}</span>
              <CopyButton :value="profile.id" label="Copy user ID" />
            </dd>
          </div>
        </dl>
      </section>

      <section class="card" aria-labelledby="profile-security">
        <div class="card-header">
          <div>
            <h2 id="profile-security" class="card-title">Sign-in and security</h2>
            <p class="text-muted mt-0.5 text-sm">Changing your email or password signs out your other sessions. This one stays signed in.</p>
          </div>
        </div>
        <ul class="divide-y divide-slate-100 dark:divide-slate-800">
          <li class="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:gap-4">
            <div class="flex min-w-0 flex-1 items-start gap-3">
              <span class="icon-tile" aria-hidden="true"><AppIcon name="mail" class="size-5" /></span>
              <div class="min-w-0">
                <p class="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                  Email address
                  <StatusBadge v-if="changed === 'email'" tone="success">Changed just now</StatusBadge>
                </p>
                <p class="text-muted text-sm break-all">{{ profile.email }}</p>
              </div>
            </div>
            <RouterLink to="/profile/email" class="btn btn-secondary btn-sm self-start sm:self-center">Change email</RouterLink>
          </li>
          <li class="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:gap-4">
            <div class="flex min-w-0 flex-1 items-start gap-3">
              <span class="icon-tile" aria-hidden="true"><AppIcon name="key" class="size-5" /></span>
              <div class="min-w-0">
                <p class="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                  Password
                  <StatusBadge v-if="changed === 'password'" tone="success">Changed just now</StatusBadge>
                </p>
                <p class="text-muted text-sm">A long passphrase you use nowhere else works best.</p>
              </div>
            </div>
            <RouterLink to="/profile/password" class="btn btn-secondary btn-sm self-start sm:self-center">Change password</RouterLink>
          </li>
          <li class="flex items-start gap-3 px-5 py-4">
            <span class="icon-tile" aria-hidden="true"><AppIcon name="clock" class="size-5" /></span>
            <div class="min-w-0 text-sm">
              <p class="font-medium text-slate-900 dark:text-white">This session</p>
              <p class="text-muted">
                <template v-if="sessionEnds">Ends <RelativeTime :value="sessionEnds" />. </template>Renewed automatically while you are active.
              </p>
            </div>
          </li>
        </ul>
      </section>
    </div>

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
