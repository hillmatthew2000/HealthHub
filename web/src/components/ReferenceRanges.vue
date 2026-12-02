<script setup lang="ts">
import { computed } from 'vue'
import type { ReferenceRange } from '@/api/types'
import { referenceRangeQualifiers, referenceRangeText } from '@/lib/format'

// The reference ranges of an observation or component: each range's limits
// (or its text), with who it applies to underneath.

const props = defineProps<{ ranges: ReferenceRange[] | undefined }>()

const rows = computed(() =>
  (props.ranges ?? [])
    .map((r) => ({ text: referenceRangeText(r), qualifiers: referenceRangeQualifiers(r).join(', ') }))
    .filter((r) => r.text || r.qualifiers),
)
</script>

<template>
  <ul v-if="rows.length > 1" class="space-y-1.5">
    <li v-for="(r, i) in rows" :key="i">
      <span class="tabular-nums">{{ r.text || 'No limits recorded' }}</span>
      <span v-if="r.qualifiers" class="text-muted block text-xs">{{ r.qualifiers }}</span>
    </li>
  </ul>
  <span v-else-if="rows.length === 1">
    <span class="tabular-nums">{{ rows[0]!.text || 'No limits recorded' }}</span>
    <span v-if="rows[0]!.qualifiers" class="text-muted block text-xs">{{ rows[0]!.qualifiers }}</span>
  </span>
  <span v-else class="text-muted">None recorded</span>
</template>
