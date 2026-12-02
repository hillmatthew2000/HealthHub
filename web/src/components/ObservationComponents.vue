<script setup lang="ts">
import { computed } from 'vue'
import type { ObservationComponent } from '@/api/types'
import { conceptText, formatValue, isAbnormal } from '@/lib/format'
import ReferenceRanges from './ReferenceRanges.vue'
import StatusBadge from './StatusBadge.vue'

// The parts of a multi-part observation, such as the systolic and diastolic
// readings of a blood pressure. Read only. Rows stack as labelled cards on
// phones, so the table keeps explicit roles.

const props = defineProps<{ components: ObservationComponent[] }>()

const rows = computed(() =>
  props.components.map((c) => ({
    name: conceptText(c.code) || 'Unnamed component',
    code: c.code.coding?.find((x) => x.code)?.code,
    value: formatValue(c),
    absent: conceptText(c.dataAbsentReason),
    abnormal: isAbnormal(c),
    interpretation: (c.interpretation ?? []).map(conceptText).filter(Boolean).join(', '),
    ranges: c.referenceRange,
  })),
)
const hasRanges = computed(() => rows.value.some((r) => r.ranges?.length))
const hasInterpretation = computed(() => rows.value.some((r) => r.interpretation))
</script>

<template>
  <div class="table-scroll">
    <table role="table" class="table-base table-stack">
      <caption class="sr-only">Components</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader" scope="col">Component</th>
          <th role="columnheader" scope="col">Value</th>
          <th v-if="hasRanges" role="columnheader" scope="col">Reference range</th>
          <th v-if="hasInterpretation" role="columnheader" scope="col">Interpretation</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        <tr v-for="(r, i) in rows" :key="i" role="row">
          <td role="cell" class="cell-primary">
            <span class="font-medium text-slate-900 dark:text-white">{{ r.name }}</span>
            <span v-if="r.code" class="text-muted block font-mono text-xs">{{ r.code }}</span>
          </td>
          <td role="cell" data-label="Value">
            <span>
              <span v-if="r.value" class="font-mono break-all tabular-nums">{{ r.value }}</span>
              <span v-else class="text-muted">{{ r.absent ? `No value: ${r.absent}` : 'No value' }}</span>
              <StatusBadge v-if="r.abnormal" tone="danger" class="ml-2">Abnormal</StatusBadge>
            </span>
          </td>
          <td v-if="hasRanges" role="cell" data-label="Reference range">
            <ReferenceRanges v-if="r.ranges?.length" :ranges="r.ranges" />
            <span v-else class="text-muted">None</span>
          </td>
          <td v-if="hasInterpretation" role="cell" data-label="Interpretation">
            <template v-if="r.interpretation">{{ r.interpretation }}</template>
            <span v-else class="text-muted">None</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
