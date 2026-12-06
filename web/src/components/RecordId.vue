<script setup lang="ts">
import CopyButton from './CopyButton.vue'

// A record ID such as a UUID, as a monospace chip on one line with a copy
// button. Where the column is too narrow for all of it, as in the patient
// Record card at 1280 pixels, the chip ends in an ellipsis rather than
// splitting the ID across two lines. Only the display is cut: the whole ID
// stays in the text, so screen readers read it and selecting it selects it
// all, it shows in full on hover, and the button copies it. On paper, where
// nothing can be hovered or copied, it wraps instead.
defineProps<{ value: string; label: string }>()
</script>

<template>
  <span class="flex min-w-0 items-center gap-1" data-record-id>
    <span
      class="min-w-0 truncate rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800 select-all print:overflow-visible print:bg-transparent print:px-0 print:break-all print:whitespace-normal dark:bg-slate-800 dark:text-slate-200"
      :title="value"
      >{{ value }}</span
    >
    <CopyButton :value="value" :label="label" />
  </span>
</template>
