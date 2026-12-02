<script setup lang="ts">
import { useId } from 'vue'

// A titled card for one group of form fields.
defineProps<{ title: string; description?: string }>()
const titleId = `section-${useId()}`
</script>

<template>
  <section class="card" :aria-labelledby="titleId">
    <div class="card-header">
      <div class="min-w-0">
        <h2 :id="titleId" class="card-title">{{ title }}</h2>
        <p v-if="description" class="text-muted mt-0.5 text-sm">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="flex items-center gap-2"><slot name="actions" /></div>
    </div>
    <div class="card-body"><slot /></div>
  </section>
</template>
