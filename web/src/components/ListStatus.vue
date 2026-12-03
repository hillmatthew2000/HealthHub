<script setup lang="ts">
import { ref, watch } from 'vue'
import { describeResults, type ResultsPage } from '@/lib/format'

// Tells screen reader users what a list now shows after they filter it or
// change page, through a polite live region, since focus stays on the
// control they used. The first load is not announced: the page heading
// already is. Each result is cleared while the next loads, so the same
// message twice (no matches, then still no matches) is still spoken.
const props = defineProps<{
  page: ResultsPage | null
  loading: boolean
  /** The thing listed, as [one, many]: ['patient', 'patients']. */
  noun: readonly [string, string]
  /** Whether filters narrow the list, so the message says "matching". */
  filtered?: boolean
}>()

const message = ref('')
let settled = false

watch(
  () => props.loading,
  (loading) => {
    if (loading) {
      message.value = ''
      return
    }
    if (!props.page) return
    if (settled) message.value = describeResults(props.page, props.noun, props.filtered)
    settled = true
  },
  { immediate: true },
)
</script>

<template>
  <p class="sr-only" role="status" data-list-status>{{ message }}</p>
</template>
