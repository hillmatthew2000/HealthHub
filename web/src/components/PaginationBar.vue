<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import AppIcon from './AppIcon.vue'

const props = defineProps<{ page: number; limit: number; total: number; totalPages: number; limits?: number[] }>()
const emit = defineEmits<{ 'update:page': [number]; 'update:limit': [number] }>()

const first = computed(() => (props.total === 0 ? 0 : (props.page - 1) * props.limit + 1))
const last = computed(() => Math.min(props.page * props.limit, props.total))
const sizes = computed(() => props.limits ?? [10, 20, 50, 100])
const pages = computed(() => Math.max(props.totalPages, 1))
const sizeId = `rows-${useId()}`

// Reaching the first or last page disables the button just pressed, which
// would drop keyboard focus to the page body. Hand it to the other button.
// What the list now shows is announced by the page's own status message.
const prevButton = ref<HTMLButtonElement | null>(null)
const nextButton = ref<HTMLButtonElement | null>(null)
let pressed: 'prev' | 'next' | null = null

function go(to: 'prev' | 'next'): void {
  pressed = to
  emit('update:page', to === 'prev' ? props.page - 1 : props.page + 1)
}

watch(
  () => props.page,
  async () => {
    const used = pressed === 'prev' ? prevButton.value : pressed === 'next' ? nextButton.value : null
    pressed = null
    await nextTick()
    if (!used?.disabled) return
    const active = document.activeElement
    if (active !== used && active !== document.body && active !== null) return
    ;(used === prevButton.value ? nextButton.value : prevButton.value)?.focus()
  },
)

function onLimit(e: Event): void {
  emit('update:limit', Number((e.target as HTMLSelectElement).value))
}
</script>

<template>
  <nav
    aria-label="Pagination"
    class="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:text-slate-400 print:hidden"
  >
    <p class="tabular-nums">
      <template v-if="total > 0">
        Showing <span class="font-medium text-slate-900 dark:text-white">{{ first.toLocaleString() }}</span> to
        <span class="font-medium text-slate-900 dark:text-white">{{ last.toLocaleString() }}</span> of
        <span class="font-medium text-slate-900 dark:text-white">{{ total.toLocaleString() }}</span>
      </template>
      <template v-else>No results</template>
    </p>
    <!-- Wraps on phones, where rows per page and the page buttons together
         are wider than the card and the Next button was cut off. -->
    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:justify-end">
      <div class="flex items-center gap-2">
        <label :for="sizeId" class="whitespace-nowrap">Rows per page</label>
        <select :id="sizeId" class="input w-auto py-1.5 pr-8" :value="limit" @change="onLimit">
          <option v-for="s in sizes" :key="s" :value="s">{{ s }}</option>
        </select>
      </div>
      <div class="flex items-center gap-1">
        <button ref="prevButton" type="button" class="btn btn-secondary btn-icon" :disabled="page <= 1" aria-label="Previous page" @click="go('prev')">
          <AppIcon name="chevron-left" class="size-4" />
        </button>
        <span class="px-2 whitespace-nowrap tabular-nums">Page {{ page }} of {{ pages }}</span>
        <button
          ref="nextButton"
          type="button"
          class="btn btn-secondary btn-icon"
          :disabled="page >= totalPages"
          aria-label="Next page"
          @click="go('next')"
        >
          <AppIcon name="chevron-right" class="size-4" />
        </button>
      </div>
    </div>
  </nav>
</template>
