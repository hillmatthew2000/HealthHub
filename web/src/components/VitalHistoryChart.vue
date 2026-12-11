<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { edgeLabelSpot, niceTicks, tickLabels, trianglePath, valueExtent } from '@/lib/chart'
import { formatDateTime } from '@/lib/format'
import { usePrint } from '@/lib/print'
import { historySummary, outsideBySide, rangeText, type VitalSeries } from '@/lib/vitals'
import RangeKey from './RangeKey.vue'

// The trend of one vital sign over its whole history, drawn with plain SVG
// at the width it is given. Readings sit along the line by when they were
// taken. Blood pressure draws systolic solid and diastolic dashed on one
// scale. A recorded normal range is shaded behind the line, and readings
// outside it are triangles pointing the way they are out, so the cue is a
// shape as well as a color.
//
// The drawing is hidden from screen readers. The caption under it says what
// it shows in words, the legend names every mark, and the readings table
// on the page has every value; hovering a point shows its reading too.
const props = defineProps<{ series: readonly VitalSeries[]; unit: string }>()

const wrap = ref<HTMLElement | null>(null)
const width = ref(640)
let observer: ResizeObserver | undefined

onMounted(() => {
  if (!wrap.value) return
  width.value = wrap.value.clientWidth || width.value
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(([entry]) => {
    if (entry && entry.contentRect.width > 0) width.value = Math.round(entry.contentRect.width)
  })
  observer.observe(wrap.value)
})
onBeforeUnmount(() => observer?.disconnect())

// On paper the chart is drawn at the printable width of an A4 or Letter
// page, whatever the width of the window, so its text prints at its usual
// size and it fills the page.
const PRINT_WIDTH = 680
const { printing } = usePrint()
const drawWidth = computed(() => (printing.value ? PRINT_WIDTH : width.value))

const height = computed(() => (drawWidth.value < 480 ? 200 : 260))
const round = (n: number) => Math.round(n * 10) / 10
const DAY = 86_400_000

const drawn = computed(() => props.series.filter((s) => s.points.length))

const chart = computed(() => {
  const extent = valueExtent(drawn.value)
  if (!drawn.value.length || !extent) return undefined
  // A little room above and below, so no reading sits on the frame.
  const pad = (extent[1] - extent[0]) * 0.06
  const ticks = niceTicks(extent[0] - pad, extent[1] + pad, height.value < 240 ? 3 : 4)
  const v0 = ticks[0]!
  const v1 = ticks[ticks.length - 1]!
  const labels = tickLabels(ticks)
  // Room for the longest tick label on the left.
  const left = Math.max(...labels.map((t) => t.length)) * 7 + 14
  const top = 10
  const right = 14
  const bottom = 28
  const w = Math.max(drawWidth.value, 200)
  const plotW = w - left - right
  const plotH = height.value - top - bottom
  const all = drawn.value.flatMap((s) => s.points.map((p) => p.at))
  const t0 = Math.min(...all)
  const t1 = Math.max(...all)
  const x = (at: number) => round(t1 === t0 ? left + plotW / 2 : left + ((at - t0) / (t1 - t0)) * plotW)
  const y = (v: number) => round(top + plotH - ((v - v0) / (v1 - v0)) * plotH)

  // Dates along the bottom: as many as fit, with the year once the span
  // runs past most of one, or times within a day or two.
  const span = t1 - t0
  const fmt = new Intl.DateTimeFormat(
    undefined,
    span > 300 * DAY ? { month: 'short', year: 'numeric' } : span >= 2 * DAY ? { month: 'short', day: 'numeric' } : { hour: 'numeric', minute: '2-digit' },
  )
  const count = span === 0 ? 1 : Math.max(2, Math.min(6, Math.floor(plotW / 96)))
  const xTicks = Array.from({ length: count }, (_, i) => {
    const at = count === 1 ? t0 : t0 + (span * i) / (count - 1)
    return { at, x: x(at), label: fmt.format(new Date(at)), anchor: count === 1 ? 'middle' : i === 0 ? 'start' : i === count - 1 ? 'end' : 'middle' }
  })

  const bp = drawn.value.length > 1
  const lineSeries = drawn.value.map((s) => s.points.map((p) => ({ x: x(p.at), y: y(p.value), out: p.out })))
  const plot = { left, right: left + plotW, top, bottom: top + plotH }
  const bands = drawn.value.flatMap((s, i) => {
    if (!s.range) return []
    const hi = s.range.high !== undefined ? y(s.range.high) : top
    const lo = s.range.low !== undefined ? y(s.range.low) : top + plotH
    const edges = [
      ...(s.range.high !== undefined ? [{ y: hi, value: s.range.high }] : []),
      ...(s.range.low !== undefined ? [{ y: lo, value: s.range.low }] : []),
    ].map((e) => {
      const label = bp ? `${s.label} ${e.value}` : ''
      // Beside the edge where no line or reading runs under the words.
      return { ...e, label, spot: label ? edgeLabelSpot(label, e.y, plot, lineSeries) : undefined }
    })
    return [{ key: s.label || String(i), y: Math.min(hi, lo), height: Math.max(1, Math.abs(lo - hi)), edges }]
  })

  // Dots on every reading while there is room for them; the triangles for
  // readings outside the range are always drawn.
  const dots = drawn.value[0]!.points.length <= Math.floor(plotW / 10)
  const lines = drawn.value.map((s, i) => {
    const pts = lineSeries[i]!
    return {
      key: s.label || String(i),
      secondary: i > 0,
      d: pts.map((p, j) => `${j ? 'L' : 'M'}${p.x} ${p.y}`).join(''),
      dots: pts.filter((p, j) => !p.out && (dots || j === pts.length - 1)),
      marks: pts.filter((p) => p.out).map((p) => ({ x: p.x, y: p.y, d: trianglePath(p.out!, p.x, p.y, 5.5) })),
    }
  })
  return {
    w,
    left,
    top,
    plotW,
    plotH,
    x,
    yTicks: ticks.map((t, i) => ({ value: t, label: labels[i]!, y: y(t) })),
    xTicks,
    bands,
    lines,
  }
})

