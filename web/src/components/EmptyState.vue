<script setup lang="ts">
import AppIcon, { type IconName } from './AppIcon.vue'

withDefaults(defineProps<{ title: string; icon?: IconName; compact?: boolean }>(), { icon: 'search', compact: false })
</script>

<template>
  <div :class="['flex flex-col items-center justify-center px-6 text-center', compact ? 'py-8' : 'py-10 sm:py-14']">
    <div class="mb-3 rounded-full bg-brand-50 p-3 text-brand-700 ring-8 ring-brand-50/50 dark:bg-brand-950/60 dark:text-brand-300 dark:ring-brand-950/30">
      <AppIcon :name="icon" class="size-6" />
    </div>
    <p class="font-semibold text-slate-900 dark:text-white">{{ title }}</p>
    <div v-if="$slots.default" class="text-muted mt-1 max-w-md text-sm"><slot /></div>
    <div v-if="$slots.actions" class="mt-5 flex flex-wrap justify-center gap-2"><slot name="actions" /></div>
  </div>
</template>
