<script setup lang="ts">
import EmptyState from '@/components/EmptyState.vue'
</script>

<template>
  <div class="card">
    <EmptyState title="Page not found" icon="search" page-title>
      The page you were looking for does not exist. Check the address, or start again from the dashboard.
      <template #actions><RouterLink to="/" class="btn btn-primary">Go to dashboard</RouterLink></template>
    </EmptyState>
  </div>
</template>
