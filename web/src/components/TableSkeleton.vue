<script setup lang="ts">
import { computed } from 'vue'

// Placeholder rows shaped like the table they stand in for. cols is a
// column count, or one class per column so responsive columns hide in step.
const props = withDefaults(defineProps<{ cols: number | string[]; rows?: number }>(), { rows: 5 })
const cells = computed(() => (typeof props.cols === 'number' ? Array.from({ length: props.cols }, () => '') : props.cols))
const widths = ['w-3/4', 'w-1/2', 'w-2/3', 'w-2/5', 'w-1/3']
</script>

<template>
  <tr v-for="r in rows" :key="r" role="row" aria-hidden="true" data-skeleton>
    <td v-for="(cls, c) in cells" :key="c" role="cell" :class="['cell-skeleton', cls]">
      <div :class="['skeleton h-4', widths[(r + c) % widths.length]]" />
    </td>
  </tr>
</template>
