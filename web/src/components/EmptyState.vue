<script setup lang="ts">
import AppIcon, { type IconName } from './AppIcon.vue'

// page-title makes the title the page's heading, for pages that are only
// this message, such as Not found. Focus moves to it after navigation, so
// screen readers start from the same words everyone else sees.
//
// illustrated is for a list with nothing in it yet: the icon sits on a
// small drawing of a blank record. A search or filter that matched nothing
// keeps the plain icon, so the two read differently at a glance.
withDefaults(defineProps<{ title: string; icon?: IconName; compact?: boolean; pageTitle?: boolean; illustrated?: boolean }>(), {
  icon: 'search',
  compact: false,
  pageTitle: false,
  illustrated: false,
})
</script>

<template>
  <div :class="['flex flex-col items-center justify-center px-6 text-center', compact ? 'py-8' : 'py-10 sm:py-14']">
    <!-- Decoration only: the title says the same. In Windows high contrast
         the shapes take the system's colors, so the drawing still shows. -->
    <div v-if="illustrated" class="relative mb-4 h-20 w-32" aria-hidden="true" data-illustration>
      <svg viewBox="0 0 128 80" fill="none" class="absolute inset-0 size-full">
        <rect
          x="36"
          y="3"
          width="76"
          height="50"
          rx="8"
          stroke-dasharray="4 4"
          class="fill-slate-50 stroke-slate-300 forced-colors:fill-[Canvas] forced-colors:stroke-[GrayText] dark:fill-slate-800/50 dark:stroke-slate-600"
        />
        <rect
          x="18"
          y="15"
          width="94"
          height="60"
          rx="8"
          stroke-width="1.5"
          class="fill-white stroke-slate-300 forced-colors:fill-[Canvas] forced-colors:stroke-[CanvasText] dark:fill-slate-900 dark:stroke-slate-600"
        />
        <path
          d="M78 33h22M78 45h16M78 57h10"
          stroke-width="5"
          stroke-linecap="round"
          class="stroke-slate-200 forced-colors:stroke-[GrayText] dark:stroke-slate-700"
        />
      </svg>
      <div class="absolute top-[23px] left-[26px] rounded-full bg-brand-50 p-2.5 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
        <AppIcon :name="icon" class="size-6" />
      </div>
    </div>
    <div v-else class="mb-3 rounded-full bg-brand-50 p-3 text-brand-700 ring-8 ring-brand-50/50 dark:bg-brand-950/60 dark:text-brand-300 dark:ring-brand-950/30">
      <AppIcon :name="icon" class="size-6" />
    </div>
    <h1
      v-if="pageTitle"
      id="page-title"
      tabindex="-1"
      class="text-lg font-semibold tracking-tight text-balance text-slate-900 focus:outline-none dark:text-white"
    >
      {{ title }}
    </h1>
    <p v-else class="font-semibold text-slate-900 dark:text-white">{{ title }}</p>
    <div v-if="$slots.default" class="text-muted mt-1 max-w-md text-sm text-balance"><slot /></div>
    <div v-if="$slots.actions" class="mt-5 flex flex-wrap justify-center gap-2"><slot name="actions" /></div>
  </div>
</template>
