<script setup lang="ts">
import { trianglePath } from '@/lib/chart'

// A legend key for the vital sign trend lines, drawn the same way as the
// mark it stands for: the shaded normal range, a triangle for a reading
// above (high) or below (low) it, or a solid or dashed line. Decoration
// only: the words beside it say what it is.
defineProps<{ kind: 'band' | 'high' | 'low' | 'line' | 'dashed' }>()
</script>

<template>
  <svg viewBox="0 0 12 12" class="size-3 shrink-0 overflow-visible" aria-hidden="true" focusable="false" :data-key="kind">
    <template v-if="kind === 'band'">
      <rect x="0.5" y="1.5" width="11" height="9" rx="2" fill="currentColor" fill-opacity="0.14" class="text-emerald-600 forced-colors:text-[GrayText] dark:text-emerald-400" />
      <rect x="0.5" y="1.5" width="11" height="9" rx="2" fill="none" stroke="currentColor" stroke-opacity="0.5" class="text-emerald-600 forced-colors:text-[GrayText] dark:text-emerald-400" />
    </template>
    <path
      v-else-if="kind === 'high' || kind === 'low'"
      :d="trianglePath(kind, 6, 6, 4.5)"
      fill="currentColor"
      class="text-red-600 forced-colors:text-[CanvasText] dark:text-red-400"
    />
    <line
      v-else
      x1="0"
      y1="6"
      x2="12"
      y2="6"
      stroke="currentColor"
      stroke-width="2"
      :stroke-dasharray="kind === 'dashed' ? '3 2.5' : undefined"
      :class="kind === 'dashed' ? 'text-slate-500 forced-colors:text-[GrayText] dark:text-slate-400' : 'text-brand-600 forced-colors:text-[CanvasText] dark:text-brand-400'"
    />
  </svg>
</template>
