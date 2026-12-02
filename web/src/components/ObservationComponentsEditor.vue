<script setup lang="ts">
import { nextTick, ref, useId } from 'vue'
import { conceptText, formatValue, referenceRangeText } from '@/lib/format'
import {
  COMPARATORS,
  INTERPRETATIONS,
  KEEP_INTERPRETATION,
  MAX_COMPONENTS,
  emptyComponentRow,
  type ComponentRow,
} from '@/lib/observationForm'
import { rowKey } from '@/lib/rowKeys'
import { type Errors, fieldError } from '@/lib/validation'
import AppIcon from './AppIcon.vue'
import FormField from './FormField.vue'
import FormSection from './FormSection.vue'

// Edits the parts of a multi-part observation, such as the systolic and
// diastolic readings of a blood pressure: each part's code, value and
// interpretation. A part's own reference ranges are kept as recorded.

const rows = defineModel<ComponentRow[]>({ required: true })
const props = defineProps<{ errors: Errors }>()

const uid = useId()
const firstId = (r: ComponentRow) => `oc-${uid}-${rowKey(r)}`
const addButton = ref<HTMLButtonElement | null>(null)
const announce = ref('')

const err = (field: string) => fieldError(props.errors, field)

function heading(r: ComponentRow, i: number): string {
  return r.name.trim() || r.code.trim() || `Component ${i + 1}`
}

/** A sentence on the component's own reference ranges, which are kept as recorded. */
function keptRanges(r: ComponentRow): string {
  const texts = (r.base?.referenceRange ?? []).map(referenceRangeText).filter(Boolean)
  if (!texts.length) return ''
  const list = texts.map((t) => t.charAt(0).toLowerCase() + t.slice(1)).join('; ')
  return texts.length === 1 ? `Its reference range, ${list}, is kept as recorded.` : `Its reference ranges, ${list}, are kept as recorded.`
}

async function add(): Promise<void> {
  rows.value.push(emptyComponentRow())
  await nextTick()
  document.getElementById(firstId(rows.value[rows.value.length - 1]!))?.focus()
}

async function remove(i: number): Promise<void> {
  const name = heading(rows.value[i]!, i)
  rows.value.splice(i, 1)
  announce.value = `${name} removed.`
  await nextTick()
  // Focus the component that took its place, the one before it, or Add component.
  const next = rows.value[i] ?? rows.value[i - 1]
  const el = next ? document.getElementById(firstId(next)) : null
  ;(el ?? addButton.value)?.focus()
}
</script>

