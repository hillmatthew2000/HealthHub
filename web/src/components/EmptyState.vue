<script setup lang="ts">
import AppIcon, { type IconName } from './AppIcon.vue'

// page-title makes the title the page's heading, for pages that are only
// this message, such as Not found. Focus moves to it after navigation, so
// screen readers start from the same words everyone else sees.
withDefaults(defineProps<{ title: string; icon?: IconName; compact?: boolean; pageTitle?: boolean }>(), {
  icon: 'search',
  compact: false,
  pageTitle: false,
})
</script>

<template>
  <div :class="['flex flex-col items-center justify-center px-6 text-center', compact ? 'py-8' : 'py-10 sm:py-14']">
    <div class="mb-3 rounded-full bg-brand-50 p-3 text-brand-700 ring-8 ring-brand-50/50 dark:bg-brand-950/60 dark:text-brand-300 dark:ring-brand-950/30">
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
    <div v-if="$slots.default" class="text-muted mt-1 max-w-md text-sm"><slot /></div>
    <div v-if="$slots.actions" class="mt-5 flex flex-wrap justify-center gap-2"><slot name="actions" /></div>
  </div>
</template>
