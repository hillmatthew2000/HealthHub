<script setup lang="ts">
// Explains the required marker. It opens the form, above the first field,
// and draws the asterisk in the same red as the one beside each label.
// Screen readers also hear "required" on each field from aria-required.
</script>

<template>
  <p class="text-muted text-sm" data-required-legend>
    Fields marked <span class="font-semibold text-red-600 dark:text-red-400">*</span> are required.
  </p>
</template>
