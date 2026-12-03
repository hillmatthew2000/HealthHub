<script setup lang="ts">
import { computed } from 'vue'
import { ApiError } from '@/api'
import { isRetryable } from '@/lib/formErrors'
import AppIcon from './AppIcon.vue'

// Renders an API problem (RFC 9457): its detail, any field errors and the
// request ID to quote when reporting it. Pass retry to offer "Try again";
// it shows only for errors that trying again could fix, not for a record
// that does not exist. Pass labels, by API field name, to list field errors
// by the names the form shows ("Current password is incorrect") rather than
// the API's. Pass notFound to name a missing record ("Patient not found").
//
// Inside a card, such as a table or list that failed to load, pass panel:
// the problem then fills the card like an empty state, instead of a boxed
// alert inside the card's own padding.
const props = defineProps<{
  error: unknown
  title?: string
  retry?: () => void
  labels?: Record<string, string>
  notFound?: string
  panel?: boolean
}>()

const problem = computed(() => (props.error instanceof ApiError ? props.error.problem : null))
const fieldErrors = computed(() =>
  (problem.value?.errors ?? []).map((e) => ({ key: e.field + e.message, label: props.labels?.[e.field], field: e.field, message: e.message })),
)
const heading = computed(() => {
  if (props.notFound && props.error instanceof ApiError && props.error.status === 404) return props.notFound
  return props.title ?? problem.value?.title ?? 'Something went wrong'
})
const detail = computed(() => {
  if (problem.value) return problem.value.detail
  if (props.error instanceof Error) return props.error.message
  return typeof props.error === 'string' ? props.error : undefined
})
const canRetry = computed(() => !!props.retry && isRetryable(props.error))

// Trying again removes this alert, and with it the focused button. Keep
// keyboard and screen reader users on the page by moving focus to its
// heading, without scrolling, while the content reloads.
function onRetry(e: MouseEvent): void {
  const hadFocus = document.activeElement === e.currentTarget
  props.retry?.()
  if (hadFocus) document.getElementById('page-title')?.focus({ preventScroll: true })
}
</script>

<template>
  <div v-if="error && panel" role="alert" class="flex flex-col items-center justify-center px-6 py-12 text-center text-sm">
    <div class="mb-3 rounded-full bg-red-50 p-3 text-red-700 ring-8 ring-red-50/50 dark:bg-red-950/60 dark:text-red-300 dark:ring-red-950/30">
      <AppIcon name="alert" class="size-6" />
    </div>
    <p class="font-semibold text-red-800 dark:text-red-200">{{ heading }}</p>
    <p v-if="detail" class="mt-1 max-w-md text-slate-600 dark:text-slate-300">{{ detail }}</p>
    <ul v-if="fieldErrors.length" class="mt-2 list-disc space-y-0.5 pl-5 text-left text-slate-600 dark:text-slate-300">
      <li v-for="e in fieldErrors" :key="e.key">
        <template v-if="e.label">{{ e.label }} {{ e.message }}</template>
        <template v-else><code class="font-mono text-xs">{{ e.field }}</code> {{ e.message }}</template>
      </li>
    </ul>
    <p v-if="problem?.requestId" class="text-muted mt-2 text-xs">
      Request ID <code class="font-mono select-all">{{ problem.requestId }}</code>
    </p>
    <div v-if="canRetry" class="mt-5">
      <button type="button" class="btn btn-secondary" @click="onRetry">
        <AppIcon name="refresh" class="size-4" /> Try again
      </button>
    </div>
  </div>
  <div
    v-else-if="error"
    role="alert"
    class="flex gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
  >
    <AppIcon name="alert" class="size-5 shrink-0 text-red-600 dark:text-red-400" />
    <div class="min-w-0 flex-1 space-y-1">
      <p class="font-semibold">{{ heading }}</p>
      <p v-if="detail">{{ detail }}</p>
      <ul v-if="fieldErrors.length" class="list-disc space-y-0.5 pl-5">
        <li v-for="e in fieldErrors" :key="e.key">
          <template v-if="e.label">{{ e.label }} {{ e.message }}</template>
          <template v-else><code class="font-mono text-xs">{{ e.field }}</code> {{ e.message }}</template>
        </li>
      </ul>
      <p v-if="problem?.requestId" class="text-xs text-red-700 dark:text-red-300/80">
        Request ID <code class="font-mono select-all">{{ problem.requestId }}</code>
      </p>
      <div v-if="canRetry" class="pt-2">
        <button
          type="button"
          class="btn btn-sm border border-red-300 bg-white text-red-800 hover:bg-red-100 focus-visible:outline-red-600 dark:border-red-800 dark:bg-transparent dark:text-red-200 dark:hover:bg-red-900/40"
          @click="onRetry"
        >
          <AppIcon name="refresh" class="size-4" /> Try again
        </button>
      </div>
    </div>
  </div>
</template>
