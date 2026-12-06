<script setup lang="ts">
import { computed } from 'vue'
import { formatDateTime, formatRelative } from '@/lib/format'
import { useNow } from '@/lib/now'

// Shows "2 hours ago" with the exact time on hover. The exact time is also
// read out to screen readers, or shown beside it with show-absolute. With
// absolute-from it shows as a muted line under the relative time only from
// that breakpoint, where the column has room for it; screen readers hear it
// once at every width. On paper only the exact time is printed, since a
// relative one goes out of date.
const props = defineProps<{ value: string | undefined; showAbsolute?: boolean; absoluteFrom?: 'lg' | 'xl' }>()
const now = useNow()
const absolute = computed(() => formatDateTime(props.value))
const relative = computed(() => formatRelative(props.value, now.value))
</script>

<template>
  <time v-if="value" :datetime="value" :title="absolute">
    <span class="print:hidden">{{ relative }}</span
    ><span v-if="showAbsolute" class="text-muted block text-xs print:text-sm print:text-current">{{ absolute }}</span
    ><template v-else
      ><span class="sr-only print:hidden">, {{ absolute }}</span><span class="hidden print:inline">{{ absolute }}</span
      ><span
        v-if="absoluteFrom"
        :class="['text-muted hidden text-xs print:hidden', absoluteFrom === 'lg' ? 'lg:block' : 'xl:block']"
        aria-hidden="true"
        data-absolute
        >{{ absolute }}</span
      ></template
    >
  </time>
</template>
