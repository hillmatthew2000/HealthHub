<script setup lang="ts">
import { computed } from 'vue'
import type { Observation } from '@/api/types'
import {
  categoryCodes,
  dateTimeParts,
  formatDateTime,
  isAbnormal,
  observationPatientId,
  observationListValue,
  observationTitle,
  shortId,
} from '@/lib/format'
import ObservationStatus from './ObservationStatus.vue'
import StatusBadge from './StatusBadge.vue'
import TableSkeleton from './TableSkeleton.vue'

const props = defineProps<{
  observations: Observation[]
  loading?: boolean
  showPatient?: boolean
  patientName?: (id: string | undefined) => string | undefined
}>()

const skeletonCols = computed(() => ['', ...(props.showPatient ? [''] : []), '', 'hidden xl:table-cell', '', ''])
</script>

<template>
  <!-- Fits laptop widths without scrolling sideways: below xl the Category
       column folds under the observation name, and the Abnormal badge and
       the time may wrap onto a second line. Six full columns pushed Status
       past the right edge at 1024 pixels. -->
  <div class="table-scroll">
    <table role="table" :class="['table-base table-stack', { 'table-loading': loading && observations.length > 0 }]" :aria-busy="loading">
      <caption class="sr-only">Observations</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader" scope="col" class="w-[28%]">Observation</th>
          <th v-if="showPatient" role="columnheader" scope="col">Patient</th>
          <th role="columnheader" scope="col">Value</th>
          <th role="columnheader" scope="col" class="hidden xl:table-cell">Category</th>
          <th role="columnheader" scope="col">Effective</th>
          <th role="columnheader" scope="col">Status</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        <TableSkeleton v-if="loading && observations.length === 0" :cols="skeletonCols" />
        <tr v-for="o in observations" :key="o.id" role="row" class="row-hover">
          <td role="cell" class="cell-primary">
            <RouterLink :to="`/observations/${o.id}`" class="link">{{ observationTitle(o) }}</RouterLink>
            <p v-if="o.code.coding?.[0]?.code || categoryCodes(o).length" class="text-muted text-xs" data-subline>
              <span v-if="o.code.coding?.[0]?.code" class="font-mono">{{ o.code.coding[0].code }}</span>
              <span v-if="categoryCodes(o).length" class="xl:hidden" data-category>
                <template v-if="o.code.coding?.[0]?.code"> · </template>{{ categoryCodes(o).join(', ') }}
              </span>
            </p>
          </td>
          <td v-if="showPatient" role="cell" data-label="Patient">
            <RouterLink v-if="observationPatientId(o)" :to="`/patients/${observationPatientId(o)}`" class="link">
              {{ patientName?.(observationPatientId(o)) ?? `Patient ${shortId(observationPatientId(o))}` }}
            </RouterLink>
            <span v-else class="text-muted">Unknown</span>
          </td>
          <td role="cell" data-label="Value">
            <span class="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-1 md:justify-start">
              <span v-if="observationListValue(o)" class="font-mono whitespace-nowrap tabular-nums">{{ observationListValue(o) }}</span>
              <span v-else class="text-muted whitespace-nowrap">No value</span>
              <StatusBadge v-if="isAbnormal(o)" tone="danger">Abnormal</StatusBadge>
            </span>
          </td>
          <td role="cell" class="hidden xl:table-cell" data-label="Category">{{ categoryCodes(o).join(', ') }}</td>
          <td role="cell" class="tabular-nums" data-label="Effective">
            <time v-if="dateTimeParts(o.effectiveDateTime)" :datetime="o.effectiveDateTime">
              <span class="whitespace-nowrap">{{ dateTimeParts(o.effectiveDateTime)!.date }}</span>
              {{ ' ' }}
              <span class="whitespace-nowrap">{{ dateTimeParts(o.effectiveDateTime)!.time }}</span>
            </time>
            <template v-else>{{ formatDateTime(o.effectiveDateTime) }}</template>
          </td>
          <td role="cell" data-label="Status"><ObservationStatus :status="o.status" /></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
