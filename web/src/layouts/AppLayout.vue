<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import type { Permission } from '@/lib/permissions'
import { ROLE_LABELS } from '@/lib/permissions'
import { initials, userName } from '@/lib/format'
import AppIcon, { type IconName } from '@/components/AppIcon.vue'
import HealthBadge from '@/components/HealthBadge.vue'
import SessionExpiryDialog from '@/components/SessionExpiryDialog.vue'
import ThemeToggle from '@/components/ThemeToggle.vue'
import UnsavedChangesDialog from '@/components/UnsavedChangesDialog.vue'
import { isQuietNavigation } from '@/lib/query'
import { confirmDiscard } from '@/lib/unsavedChanges'

const auth = useAuthStore()
const route = useRoute()
const mobileOpen = ref(false)

interface NavItem {
  to: string
  label: string
  icon: IconName
  perm?: Permission
  exact?: boolean
}

const sections: { title?: string; items: NavItem[] }[] = [
  {
    items: [
      { to: '/', label: 'Dashboard', icon: 'home', exact: true },
      { to: '/patients', label: 'Patients', icon: 'patients', perm: ['patients', 'read'] },
      { to: '/observations', label: 'Observations', icon: 'beaker', perm: ['observations', 'read'] },
    ],
  },
  {
    title: 'Administration',
    items: [
      { to: '/users', label: 'Users', icon: 'users', perm: ['users', 'read'] },
      { to: '/audit', label: 'Audit events', icon: 'shield', perm: ['audit-log', 'read'] },
    ],
  },
]

const visible = computed(() =>
  sections
    .map((s) => ({ ...s, items: s.items.filter((i) => !i.perm || auth.can(...i.perm)) }))
    .filter((s) => s.items.length > 0),
)

function isActive(item: NavItem): boolean {
  return item.exact ? route.path === item.to : route.path === item.to || route.path.startsWith(`${item.to}/`)
}

const displayName = computed(() => userName(auth.user ?? undefined))
const roleText = computed(() => auth.roles.map((r) => ROLE_LABELS[r] ?? r).join(', ') || 'No roles assigned')

// Move focus to the page heading after navigation so screen readers announce
// the new page, and close the mobile menu. Record pages draw their heading
// only once the record loads, so keep looking for a while, but only while
// focus stays where the navigation left it: never take it back from
// somewhere the user has since moved it. Applying filters or changing page
// on a list is not a new page: focus stays on the control the user pressed,
// and the list announces its results itself.
const TITLE_WAIT_MS = 10_000
const TITLE_POLL_MS = 100

function focusTitle(path: string, left: Element | null, waited: number): void {
  if (route.fullPath !== path) return
  const active = document.activeElement
  if (waited > 0 && active !== left && active !== document.body) return
  const title = document.getElementById('page-title')
  if (title) {
    title.focus({ preventScroll: true })
    return
  }
  if (waited < TITLE_WAIT_MS) setTimeout(() => focusTitle(path, left, waited + TITLE_POLL_MS), TITLE_POLL_MS)
}

watch(
  () => route.fullPath,
  async (path) => {
    mobileOpen.value = false
    if (isQuietNavigation(path)) return
    await nextTick()
    setTimeout(() => focusTitle(path, document.activeElement, 0), 50)
  },
)

// The mobile menu behaves like a modal drawer: focus moves into it, Escape
// closes it, the page behind does not scroll, and focus returns to the menu
// button when it closes.
const menuButton = ref<HTMLButtonElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && mobileOpen.value) {
    e.preventDefault()
    closeMenu()
  }
}

function closeMenu(): void {
  mobileOpen.value = false
  void nextTick(() => menuButton.value?.focus())
}

watch(mobileOpen, async (open) => {
  document.documentElement.classList.toggle('overflow-hidden', open)
  if (open) {
    document.addEventListener('keydown', onKeydown)
    await nextTick()
    closeButton.value?.focus()
  } else {
    document.removeEventListener('keydown', onKeydown)
  }
})

// Signing out drops any unsaved form, so ask first.
async function signOut(): Promise<void> {
  if (await confirmDiscard()) auth.logout('manual')
}

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  document.documentElement.classList.remove('overflow-hidden')
})
</script>

