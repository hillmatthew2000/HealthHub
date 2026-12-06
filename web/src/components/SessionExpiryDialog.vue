<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { formatTime } from '@/lib/format'
import { formatCountdown, useSessionExpiry } from '@/lib/sessionExpiry'
import { confirmDiscard, hasUnsavedChanges } from '@/lib/unsavedChanges'
import AppIcon from './AppIcon.vue'
import ProblemAlert from './ProblemAlert.vue'
import Spinner from './Spinner.vue'

// Warns shortly before the session ends, so nobody loses what they are
// typing to a sign out they did not see coming. Staying signed in refreshes
// the token. Escape counts as staying: whoever pressed it is here. A short
// notice then confirms it worked, since the dialog simply closes.

const auth = useAuthStore()
const toast = useToastStore()
const { warning, secondsLeft } = useSessionExpiry()

const dialog = ref<HTMLDialogElement | null>(null)
const uid = useId()
const titleId = `session-title-${uid}`
const bodyId = `session-body-${uid}`

const busy = ref(false)
const error = ref<unknown>(null)
/** True while the sign out is waiting on the unsaved changes prompt. */
const leaving = ref(false)
const open = computed(() => warning.value && !leaving.value)

const countdown = computed(() => formatCountdown(secondsLeft.value))
/** Read once when the dialog opens; the ticking clock beside it is hidden from screen readers. */
const spokenAtOpen = ref('')
/** Announced only as the last minute and last 30 seconds begin. */
const milestone = computed(() => {
  if (secondsLeft.value <= 30) return 'Less than 30 seconds left.'
  if (secondsLeft.value <= 60) return 'Less than a minute left.'
  return ''
})

// Shown in the tab title too, for someone working in another tab.
const TITLE_PREFIX = 'Signing out soon · '
function markTitle(on: boolean): void {
  const base = document.title.startsWith(TITLE_PREFIX) ? document.title.slice(TITLE_PREFIX.length) : document.title
  document.title = on ? TITLE_PREFIX + base : base
}

function sync(isOpen: boolean): void {
  const d = dialog.value
  if (!d) return
  markTitle(isOpen)
  if (isOpen && !d.open) {
    error.value = null
    const minutes = Math.ceil(secondsLeft.value / 60)
    spokenAtOpen.value = secondsLeft.value > 60 ? `about ${minutes} minutes` : `${secondsLeft.value} seconds`
    d.showModal()
  }
  if (!isOpen && d.open) d.close()
}

watch(open, sync, { flush: 'post' })
// The page may load with the session already in its last two minutes.
onMounted(() => sync(open.value))
onBeforeUnmount(() => markTitle(false))

async function stay(): Promise<void> {
  if (busy.value) return
  busy.value = true
  error.value = null
  auth.markActivity()
  try {
    // On success the new expiry time closes the dialog. A 401 signs out.
    await auth.refresh()
    const until = formatTime(auth.expiresAt ?? undefined)
    toast.success(
      `You are still signed in.${until ? ` Your session now runs until ${until} and renews while you are active.` : ''}`,
    )
  } catch (e) {
    error.value = e
  } finally {
    busy.value = false
  }
}

async function signOut(): Promise<void> {
  leaving.value = true
  try {
    if (await confirmDiscard()) auth.logout('manual')
  } finally {
    leaving.value = false
  }
}

function onCancel(e: Event): void {
  e.preventDefault()
  void stay()
}
</script>

<template>
  <dialog
    ref="dialog"
    role="alertdialog"
    :aria-labelledby="titleId"
    :aria-describedby="bodyId"
    class="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/50 backdrop:backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
    @cancel="onCancel"
  >
    <!-- On phones the icon sits above the title, so the title and message
         use the dialog's full width rather than wrapping beside it. -->
    <div class="flex flex-col gap-3 p-6 sm:flex-row sm:gap-4" data-dialog-body>
      <span
        class="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
        aria-hidden="true"
      >
        <AppIcon name="clock" class="size-5" />
      </span>
      <div class="min-w-0 flex-1 space-y-3">
        <h2 :id="titleId" class="text-lg font-semibold">Your session is about to end</h2>
        <div :id="bodyId" class="space-y-2 text-sm text-slate-600 dark:text-slate-300">
          <p>
            For security, you will be signed out in
            <strong class="font-semibold text-slate-900 tabular-nums dark:text-white" aria-hidden="true">{{ countdown }}</strong
            ><span class="sr-only">{{ spokenAtOpen }}</span> unless you stay signed in.
          </p>
          <p v-if="hasUnsavedChanges()" class="font-medium text-slate-900 dark:text-white">
            Changes on this page have not been saved yet. Stay signed in to keep working on them.
          </p>
        </div>
        <p class="sr-only" role="status" aria-live="polite">{{ milestone }}</p>
        <ProblemAlert :error="error" title="Could not keep you signed in" />
      </div>
    </div>
    <div class="form-actions border-t border-slate-200 bg-slate-50 px-6 py-3 dark:border-slate-800 dark:bg-slate-900/60">
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="signOut">Sign out</button>
      <button type="button" class="btn btn-primary" :disabled="busy" autofocus @click="stay">
        <Spinner v-if="busy" />
        {{ busy ? 'Renewing session...' : 'Stay signed in' }}
      </button>
    </div>
  </dialog>
</template>
