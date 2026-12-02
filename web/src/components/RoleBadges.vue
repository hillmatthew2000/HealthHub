<script setup lang="ts">
import type { Role } from '@/api/types'
import { ROLE_LABELS, ROLE_TONES } from '@/lib/permissions'
import StatusBadge from './StatusBadge.vue'

defineProps<{ roles: Role[] }>()
</script>

<template>
  <span class="flex flex-wrap gap-1">
    <StatusBadge v-for="r in roles" :key="r" :tone="ROLE_TONES[r] ?? 'neutral'">{{ ROLE_LABELS[r] ?? r }}</StatusBadge>
    <span v-if="roles.length === 0" class="text-muted text-xs">No roles</span>
  </span>
</template>