<template>
  <div class="min-h-screen">
    <a
      href="#main"
      class="sr-only z-50 rounded-md bg-brand-600 print:hidden px-3 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
    >
      Skip to content
    </a>

    <!-- Mobile backdrop -->
    <Transition enter-from-class="opacity-0" enter-active-class="transition-opacity duration-200" leave-to-class="opacity-0" leave-active-class="transition-opacity duration-150">
      <div v-if="mobileOpen" class="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-[2px] lg:hidden" aria-hidden="true" @click="closeMenu" />
    </Transition>

    <aside
      id="sidebar"
      :class="[
        'fixed inset-y-0 left-0 z-40 flex w-72 max-w-[85vw] flex-col print:hidden border-r border-slate-200 bg-white transition-[translate,visibility] duration-200 lg:visible lg:w-64 lg:translate-x-0 dark:border-slate-800 dark:bg-slate-900',
        mobileOpen ? 'visible translate-x-0 shadow-xl' : 'invisible -translate-x-full',
      ]"
      :aria-label="mobileOpen ? 'Menu' : undefined"
    >
      <div class="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5 dark:border-slate-800">
        <div class="flex size-8 items-center justify-center rounded-lg bg-brand-600 text-white shadow-sm">
          <AppIcon name="heart" class="size-5" />
        </div>
        <div>
          <p class="text-sm leading-tight font-semibold text-slate-900 dark:text-white">HealthHub</p>
          <p class="text-xs leading-tight text-slate-500 dark:text-slate-400">Clinical records</p>
        </div>
        <button ref="closeButton" type="button" class="btn btn-ghost btn-icon ml-auto lg:hidden" aria-label="Close menu" @click="closeMenu">
          <AppIcon name="x" />
        </button>
      </div>

      <nav aria-label="Main" class="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        <div v-for="(s, i) in visible" :key="i">
          <p v-if="s.title" class="mb-1 px-3 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
            {{ s.title }}
          </p>
          <ul class="space-y-0.5">
            <li v-for="item in s.items" :key="item.to">
              <RouterLink
                :to="item.to"
                :aria-current="isActive(item) ? 'page' : undefined"
                :class="[
                  'relative flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors lg:min-h-10',
                  isActive(item)
                    ? 'bg-brand-50 text-brand-800 before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-brand-600 forced-colors:before:w-1 forced-colors:before:bg-[color:Highlight] dark:bg-brand-950/60 dark:text-brand-200 dark:before:bg-brand-400'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white',
                ]"
              >
                <AppIcon :name="item.icon" />
                {{ item.label }}
              </RouterLink>
            </li>
          </ul>
        </div>
      </nav>

      <div class="border-t border-slate-200 p-3 dark:border-slate-800">
        <RouterLink
          to="/profile"
          class="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-100 dark:hover:bg-slate-800"
          :aria-current="route.path.startsWith('/profile') ? 'page' : undefined"
        >
          <span
            class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800 dark:bg-brand-900 dark:text-brand-200"
            aria-hidden="true"
          >
            {{ initials(displayName) }}
          </span>
          <span class="min-w-0">
            <span class="block truncate text-sm font-medium text-slate-900 dark:text-white">{{ displayName }}</span>
            <span class="block truncate text-xs text-slate-500 dark:text-slate-400">{{ roleText }}</span>
          </span>
        </RouterLink>
      </div>
    </aside>

    <div class="lg:pl-64 print:pl-0">
      <header
        class="sticky top-0 z-20 flex h-16 print:hidden items-center gap-3 border-b border-slate-200 bg-white/80 px-4 backdrop-blur sm:px-6 dark:border-slate-800 dark:bg-slate-950/80"
      >
        <button
          ref="menuButton"
          type="button"
          class="btn btn-ghost btn-icon -ml-2 lg:hidden"
          aria-label="Open menu"
          aria-controls="sidebar"
          :aria-expanded="mobileOpen"
          @click="mobileOpen = true"
        >
          <AppIcon name="menu" />
        </button>
        <RouterLink to="/" class="flex items-center gap-2 rounded-md lg:hidden">
          <span class="flex size-7 items-center justify-center rounded-md bg-brand-600 text-white" aria-hidden="true">
            <AppIcon name="heart" class="size-4" />
          </span>
          <span class="text-sm font-semibold text-slate-900 dark:text-white">HealthHub</span>
        </RouterLink>
        <div class="ml-auto flex items-center gap-1 sm:gap-2">
          <HealthBadge compact />
          <ThemeToggle />
          <button type="button" class="btn btn-ghost max-sm:min-w-10 max-sm:px-0" @click="signOut">
            <AppIcon name="logout" />
            <span class="sr-only sm:not-sr-only">Sign out</span>
          </button>
        </div>
      </header>

      <main id="main" tabindex="-1" class="mx-auto max-w-7xl px-4 py-6 focus:outline-none sm:px-6 sm:py-8 lg:px-8 print:max-w-none print:p-0">
        <RouterView />
      </main>
    </div>

    <UnsavedChangesDialog />
    <SessionExpiryDialog />
  </div>
</template>
