<script setup lang="ts">
import { nextTick, ref, useId } from 'vue'
import { referenceRangeQualifiers } from '@/lib/format'
import { emptyRangeRow, MAX_REFERENCE_RANGES, type RangeRow } from '@/lib/observationForm'
import { rowKey } from '@/lib/rowKeys'
import { type Errors, fieldError } from '@/lib/validation'
import AppIcon from './AppIcon.vue'
import FormField from './FormField.vue'
import FormSection from './FormSection.vue'
import ReferenceRanges from './ReferenceRanges.vue'

// Edits an observation's reference ranges: each range's limits, unit and
// description. Who a stored range applies to (an age band, a sex, a type)
// is shown and kept as recorded.

const rows = defineModel<RangeRow[]>({ required: true })
const props = defineProps<{ errors: Errors; defaultUnit?: string }>()

const uid = useId()
const firstId = (r: RangeRow) => `rr-${uid}-${rowKey(r)}`
const addButton = ref<HTMLButtonElement | null>(null)
const announce = ref('')

const err = (field: string) => fieldError(props.errors, field)

function appliesTo(r: RangeRow): string {
  if (!r.base) return ''
  // The description is edited here, so only the other qualifiers are listed.
  return referenceRangeQualifiers({ ...r.base, text: undefined }).join(', ')
}

async function add(): Promise<void> {
  const row = emptyRangeRow(props.defaultUnit?.trim() ?? '')
  rows.value.push(row)
  await nextTick()
  document.getElementById(firstId(rows.value[rows.value.length - 1]!))?.focus()
}

async function remove(i: number): Promise<void> {
  rows.value.splice(i, 1)
  announce.value = `Reference range ${i + 1} removed.`
  await nextTick()
  // Focus the range that took its place, the one before it, or Add range.
  const next = rows.value[i] ?? rows.value[i - 1]
  const el = next ? document.getElementById(firstId(next)) : null
  ;(el ?? addButton.value)?.focus()
}
</script>

<template>
  <FormSection title="Reference range" description="The expected limits for this result. Leave a limit blank for a range open at that end.">
    <template #actions>
      <button ref="addButton" type="button" class="btn btn-secondary btn-sm" :disabled="rows.length >= MAX_REFERENCE_RANGES" @click="add">
        <AppIcon name="plus" class="size-4" /> Add range
      </button>
    </template>
    <p v-if="errors.referenceRange" class="field-error mt-0 mb-3">Reference ranges {{ errors.referenceRange }}</p>
    <p v-if="rows.length === 0" class="text-muted text-sm">No reference range. Use Add range to record one.</p>
    <p v-else-if="rows.length >= MAX_REFERENCE_RANGES" class="text-muted mb-3 text-xs">{{ MAX_REFERENCE_RANGES }} ranges is the most an observation can have.</p>
    <fieldset
      v-for="(r, i) in rows"
      :key="rowKey(r)"
      class="grid items-start gap-3 border-t border-slate-100 py-4 first-of-type:border-0 first-of-type:pt-0 last-of-type:pb-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)_auto] dark:border-slate-800"
    >
      <legend class="sr-only">Reference range {{ i + 1 }}</legend>
      <div v-if="r.locked" class="text-sm sm:col-span-4">
        <ReferenceRanges :ranges="[r.base!]" />
        <p class="text-muted mt-1 text-xs">These limits use a comparator or two different units, which this form cannot edit. They are kept as recorded.</p>
        <!-- A target for focus after a removal. -->
        <span :id="firstId(r)" tabindex="-1" class="sr-only">Reference range {{ i + 1 }}, kept as recorded</span>
      </div>
      <template v-else>
        <FormField :id="firstId(r)" v-slot="{ attrs }" label="Low limit" :error="err(`referenceRange[${i}].low`)">
          <input v-bind="attrs" v-model="r.low" class="input tabular-nums" inputmode="decimal" autocomplete="off" />
        </FormField>
        <FormField v-slot="{ attrs }" label="High limit" :error="err(`referenceRange[${i}].high`)">
          <input v-bind="attrs" v-model="r.high" class="input tabular-nums" inputmode="decimal" autocomplete="off" />
        </FormField>
        <FormField v-slot="{ attrs }" label="Unit">
          <input v-bind="attrs" v-model="r.unit" class="input" autocomplete="off" />
        </FormField>
        <FormField v-slot="{ attrs }" label="Description">
          <input v-bind="attrs" v-model="r.text" class="input" autocomplete="off" />
        </FormField>
        <p v-if="appliesTo(r)" class="text-muted -mt-1 text-xs sm:order-last sm:col-span-full">{{ appliesTo(r) }}. Kept as recorded.</p>
      </template>
      <!-- Labelled on phones, where it sits under the fields; an icon beside them on wider screens. -->
      <button
        type="button"
        :class="[
          'btn btn-ghost justify-self-start text-slate-600 hover:text-red-700 max-sm:-ml-3 sm:min-w-10 sm:justify-self-end sm:px-0 dark:text-slate-300 dark:hover:text-red-400',
          r.locked ? '' : 'sm:mt-7',
        ]"
        :aria-label="`Remove reference range ${i + 1}`"
        :title="`Remove reference range ${i + 1}`"
        @click="remove(i)"
      >
        <AppIcon name="trash" class="size-4" /><span class="sm:sr-only">Remove reference range</span>
      </button>
    </fieldset>
    <p class="sr-only" role="status" aria-live="polite">{{ announce }}</p>
  </FormSection>
</template>
