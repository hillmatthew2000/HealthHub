<script setup lang="ts">
import { useId } from 'vue'
import type { Role } from '@/api/types'
import { ROLES } from '@/api/types'
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/lib/permissions'
import AppIcon from './AppIcon.vue'

const model = defineModel<Role[]>({ required: true })
defineProps<{ error?: string; hint?: string }>()
const errorId = `roles-error-${useId()}`
const hintId = `roles-hint-${useId()}`

function toggle(r: Role, on: boolean): void {
  model.value = on ? [...new Set([...model.value, r])] : model.value.filter((x) => x !== r)
}
</script>

<template>
  <fieldset :aria-invalid="error ? 'true' : undefined" :aria-describedby="error ? errorId : hint ? hintId : undefined">
    <legend class="label">Roles</legend>
    <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <label v-for="r in ROLES" :key="r" class="choice">
        <input type="checkbox" class="checkbox mt-0.5" :checked="model.includes(r)" @change="toggle(r, ($event.target as HTMLInputElement).checked)" />
        <span>
          <span class="block text-sm font-medium text-slate-900 dark:text-white">{{ ROLE_LABELS[r] }}</span>
          <span class="text-muted block text-xs">{{ ROLE_DESCRIPTIONS[r] }}</span>
        </span>
      </label>
    </div>
    <p v-if="hint && !error" :id="hintId" class="field-hint">{{ hint }}</p>
    <p v-if="error" :id="errorId" class="field-error">
      <AppIcon name="alert" class="mt-px size-3.5 shrink-0" />
      <span>Roles {{ error }}</span>
    </p>
  </fieldset>
</template>
