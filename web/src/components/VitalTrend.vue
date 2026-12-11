<script setup lang="ts">
import { computed } from 'vue'
import { trianglePath, valueExtent } from '@/lib/chart'
import type { VitalSeries } from '@/lib/vitals'

// A small trend line for a vital sign, drawn with plain SVG. Readings sit
// along the line by when they were taken, and the newest has a dot. Blood
// pressure draws systolic solid and diastolic dashed, on one scale. Where a
// reading records a normal range, the range is shaded behind the line, and
// readings outside it get a triangle pointing the way they are out. The
// line is decoration: the card states the trend and the range in words.
const props = defineProps<{ series: readonly VitalSeries[] }>()

const W = 112
const H = 32
const PAD = 4
const round = (n: number) => Math.round(n * 10) / 10

const chart = computed(() => {
  const all = props.series.flatMap((s) => s.points)
  const extent = valueExtent(props.series)
  if (!all.length || !extent) return undefined
  const t0 = Math.min(...all.map((p) => p.at))
  const t1 = Math.max(...all.map((p) => p.at))
  const [v0, v1] = extent
  const x = (at: number) => (t1 === t0 ? W / 2 : PAD + ((at - t0) / (t1 - t0)) * (W - 2 * PAD))
  // A flat series runs along the middle.
  const y = (v: number) => (v1 === v0 ? H / 2 : H - PAD - ((v - v0) / (v1 - v0)) * (H - 2 * PAD))
  const visible = props.series.filter((s) => s.points.length)
  const lines = visible.map((s, i) => {
    const pts = s.points.map((p) => ({ x: round(x(p.at)), y: round(y(p.value)), out: p.out }))
    const last = pts[pts.length - 1]!
    return {
      key: s.label || String(i),
      points: pts.map((p) => `${p.x},${p.y}`).join(' '),
      last,
      marks: pts.filter((p) => p.out).map((p) => trianglePath(p.out!, p.x, p.y, 3.5)),
      secondary: i > 0,
    }
  })
  // An open end runs to the edge of the line's box.
  const bands = visible.flatMap((s, i) => {
    if (!s.range) return []
    const top = s.range.high !== undefined ? round(y(s.range.high)) : 0
    const bottom = s.range.low !== undefined ? round(y(s.range.low)) : H
    return [{ key: s.label || String(i), y: Math.min(top, bottom), height: Math.max(1, Math.abs(bottom - top)) }]
  })
  return { lines, bands }
})
</script>

<template>
  <svg
    v-if="chart?.lines.length"
    :viewBox="`0 0 ${W} ${H}`"
    :width="W"
    :height="H"
    class="shrink-0 overflow-visible"
    aria-hidden="true"
    focusable="false"
    data-vital-trend
  >
    <rect
      v-for="b in chart.bands"
      :key="`band-${b.key}`"
      x="0"
      :y="b.y"
      :width="W"
      :height="b.height"
      rx="2"
      fill="currentColor"
      fill-opacity="0.14"
      class="text-emerald-600 forced-colors:text-[GrayText] dark:text-emerald-400"
      data-range-band
    />
    <g
      v-for="l in chart.lines"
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
      <circle v-if="!l.last.out" :cx="l.last.x" :cy="l.last.y" r="2.5" fill="currentColor" />
    </g>
    <!-- Above the lines, ringed in the card's color so they stand out where they cross one. -->
    <g class="text-red-600 forced-colors:text-[CanvasText] dark:text-red-400">
      <template v-for="l in chart.lines" :key="`out-${l.key}`">
        <path
          v-for="(d, i) in l.marks"
          :key="i"
          :d="d"
          fill="currentColor"
          stroke-width="1.25"
          class="stroke-white forced-colors:stroke-[Canvas] dark:stroke-slate-900"
          data-out-of-range
        />
      </template>
    </g>
  </svg>
</template>
