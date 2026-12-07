<script setup lang="ts">
import { computed, useId } from 'vue'
import AppIcon from './AppIcon.vue'

// Labels a control and wires up its hint and error for assistive tech. The
// default slot receives the attributes to bind onto the control. Pass field,
// the key of its error, for useFieldValidation to check it on leaving.
const props = defineProps<{ label: string; error?: string; hint?: string; required?: boolean; id?: string; field?: string }>()

const autoId = useId()
const controlId = computed(() => props.id ?? `f-${autoId}`)
const hintId = computed(() => `${controlId.value}-hint`)
const errorId = computed(() => `${controlId.value}-error`)
// The error takes the hint's place, so the control is described by whichever
// one shows: never by an ID that is not in the page.
const describedBy = computed(() => (props.error ? errorId.value : props.hint ? hintId.value : undefined))
const attrs = computed(() => ({
  id: controlId.value,
  'aria-invalid': props.error ? (true as const) : undefined,
  'aria-describedby': describedBy.value,
  'aria-required': props.required ? (true as const) : undefined,
}))
</script>

<template>
  <div :data-field="field">
    <label :for="controlId" class="label">
      {{ label }}<span v-if="required" class="text-red-600 dark:text-red-400" aria-hidden="true"> *</span>
    </label>
    <slot :attrs="attrs" />
    <p v-if="hint && !error" :id="hintId" class="field-hint">{{ hint }}</p>
    <p v-if="error" :id="errorId" class="field-error">
      <AppIcon name="alert" class="mt-px size-3.5 shrink-0" />
      <span>{{ label }} {{ error }}</span>
    </p>
  </div>
</template>
