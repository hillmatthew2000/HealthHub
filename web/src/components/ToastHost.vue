<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useToastStore, type Toast } from '@/stores/toast'
import { TOAST_AVOID_SELECTOR, TOAST_GAP, toastLift, type Box } from '@/lib/toastPlacement'
import AppIcon, { type IconName } from './AppIcon.vue'

const toasts = useToastStore()

// Toasts never take focus when they appear. A keyboard user who moves into
// one, to read it or dismiss it, came from somewhere on the page; when the
// toast goes (dismissed, or pushed out by newer ones) focus goes back there
// instead of falling to the page body. If that control has gone too, the
// next toast takes it, else the page's main content. Escape dismisses the
// toast that has focus, like the button.
const host = ref<HTMLElement | null>(null)
let cameFrom: HTMLElement | null = null

function onFocusIn(e: FocusEvent): void {
  const from = e.relatedTarget
  if (from instanceof HTMLElement && !host.value?.contains(from)) cameFrom = from
}

function canTakeFocus(el: HTMLElement | null): el is HTMLElement {
  if (!el?.isConnected || (el as HTMLButtonElement).disabled || el.closest('[hidden], [inert]')) return false
  return typeof el.checkVisibility !== 'function' || el.checkVisibility()
}

function onBeforeLeave(el: Element): void {
  // A toast stays in place while it fades out: it is no place to send focus.
  el.setAttribute('data-leaving', '')
  schedule()
  if (!el.contains(document.activeElement)) return
  const back = cameFrom
  const nextToast = [...(host.value?.querySelectorAll<HTMLElement>('[data-toast-dismiss]') ?? [])].find((b) => !b.closest('[data-leaving]'))
  const target = [back, nextToast ?? null, document.getElementById('main'), document.getElementById('page-title')].find(canTakeFocus)
  // Once back on the page, the next visit to a toast starts from wherever that is.
  if (target !== nextToast) cameFrom = null
  target?.focus({ preventScroll: true })
}

// Toasts never cover a form's buttons. While any show, they are raised just
// above the buttons they would otherwise sit on (Save at the foot of a card,
// or a form's sticky button bar), and drop back once those scroll away. They
// are measured again when toasts come or go, and on scroll and resize.
const lift = ref(0)
let frame = 0
let pending = false

function union(rects: DOMRect[]): Box {
  return {
    top: Math.min(...rects.map((r) => r.top)),
    bottom: Math.max(...rects.map((r) => r.bottom)),
    left: Math.min(...rects.map((r) => r.left)),
    right: Math.max(...rects.map((r) => r.right)),
  }
}

function place(): void {
  const el = host.value
  const items = [...(el?.querySelectorAll<HTMLElement>('[data-toast]:not([data-leaving])') ?? [])]
  if (!el || !items.length) {
    lift.value = 0
    return
  }
  // Where the toasts would be without the lift now applied.
  const now = union(items.map((i) => i.getBoundingClientRect()))
  const stack = { ...now, top: now.top + lift.value, bottom: now.bottom + lift.value }
  const height = window.innerHeight
  const avoid = [...document.querySelectorAll<HTMLElement>(TOAST_AVOID_SELECTOR)]
    .filter((a) => !el.contains(a) && (typeof a.checkVisibility !== 'function' || a.checkVisibility()))
    .map((a) => a.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < height)
  const header = document.querySelector('header')?.getBoundingClientRect()
  lift.value = toastLift(stack, avoid, (header && header.height > 0 ? header.bottom : 0) + TOAST_GAP)
}

function schedule(): void {
  if (pending) return
  pending = true
  frame = requestAnimationFrame(() => {
    pending = false
    place()
  })
}

let listening = false
function listen(on: boolean): void {
  if (on === listening) return
  listening = on
  const method = on ? 'addEventListener' : 'removeEventListener'
  window[method]('scroll', schedule, { capture: true, passive: true } as AddEventListenerOptions)
  window[method]('resize', schedule)
}

watch(
  () => toasts.toasts.length,
  async (n) => {
    listen(n > 0)
    await nextTick()
    schedule()
  },
)

onBeforeUnmount(() => {
  listen(false)
  cancelAnimationFrame(frame)
})

const styles: Record<Toast['kind'], { icon: IconName; accent: string; iconCls: string; label: string }> = {
  success: { icon: 'check', accent: 'border-l-emerald-500', iconCls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300', label: 'Success' },
  error: { icon: 'alert', accent: 'border-l-red-500', iconCls: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300', label: 'Error' },
  info: { icon: 'info', accent: 'border-l-sky-500', iconCls: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300', label: 'Notice' },
}
</script>

<template>
  <div
    ref="host"
    aria-live="polite"
    class="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 transition-transform duration-200 ease-out sm:items-end sm:p-6 print:hidden"
    :style="lift ? { transform: `translateY(-${lift}px)` } : undefined"
    :data-lift="lift || undefined"
  >
    <TransitionGroup
      enter-from-class="translate-y-2 opacity-0"
      enter-active-class="transition duration-200 ease-out"
      leave-to-class="opacity-0"
      leave-active-class="transition duration-150 ease-in"
      @before-leave="onBeforeLeave"
    >
      <div
        v-for="t in toasts.toasts"
        :key="t.id"
        :role="t.kind === 'error' ? 'alert' : 'status'"
        data-toast
        :class="[
          'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border border-l-4 border-slate-200 bg-white p-3 text-sm shadow-lg dark:border-slate-700 dark:bg-slate-800',
          styles[t.kind].accent,
        ]"
        @mouseenter="toasts.pause(t.id)"
        @mouseleave="toasts.resume(t.id)"
        @focusin="(e: FocusEvent) => (onFocusIn(e), toasts.pause(t.id))"
        @focusout="toasts.resume(t.id)"
        @keydown.esc="toasts.dismiss(t.id)"
      >
        <span :class="['flex size-7 shrink-0 items-center justify-center rounded-full', styles[t.kind].iconCls]">
          <AppIcon :name="styles[t.kind].icon" class="size-4" />
        </span>
        <p class="flex-1 self-center text-slate-800 dark:text-slate-100">
          <span class="sr-only">{{ styles[t.kind].label }}: </span>{{ t.message }}
        </p>
        <button
          type="button"
          class="icon-button -m-1 size-9 shrink-0 rounded-md"
          aria-label="Dismiss notification"
          data-toast-dismiss
          @click="toasts.dismiss(t.id)"
        >
          <AppIcon name="x" class="size-4" />
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>
