<script setup lang="ts">
import { ref } from 'vue'
import { useToastStore, type Toast } from '@/stores/toast'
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
  if (!el.contains(document.activeElement)) return
  const back = cameFrom
  const nextToast = [...(host.value?.querySelectorAll<HTMLElement>('[data-toast-dismiss]') ?? [])].find((b) => !b.closest('[data-leaving]'))
  const target = [back, nextToast ?? null, document.getElementById('main'), document.getElementById('page-title')].find(canTakeFocus)
  // Once back on the page, the next visit to a toast starts from wherever that is.
  if (target !== nextToast) cameFrom = null
  target?.focus({ preventScroll: true })
}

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
    class="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 sm:items-end sm:p-6 print:hidden"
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
          class="-m-1 flex size-9 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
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
