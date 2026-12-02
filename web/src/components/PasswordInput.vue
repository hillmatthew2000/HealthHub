<script setup lang="ts">
import { ref } from 'vue'
import AppIcon from './AppIcon.vue'

// A password input with a show or hide toggle and a Caps Lock hint. Extra
// attributes (id, autocomplete, aria-*) go to the input, so it works inside
// FormField like a plain input.
defineOptions({ inheritAttrs: false })
const model = defineModel<string>({ required: true })
const visible = ref(false)
const capsLock = ref(false)

function onKey(e: KeyboardEvent): void {
  capsLock.value = typeof e.getModifierState === 'function' && e.getModifierState('CapsLock')
}
</script>

<template>
  <div class="relative">
    <input
      v-bind="$attrs"
      v-model="model"
      :type="visible ? 'text' : 'password'"
      class="input pr-11"
      spellcheck="false"
      autocapitalize="off"
      @keydown="onKey"
      @keyup="onKey"
      @blur="capsLock = false"
    />
    <button
      type="button"
      class="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-slate-500 hover:text-slate-800 focus-visible:-outline-offset-2 dark:text-slate-400 dark:hover:text-white"
      aria-label="Show password"
      :aria-pressed="visible"
      :title="visible ? 'Hide password' : 'Show password'"
      @click="visible = !visible"
    >
      <AppIcon :name="visible ? 'eye-off' : 'eye'" class="size-5" />
    </button>
  </div>
  <p v-if="capsLock" class="field-hint text-amber-700 dark:text-amber-300" role="status">Caps Lock is on.</p>
</template>
