<script setup lang="ts" generic="T extends string">
// A short row of choices drawn as one control, such as the time range of a
// chart. Each choice is a native radio button, so Tab reaches the group
// once, the arrow keys move between choices, and a screen reader hears the
// group's name (the legend) and which choice is on.
defineProps<{
  legend: string
  name: string
  options: readonly { value: T; label: string }[]
}>()
const model = defineModel<T>({ required: true })
</script>

<template>
  <fieldset class="segmented" data-segmented>
    <legend class="sr-only">{{ legend }}</legend>
    <div class="segmented-row">
      <label v-for="o in options" :key="o.value" class="segment">
        <input v-model="model" type="radio" class="sr-only" :name="name" :value="o.value" />
        <span>{{ o.label }}</span>
      </label>
    </div>
  </fieldset>
</template>
