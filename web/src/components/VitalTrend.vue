<script setup lang="ts">
import { computed } from 'vue'
import type { VitalSeries } from '@/lib/vitals'

// A small trend line for a vital sign, drawn with plain SVG. Readings sit
// along the line by when they were taken, and the newest has a dot. Blood
// pressure draws systolic solid and diastolic dashed, on one scale. The
// line is decoration: the card states the trend in words.
const props = defineProps<{ series: readonly VitalSeries[] }>()

const W = 112
const H = 32
const PAD = 3

const lines = computed(() => {
  const all = props.series.flatMap((s) => s.points)
  if (!all.length) return []
  const t0 = Math.min(...all.map((p) => p.at))
  const t1 = Math.max(...all.map((p) => p.at))
  const v0 = Math.min(...all.map((p) => p.value))
  const v1 = Math.max(...all.map((p) => p.value))
  const x = (at: number) => (t1 === t0 ? W / 2 : PAD + ((at - t0) / (t1 - t0)) * (W - 2 * PAD))
  // A flat series runs along the middle.
  const y = (v: number) => (v1 === v0 ? H / 2 : H - PAD - ((v - v0) / (v1 - v0)) * (H - 2 * PAD))
  const round = (n: number) => Math.round(n * 10) / 10
  return props.series
    .filter((s) => s.points.length)
    .map((s, i) => {
      const pts = s.points.map((p) => [round(x(p.at)), round(y(p.value))] as const)
      const last = pts[pts.length - 1]!
      return { key: s.label || String(i), points: pts.map((p) => p.join(',')).join(' '), cx: last[0], cy: last[1], secondary: i > 0 }
    })
})
</script>

<template>
  <svg
    v-if="lines.length"
    :viewBox="`0 0 ${W} ${H}`"
    :width="W"
    :height="H"
    class="shrink-0 overflow-visible"
    aria-hidden="true"
    focusable="false"
    data-vital-trend
  >
    <g
      v-for="l in lines"
      :key="l.key"
      :class="
        l.secondary
          ? 'text-slate-500 forced-colors:text-[GrayText] dark:text-slate-400'
          : 'text-brand-600 forced-colors:text-[CanvasText] dark:text-brand-400'
      "
    >
      <polyline
        :points="l.points"
        fill="none"
        stroke="currentColor"
        stroke-width="1.75"
        stroke-linecap="round"
        stroke-linejoin="round"
        :stroke-dasharray="l.secondary ? '3 2.5' : undefined"
      />
      <circle :cx="l.cx" :cy="l.cy" r="2.5" fill="currentColor" />
    </g>
  </svg>
</template>
