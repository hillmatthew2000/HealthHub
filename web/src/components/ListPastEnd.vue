<script setup lang="ts">
import { computed } from 'vue'
import { lastPageOf, whereResultsAre, type ResultsPage } from '@/lib/format'
import EmptyState from './EmptyState.vue'

// Shown in place of a list's empty state when the page asked for is past the
// end: there are records, just none on this page. An old link or bookmark,
// or records removed since, lead here. It says where the records are and
// offers the way back, rather than "No patients yet".
const props = defineProps<{
  page: ResultsPage
  /** The thing listed, as [one, many]: ['patient', 'patients']. */
  noun: readonly [string, string]
  /** Whether filters narrow the list, so the text says "matching". */
  filtered?: boolean
}>()
const emit = defineEmits<{ go: [page: number] }>()

const last = computed(() => lastPageOf(props.page))
</script>

<template>
  <EmptyState :title="`There is no page ${page.page}`" icon="search" data-past-end>
    {{ whereResultsAre(page, noun, filtered) }} The address may be out of date, or records may have been removed.
    <template #actions>
      <button type="button" class="btn btn-primary" @click="emit('go', last)">Go to page {{ last }}</button>
      <button v-if="last > 1" type="button" class="btn btn-secondary" @click="emit('go', 1)">Go to page 1</button>
    </template>
  </EmptyState>
</template>
