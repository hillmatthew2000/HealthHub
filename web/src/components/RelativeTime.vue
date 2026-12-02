<script setup lang="ts">
import { computed } from 'vue'
import { formatDateTime, formatRelative } from '@/lib/format'
import { useNow } from '@/lib/now'

// Shows "2 hours ago" with the exact time on hover. The exact time is also
// read out to screen readers, or shown beside it with show-absolute.
const props = defineProps<{ value: string | undefined; showAbsolute?: boolean }>()
const now = useNow()
const absolute = computed(() => formatDateTime(props.value))
const relative = computed(() => formatRelative(props.value, now.value))
</script>

<template>
  <time v-if="value" :datetime="value" :title="absolute">
    {{ relative }}<span v-if="showAbsolute" class="text-muted block text-xs">{{ absolute }}</span
    ><span v-else class="sr-only">, {{ absolute }}</span>
  </time>
</template>
