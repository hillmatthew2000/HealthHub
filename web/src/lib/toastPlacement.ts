// Toasts sit at the bottom of the window, on the right from 640 pixels. That
// is also where forms keep their buttons: Save on the user edit page at 1366
// pixels, or the sticky bar on the patient and observation forms. These
// helpers lift the toasts just above any such buttons they would cover.

/** What a toast must not cover: a form's buttons, a primary button, or anything marked. */
export const TOAST_AVOID_SELECTOR = '.form-actions, .btn-primary, [data-toast-avoid]'

/** The space kept between the toasts and the buttons below them, in pixels. */
export const TOAST_GAP = 12

export interface Box {
  top: number
  bottom: number
  left: number
  right: number
}

/**
 * How far to raise the toasts so they cover none of the boxes to avoid.
 * stack is where the toasts are with no lift. The lift never takes their top
 * above minTop (the sticky header), so a box too tall to clear is covered as
 * little as the window allows. Zero when nothing is covered.
 */
export function toastLift(stack: Box | null, avoid: readonly Box[], minTop: number, gap = TOAST_GAP): number {
  if (!stack) return 0
  const maxLift = Math.max(0, stack.top - minTop)
  let lift = 0
  // Clearing one box can land the toasts on another just above it.
  for (let i = 0; i <= avoid.length; i++) {
    const top = stack.top - lift
    const bottom = stack.bottom - lift
    const hit = avoid.filter((b) => b.left < stack.right && b.right > stack.left && b.top < bottom + gap && b.bottom > top)
    if (!hit.length) break
    const next = stack.bottom - Math.min(...hit.map((b) => b.top)) + gap
    if (next <= lift) break
    lift = next
    if (lift >= maxLift) return maxLift
  }
  return Math.round(lift)
}
