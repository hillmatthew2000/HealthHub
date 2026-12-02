<script setup lang="ts">
defineProps<{ title: string; description?: string }>()
</script>

<template>
  <header class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div class="min-w-0">
      <slot name="eyebrow" />
      <h1
        id="page-title"
        tabindex="-1"
        class="text-xl font-semibold tracking-tight break-words text-slate-900 focus:outline-none sm:text-2xl dark:text-white"
      >
        {{ title }}
      </h1>
      <p v-if="description" class="text-muted mt-1 max-w-3xl text-sm print:hidden">{{ description }}</p>
    </div>
    <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
      <slot name="actions" />
    </div>
  </header>
</template>
