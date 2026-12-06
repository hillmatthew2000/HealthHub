<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import ProblemAlert from './ProblemAlert.vue'
import Spinner from './Spinner.vue'

// A modal confirmation built on <dialog>, which traps focus, closes on Escape
// and returns focus to the opener.
const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    confirmLabel?: string
    /** The confirm button's text while busy, such as "Deleting...". */
    busyLabel?: string
    cancelLabel?: string
    danger?: boolean
    busy?: boolean
    error?: unknown
  }>(),
  { confirmLabel: 'Confirm', busyLabel: 'Working...', cancelLabel: 'Cancel', danger: false, busy: false, error: undefined },
)
const emit = defineEmits<{ confirm: []; cancel: [] }>()

const dialog = ref<HTMLDialogElement | null>(null)
// Unique per dialog, so a page can hold more than one.
const titleId = `confirm-title-${useId()}`

watch(
  () => props.open,
  (open) => {
    const d = dialog.value
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  },
  { flush: 'post' },
)

function onCancel(e: Event): void {
  e.preventDefault()
  if (!props.busy) emit('cancel')
}
</script>

<template>
  <dialog
    ref="dialog"
    :aria-labelledby="titleId"
    class="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/50 backdrop:backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
    @cancel="onCancel"
  >
    <!-- On phones the icon sits above the title, so the title and message
         use the dialog's full width rather than wrapping beside it. -->
    <div class="flex flex-col gap-3 p-6 sm:flex-row sm:gap-4" data-dialog-body>
      <span
        v-if="danger"
        class="flex size-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400"
        aria-hidden="true"
      >
        <AppIcon name="alert" class="size-5" />
      </span>
      <div class="min-w-0 flex-1 space-y-3">
        <h2 :id="titleId" class="text-lg font-semibold">{{ title }}</h2>
        <div class="text-sm text-slate-600 dark:text-slate-300"><slot /></div>
        <ProblemAlert :error="error" />
      </div>
    </div>
    <div class="form-actions border-t border-slate-200 bg-slate-50 px-6 py-3 dark:border-slate-800 dark:bg-slate-900/60">
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('cancel')">{{ cancelLabel }}</button>
      <button type="button" :class="['btn', danger ? 'btn-danger' : 'btn-primary']" :disabled="busy" @click="emit('confirm')">
        <Spinner v-if="busy" />
        {{ busy ? busyLabel : confirmLabel }}
      </button>
    </div>
  </dialog>
</template>
