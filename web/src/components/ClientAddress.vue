<script setup lang="ts">
import { computed } from 'vue'
import { addressParts } from '@/lib/format'

// A client IP address that wraps only after a colon, so an IPv6 address
// breaks between its groups rather than inside one. <wbr> adds no text, so
// the address copies and reads as one piece.
const props = defineProps<{ value: string }>()
const parts = computed(() => addressParts(props.value))
</script>

<template>
  <template v-for="(part, i) in parts" :key="i">{{ part }}<wbr v-if="i < parts.length - 1" /></template>
</template>
