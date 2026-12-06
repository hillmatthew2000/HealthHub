<script setup lang="ts">
import { computed } from 'vue'
import { dateTimeParts, formatDateTime } from '@/lib/format'

// A date with its time as a smaller, muted line under it, for table cells,
// the way the audit log shows when an event happened. In the phone card
// layout, where the cell has the width, the two read as one line. Screen
// readers hear "Dec 5, 2026, 9:44 PM" either way.
const props = defineProps<{ value: string | undefined }>()
const parts = computed(() => dateTimeParts(props.value))
</script>

<template>
  <time v-if="parts" :datetime="value" class="tabular-nums" data-date-time
    ><span class="whitespace-nowrap md:block" data-date>{{ parts.date }}</span
    ><span class="md:sr-only">, </span
    ><span class="whitespace-nowrap md:block md:text-xs md:text-slate-500 md:dark:text-slate-400" data-time>{{ parts.time }}</span></time
  >
  <span v-else-if="value" class="tabular-nums">{{ formatDateTime(value) }}</span>
</template>