<template>
  <FormSection title="Components" description="Parts of a multi-part result, such as the systolic and diastolic readings of a blood pressure.">
    <template #actions>
      <button ref="addButton" type="button" class="btn btn-secondary btn-sm" :disabled="rows.length >= MAX_COMPONENTS" @click="add">
        <AppIcon name="plus" class="size-4" /> Add component
      </button>
    </template>
    <p v-if="errors.component" class="field-error mt-0 mb-3">Components {{ errors.component }}</p>
    <p v-if="rows.length === 0" class="text-muted text-sm">No components. Use Add component for a result with several parts.</p>
    <p v-else-if="rows.length >= MAX_COMPONENTS" class="text-muted mb-3 text-xs">{{ MAX_COMPONENTS }} components is the most an observation can have.</p>
    <fieldset
      v-for="(r, i) in rows"
      :key="rowKey(r)"
      class="min-w-0 border-t border-slate-100 py-4 first-of-type:border-0 first-of-type:pt-0 last-of-type:pb-0 dark:border-slate-800"
    >
      <legend class="sr-only">Component {{ i + 1 }}</legend>
      <div class="mb-3 flex items-center justify-between gap-3">
        <p class="min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-white" aria-hidden="true">{{ heading(r, i) }}</p>
        <button
          type="button"
          class="btn btn-ghost btn-sm shrink-0 text-slate-600 hover:text-red-700 dark:text-slate-300 dark:hover:text-red-400"
          :aria-label="`Remove component ${i + 1}, ${heading(r, i)}`"
          @click="remove(i)"
        >
          <AppIcon name="trash" class="size-4" /> Remove
        </button>
      </div>
      <div class="grid gap-3 sm:grid-cols-6">
        <FormField :id="firstId(r)" v-slot="{ attrs }" label="Name" class="sm:col-span-3">
          <input v-bind="attrs" v-model="r.name" class="input" autocomplete="off" placeholder="Systolic blood pressure" />
        </FormField>
        <FormField v-slot="{ attrs }" label="Code" :error="err(`component[${i}].code`)" class="sm:col-span-1">
          <input v-bind="attrs" v-model="r.code" class="input font-mono" autocomplete="off" placeholder="8480-6" />
        </FormField>
        <FormField v-slot="{ attrs }" label="Code system" class="sm:col-span-2">
          <input v-bind="attrs" v-model="r.codeSystem" class="input" autocomplete="off" />
        </FormField>

        <FormField v-slot="{ attrs }" label="Value type" class="sm:col-span-2">
          <select v-bind="attrs" v-model="r.valueType" class="input">
            <option value="quantity">Quantity</option>
            <option value="string">Text</option>
            <option value="integer">Whole number</option>
            <option value="boolean">Yes or no</option>
            <option value="none">No value</option>
            <option v-if="r.valueType === 'other'" value="other">Keep existing value</option>
          </select>
        </FormField>
        <template v-if="r.valueType === 'quantity'">
          <FormField v-slot="{ attrs }" label="Comparator" class="sm:col-span-1">
            <select v-bind="attrs" v-model="r.quantityComparator" class="input">
              <option value="">=</option>
              <option v-for="c in COMPARATORS" :key="c" :value="c">{{ c }}</option>
            </select>
          </FormField>
          <FormField v-slot="{ attrs }" label="Value" :error="err(`component[${i}].valueQuantity`)" class="sm:col-span-1" required>
            <input v-bind="attrs" v-model="r.quantityValue" class="input tabular-nums" inputmode="decimal" autocomplete="off" />
          </FormField>
          <FormField v-slot="{ attrs }" label="Unit" class="sm:col-span-2">
            <input v-bind="attrs" v-model="r.quantityUnit" class="input" autocomplete="off" />
          </FormField>
        </template>
        <FormField v-else-if="r.valueType === 'string'" v-slot="{ attrs }" label="Value" :error="err(`component[${i}].valueString`)" class="sm:col-span-4" required>
          <input v-bind="attrs" v-model="r.valueString" class="input" maxlength="10000" autocomplete="off" />
        </FormField>
        <FormField v-else-if="r.valueType === 'integer'" v-slot="{ attrs }" label="Value" :error="err(`component[${i}].valueInteger`)" class="sm:col-span-2" required>
          <input v-bind="attrs" v-model="r.valueInteger" class="input tabular-nums" inputmode="numeric" autocomplete="off" />
        </FormField>
        <FormField v-else-if="r.valueType === 'boolean'" v-slot="{ attrs }" label="Value" class="sm:col-span-2">
          <select v-bind="attrs" v-model="r.valueBoolean" class="input">
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        </FormField>
        <p v-else-if="r.valueType === 'other'" class="text-muted text-sm sm:col-span-4 sm:self-end">
          <template v-if="r.base && formatValue(r.base)">
            The current value, <span class="font-mono text-slate-900 dark:text-white">{{ formatValue(r.base) }}</span>, is a type this form cannot edit. It is kept unchanged.
          </template>
          <template v-else>This value is a type this form cannot edit. It is kept unchanged.</template>
        </p>

        <FormField v-slot="{ attrs }" label="Interpretation" class="sm:col-span-2">
          <select v-bind="attrs" v-model="r.interpretation" class="input">
            <option value="">None</option>
            <option v-for="o in INTERPRETATIONS" :key="o.code" :value="o.code">{{ o.display }} ({{ o.code }})</option>
            <option v-if="r.interpretation === KEEP_INTERPRETATION" :value="KEEP_INTERPRETATION">
              Keep {{ conceptText(r.base?.interpretation?.[0]) || 'existing' }}
            </option>
          </select>
        </FormField>
        <p v-if="keptRanges(r)" class="text-muted text-xs sm:col-span-4 sm:self-end sm:pb-3">
          {{ keptRanges(r) }}
        </p>
      </div>
    </fieldset>
    <p class="sr-only" role="status" aria-live="polite">{{ announce }}</p>
  </FormSection>
</template>
