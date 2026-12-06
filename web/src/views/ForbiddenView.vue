<script setup lang="ts">
import EmptyState from '@/components/EmptyState.vue'
</script>

<template>
  <div class="card">
    <EmptyState title="You do not have access to this page" icon="shield" page-title>
      Your role does not include this area. If you need it, ask an administrator.
      <template #actions><RouterLink to="/" class="btn btn-primary">Go to dashboard</RouterLink></template>
    </EmptyState>
  </div>
</template>
