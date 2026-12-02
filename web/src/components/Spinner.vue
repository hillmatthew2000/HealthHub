<script setup lang="ts">
// A small indeterminate spinner for buttons and inline loading. Decorative:
// pair it with visible text such as "Saving...".
defineProps<{ class?: string }>()
</script>

<template>
  <svg :class="['animate-spin', $props.class ?? 'size-4']" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
    <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="3" class="opacity-25" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
  </svg>
</template>
