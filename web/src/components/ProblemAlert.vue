<script setup lang="ts">
import { computed } from 'vue'
import { ApiError } from '@/api'
import AppIcon from './AppIcon.vue'

// Renders an API problem (RFC 9457): its detail, any field errors and the
// request ID to quote when reporting it. Pass retry to offer "Try again".
// Pass labels, by API field name, to list field errors by the names the
// form shows ("Current password is incorrect") rather than the API's.
const props = defineProps<{ error: unknown; title?: string; retry?: () => void; labels?: Record<string, string> }>()

const problem = computed(() => (props.error instanceof ApiError ? props.error.problem : null))
const fieldErrors = computed(() =>
  (problem.value?.errors ?? []).map((e) => ({ key: e.field + e.message, label: props.labels?.[e.field], field: e.field, message: e.message })),
)
const heading = computed(() => props.title ?? problem.value?.title ?? 'Something went wrong')
const detail = computed(() => {
  if (problem.value) return problem.value.detail
  if (props.error instanceof Error) return props.error.message
  return typeof props.error === 'string' ? props.error : undefined
})
</script>

<template>
  <div
    v-if="error"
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
      <div v-if="retry" class="pt-2">
        <button
          type="button"
          class="btn btn-sm border border-red-300 bg-white text-red-800 hover:bg-red-100 focus-visible:outline-red-600 dark:border-red-800 dark:bg-transparent dark:text-red-200 dark:hover:bg-red-900/40"
          @click="retry"
        >
          <AppIcon name="refresh" class="size-4" /> Try again
        </button>
      </div>
    </div>
  </div>
</template>
