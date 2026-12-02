<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useToastStore } from '@/stores/toast'
import AppIcon from './AppIcon.vue'

// Copies a value such as a record ID. The Clipboard API needs a secure
// context, which a LAN deployment over plain HTTP is not, so this falls back
// to a hidden textarea and execCommand.
const props = defineProps<{ value: string; label: string }>()
const copied = ref(false)
const toast = useToastStore()
let timer: ReturnType<typeof setTimeout> | undefined

function legacyCopy(text: string): boolean {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  ta.remove()
  return ok
}

async function copy(): Promise<void> {
  let ok = false
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(props.value)
      ok = true
    }
  } catch {
    ok = false
  }
  if (!ok) ok = legacyCopy(props.value)
  if (!ok) {
    toast.error('Could not copy. Select the text and copy it instead.')
    return
  }
  copied.value = true
  clearTimeout(timer)
  timer = setTimeout(() => (copied.value = false), 2000)
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <button type="button" class="btn btn-ghost btn-sm btn-icon shrink-0" :aria-label="label" :title="copied ? 'Copied' : label" @click="copy">
    <AppIcon :name="copied ? 'check' : 'copy'" :class="copied ? 'size-4 text-emerald-600 dark:text-emerald-400' : 'size-4'" />
    <span class="sr-only" aria-live="polite">{{ copied ? 'Copied' : '' }}</span>
  </button>
</template>