const summary = computed(() => historySummary({ series: props.series, unit: props.unit }))
const range = computed(() => rangeText(drawn.value, props.unit))
const outside = computed(() => outsideBySide(drawn.value))

// The reading nearest the pointer, by time.
const hover = ref<number | null>(null)
function onPointer(e: PointerEvent): void {
  const c = chart.value
  const first = drawn.value[0]
  if (!c || !first) return
  const box = (e.currentTarget as SVGElement).getBoundingClientRect()
  const px = e.clientX - box.left
  let best = 0
  let dist = Infinity
  first.points.forEach((p, i) => {
    const d = Math.abs(c.x(p.at) - px)
    if (d < dist) [best, dist] = [i, d]
  })
  hover.value = best
}

const tip = computed(() => {
  const c = chart.value
  if (hover.value === null || !c) return undefined
  const i = hover.value
  const first = drawn.value[0]!.points[i]
  if (!first) return undefined
  const x = c.x(first.at)
  const side = (out: string | undefined) => (out === 'high' ? ', above range' : out === 'low' ? ', below range' : '')
  const rows = drawn.value.map((s) => {
    const p = s.points[i]!
    return `${s.label ? `${s.label} ` : ''}${p.value}${props.unit ? ` ${props.unit}` : ''}${side(p.out)}`
  })
  return { x, when: formatDateTime(new Date(first.at).toISOString()), rows, flip: x > c.w * 0.6 }
})
</script>

