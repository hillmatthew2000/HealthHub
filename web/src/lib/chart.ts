import type { OutOfRange, VitalSeries } from './vitals'

// Small helpers for the vital sign trend lines, drawn with plain SVG.

/** Decimal places a step needs, so 0.1 + 0.2 labels as 0.3. */
function decimals(step: number): number {
  const s = String(step)
  const i = s.indexOf('.')
  return i === -1 ? 0 : s.length - i - 1
}

/** A round step near raw: 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw))
  const f = raw / power
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10
  return nice * power
}

/**
 * Round tick values covering min to max, about count steps apart. The first
 * tick is at or below min and the last at or above max, so they make the
 * axis. A single value gets a small span around it.
 */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return []
  if (max < min) [min, max] = [max, min]
  if (max === min) {
    const pad = Math.abs(min) * 0.05 || 1
    min -= pad
    max += pad
  }
  const step = niceStep((max - min) / Math.max(1, count))
  const places = decimals(step)
  const start = Math.floor(min / step) * step
  const out: number[] = []
  for (let v = start; v < max + step / 2; v += step) {
    out.push(Number(v.toFixed(places)))
    if (out.length > 50) break
  }
  if (out[out.length - 1]! < max) out.push(Number((out[out.length - 1]! + step).toFixed(places)))
  return out
}

/** Tick labels with the same number of decimals, so 37 sits beside 37.2 as 37.0. */
export function tickLabels(ticks: readonly number[]): string[] {
  const places = Math.max(0, ...ticks.map((t) => decimals(t)))
  return ticks.map((t) => t.toFixed(places))
}

/** The lowest and highest values to fit: every point, and each end of a normal range. */
export function valueExtent(series: readonly VitalSeries[]): [number, number] | undefined {
  const values = series.flatMap((s) => [...s.points.map((p) => p.value), ...(s.range ? [s.range.low, s.range.high] : [])])
  const finite = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  if (!finite.length) return undefined
  return [Math.min(...finite), Math.max(...finite)]
}

/**
 * A triangle marker centered on x, y: pointing up for a reading above the
 * normal range, down for one below it. The shape carries the meaning, so it
 * does not rest on color.
 */
export function trianglePath(side: OutOfRange, x: number, y: number, r: number): string {
  const f = (n: number) => Math.round(n * 10) / 10
  const h = r * 0.9
  return side === 'high'
    ? `M${f(x)} ${f(y - r)}L${f(x + r)} ${f(y + h)}L${f(x - r)} ${f(y + h)}Z`
    : `M${f(x)} ${f(y + r)}L${f(x + r)} ${f(y - h)}L${f(x - r)} ${f(y - h)}Z`
}

export interface Point {
  x: number
  y: number
}

/** Where a label sits: x and the text baseline y, and which end of the text x is. */
export interface LabelSpot {
  x: number
  y: number
  anchor: 'start' | 'end'
}

/** Roughly how wide a label of 11 pixel text is. */
const CHAR_WIDTH = 6.2

/**
 * Where to put the label of a normal range edge at edgeY, such as
 * "Systolic 130", so it does not sit on a line or a reading: just above the
 * edge at the right of the plot, else at the left, else just below it,
 * right then left. Lines are polylines in plot coordinates. If none of
 * these is clear, the first.
 */
export function edgeLabelSpot(
  text: string,
  edgeY: number,
  plot: { left: number; right: number; top: number; bottom: number },
  lines: readonly (readonly Point[])[],
): LabelSpot {
  const width = text.length * CHAR_WIDTH
  // A reading's dot or triangle reaches about this far from its point.
  const clearance = 5
  const spots: LabelSpot[] = [
    { x: plot.right - 4, y: edgeY - 4, anchor: 'end' },
    { x: plot.left + 4, y: edgeY - 4, anchor: 'start' },
    { x: plot.right - 4, y: edgeY + 13, anchor: 'end' },
    { x: plot.left + 4, y: edgeY + 13, anchor: 'start' },
  ]
  const clear = (s: LabelSpot) => {
    const x0 = (s.anchor === 'end' ? s.x - width : s.x) - clearance
    const x1 = (s.anchor === 'end' ? s.x : s.x + width) + clearance
    // From the cap height to just under the baseline.
    const y0 = s.y - 10 - clearance
    const y1 = s.y + 2 + clearance
    if (s.y - 10 < plot.top || s.y + 2 > plot.bottom) return false
    const inside = (p: Point) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1
    return lines.every((line) =>
      line.every((p, i) => {
        if (inside(p)) return false
        const q = line[i + 1]
        if (!q) return true
        // Points along the segment, a few pixels apart.
        const steps = Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 3)
        for (let k = 1; k < steps; k++) if (inside({ x: p.x + ((q.x - p.x) * k) / steps, y: p.y + ((q.y - p.y) * k) / steps })) return false
        return true
      }),
    )
  }
  return spots.find(clear) ?? spots[0]!
}
