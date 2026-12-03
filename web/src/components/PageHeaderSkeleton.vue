<script setup lang="ts">
// Stands in for PageHeader while a record loads. Each placeholder sits in a
// box the height of the line it replaces (the eyebrow badge row, the title,
// the description and the action buttons), so the page below does not move
// when the record arrives. actions takes one width class per button, which
// may hide it at some sizes just as the real button is hidden.
withDefaults(defineProps<{ eyebrow?: boolean; description?: boolean; actions?: string[] }>(), {
  eyebrow: false,
  description: false,
  actions: () => [],
})
</script>

<template>
  <div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between" aria-hidden="true" data-header-skeleton>
    <div class="min-w-0 flex-1">
      <div v-if="eyebrow" class="mb-1.5 flex h-5 items-center gap-2">
        <div class="skeleton h-5 w-16 rounded-full" />
        <div class="skeleton h-3.5 w-24" />
      </div>
      <div class="flex h-7 items-center sm:h-8">
        <div class="skeleton h-6 w-56 max-w-full sm:h-7" />
      </div>
      <div v-if="description" class="mt-1 flex h-5 items-center">
        <div class="skeleton h-3.5 w-44" />
      </div>
    </div>
    <div v-if="actions.length" class="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
      <div v-for="(w, i) in actions" :key="i" :class="['skeleton h-10 rounded-lg', w]" />
    </div>
  </div>
</template>
