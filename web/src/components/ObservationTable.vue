<script setup lang="ts">
import { computed } from 'vue'
import type { Observation } from '@/api/types'
import { categoryCodes, formatDateTime, isAbnormal, observationPatientId, observationTitle, observationValue, shortId } from '@/lib/format'
import ObservationStatus from './ObservationStatus.vue'
import StatusBadge from './StatusBadge.vue'
import TableSkeleton from './TableSkeleton.vue'

const props = defineProps<{
  observations: Observation[]
  loading?: boolean
  showPatient?: boolean
  patientName?: (id: string | undefined) => string | undefined
}>()

const skeletonCols = computed(() => ['', ...(props.showPatient ? [''] : []), '', 'hidden lg:table-cell', '', ''])
</script>

<template>
  <div class="table-scroll">
    <table :class="['table-base table-stack', { 'table-loading': loading && observations.length > 0 }]" :aria-busy="loading">
      <caption class="sr-only">Observations</caption>
      <thead>
        <tr>
          <th scope="col" class="w-[28%]">Observation</th>
          <th v-if="showPatient" scope="col">Patient</th>
          <th scope="col">Value</th>
          <th scope="col" class="hidden lg:table-cell">Category</th>
          <th scope="col">Effective</th>
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>
        <TableSkeleton v-if="loading && observations.length === 0" :cols="skeletonCols" />
        <tr v-for="o in observations" :key="o.id" class="row-hover">
          <td class="cell-primary">
            <RouterLink :to="`/observations/${o.id}`" class="link">{{ observationTitle(o) }}</RouterLink>
            <p v-if="o.code.coding?.[0]?.code" class="text-muted font-mono text-xs">{{ o.code.coding[0].code }}</p>
          </td>
          <td v-if="showPatient" data-label="Patient">
            <RouterLink v-if="observationPatientId(o)" :to="`/patients/${observationPatientId(o)}`" class="link">
              {{ patientName?.(observationPatientId(o)) ?? `Patient ${shortId(observationPatientId(o))}` }}
            </RouterLink>
            <span v-else class="text-muted">Unknown</span>
          </td>
          <td class="whitespace-nowrap" data-label="Value">
            <span>
              <span class="font-mono tabular-nums">{{ observationValue(o) || 'No value' }}</span>
              <StatusBadge v-if="isAbnormal(o)" tone="danger" class="ml-2">Abnormal</StatusBadge>
            </span>
          </td>
          <td class="hidden lg:table-cell" data-label="Category">{{ categoryCodes(o).join(', ') }}</td>
          <td class="whitespace-nowrap tabular-nums" data-label="Effective">{{ formatDateTime(o.effectiveDateTime) }}</td>
          <td data-label="Status"><ObservationStatus :status="o.status" /></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