<template>
  <figure class="min-w-0" data-history-chart>
    <div ref="wrap" class="relative w-full" aria-hidden="true">
      <svg
        v-if="chart"
        :viewBox="`0 0 ${chart.w} ${height}`"
        :width="chart.w"
        :height="height"
        class="block h-auto max-w-full touch-pan-y overflow-visible select-none"
        focusable="false"
        @pointermove="onPointer"
        @pointerdown="onPointer"
        @pointerleave="hover = null"
      >
        <!-- Normal range, under everything else. -->
        <g v-for="b in chart.bands" :key="`band-${b.key}`" class="text-emerald-600 forced-colors:text-[GrayText] dark:text-emerald-400" data-range-band>
          <rect :x="chart.left" :y="b.y" :width="chart.plotW" :height="b.height" fill="currentColor" fill-opacity="0.12" />
          <template v-for="e in b.edges" :key="e.y">
            <line :x1="chart.left" :x2="chart.left + chart.plotW" :y1="e.y" :y2="e.y" stroke="currentColor" stroke-opacity="0.55" />
          </template>
        </g>

        <!-- Value axis: round numbers with hairline guides. -->
        <g class="text-slate-200 forced-colors:text-[GrayText] dark:text-slate-800">
          <line v-for="t in chart.yTicks" :key="t.value" :x1="chart.left" :x2="chart.left + chart.plotW" :y1="t.y" :y2="t.y" stroke="currentColor" />
        </g>
        <g class="fill-slate-500 text-[11px] tabular-nums forced-colors:fill-[CanvasText] dark:fill-slate-400">
          <text v-for="t in chart.yTicks" :key="t.value" :x="chart.left - 8" :y="t.y" text-anchor="end" dominant-baseline="middle">{{ t.label }}</text>
          <text
            v-for="t in chart.xTicks"
            :key="t.at"
            :x="t.x"
            :y="chart.top + chart.plotH + 18"
            :text-anchor="t.anchor"
          >
            {{ t.label }}
          </text>
        </g>

        <line
          v-if="tip"
          :x1="tip.x"
          :x2="tip.x"
          :y1="chart.top"
          :y2="chart.top + chart.plotH"
          stroke="currentColor"
          class="text-slate-400 forced-colors:text-[CanvasText] print:hidden dark:text-slate-500"
          data-crosshair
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
          <path
            :d="l.d"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            :stroke-dasharray="l.secondary ? '5 4' : undefined"
          />
          <circle
            v-for="(p, i) in l.dots"
            :key="i"
            :cx="p.x"
            :cy="p.y"
            r="3.5"
            fill="currentColor"
            stroke-width="2"
            class="stroke-white forced-colors:stroke-[Canvas] dark:stroke-slate-900"
          />
        </g>
        <g class="text-red-600 forced-colors:text-[CanvasText] dark:text-red-400">
          <template v-for="l in chart.lines" :key="`out-${l.key}`">
            <path
              v-for="(m, i) in l.marks"
              :key="i"
              :d="m.d"
              fill="currentColor"
              stroke-width="2"
              class="stroke-white forced-colors:stroke-[Canvas] dark:stroke-slate-900"
              data-out-of-range
            />
          </template>
        </g>
        <!-- The range edges' names, last so nothing is drawn over them. Each
             sits where no line runs, with a halo of the card's color in
             case none is clear. -->
        <template v-for="b in chart.bands" :key="`edge-labels-${b.key}`">
          <template v-for="e in b.edges" :key="e.y">
            <text
              v-if="e.spot"
              :x="e.spot.x"
              :y="e.spot.y"
              :text-anchor="e.spot.anchor"
              stroke-width="3"
              stroke-linejoin="round"
              paint-order="stroke"
              class="fill-slate-600 stroke-white text-[11px] forced-colors:fill-[CanvasText] forced-colors:stroke-[Canvas] dark:fill-slate-400 dark:stroke-slate-900"
              data-range-edge-label
            >
              {{ e.label }}
            </text>
          </template>
        </template>
      </svg>

      <div
        v-if="tip"
        :class="[
          'pointer-events-none absolute top-1 z-10 rounded-lg border print:hidden border-slate-200 bg-white px-2.5 py-1.5 text-xs whitespace-nowrap shadow-md dark:border-slate-700 dark:bg-slate-800',
          tip.flip ? '-translate-x-[calc(100%+10px)]' : 'translate-x-2.5',
        ]"
        :style="{ left: `${tip.x}px` }"
        data-chart-tip
      >
        <p class="text-muted">{{ tip.when }}</p>
        <p v-for="r in tip.rows" :key="r" class="font-medium text-slate-900 tabular-nums dark:text-white">{{ r }}</p>
      </div>
    </div>

    <figcaption class="mt-4 space-y-2 text-sm">
      <p class="text-muted" data-chart-summary>{{ summary.join(' ') }}</p>
      <!-- The legend: every kind of mark on the chart, named. -->
      <ul class="text-muted flex flex-wrap gap-x-4 gap-y-1.5 text-xs" role="list" data-chart-legend>
        <template v-if="drawn.length > 1">
          <li v-for="(s, i) in drawn" :key="s.label" class="inline-flex items-center gap-1.5">
            <RangeKey :kind="i ? 'dashed' : 'line'" />{{ s.label }}
          </li>
        </template>
        <li v-if="range" class="inline-flex items-center gap-1.5"><RangeKey kind="band" />Normal range {{ range }}</li>
        <li v-if="outside.high" class="inline-flex items-center gap-1.5"><RangeKey kind="high" />Above the normal range</li>
        <li v-if="outside.low" class="inline-flex items-center gap-1.5"><RangeKey kind="low" />Below the normal range</li>
        <li v-if="!range" data-no-range>No normal range is recorded with these readings.</li>
      </ul>
    </figcaption>
  </figure>
</template>
