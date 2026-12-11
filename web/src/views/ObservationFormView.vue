<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, ApiError } from '@/api'
import type { Observation, Patient } from '@/api/types'
import { OBSERVATION_STATUSES } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { conceptText, formatDateTime, observationPatientId, observationTitle, observationStatusLabel, observationValue, patientName } from '@/lib/format'
import {
  CATEGORIES,
  COMPARATORS,
  INTERPRETATIONS,
  KEEP_INTERPRETATION,
  emptyObservationForm,
  formToObservationInput,
  observationToForm,
  validateObservationForm,
  type ObservationForm,
} from '@/lib/observationForm'
import { usePatientNames } from '@/lib/patientNames'
import { usePrint } from '@/lib/print'
import { vitalCodeOf, vitalHistoryPath } from '@/lib/vitals'
import { qs } from '@/lib/query'
import { useFieldValidation } from '@/lib/fieldValidation'
import { snapshot, useUnsavedChanges } from '@/lib/unsavedChanges'
import { type Errors, fieldError, hasErrors, isUuid } from '@/lib/validation'
import AppIcon from '@/components/AppIcon.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import FormField from '@/components/FormField.vue'
import FormSection from '@/components/FormSection.vue'
import ObservationComponentsEditor from '@/components/ObservationComponentsEditor.vue'
import ObservationStatus from '@/components/ObservationStatus.vue'
import ObservationSummary from '@/components/ObservationSummary.vue'
import PageHeader from '@/components/PageHeader.vue'
import PatientPicker from '@/components/PatientPicker.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import RecordId from '@/components/RecordId.vue'
import ReferenceRangesEditor from '@/components/ReferenceRangesEditor.vue'
import RequiredLegend from '@/components/RequiredLegend.vue'
import Spinner from '@/components/Spinner.vue'

const props = defineProps<{ id?: string }>()
const auth = useAuthStore()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()

const isEdit = computed(() => !!props.id)
const readOnly = computed(() => (isEdit.value ? !auth.can('observations', 'update') : !auth.can('observations', 'create')))

const form = ref<ObservationForm>(emptyObservationForm())
const original = ref<Observation | null>(null)
// The Unit field's id, so its hint can sit under the Value and Unit row.
const unitId = `f-${useId()}`
const errors = ref<Errors>({})
const loadError = ref<unknown>(null)
const submitError = ref<unknown>(null)
const saving = ref(false)
const loaded = ref(false)

const patients = ref<Patient[]>([])
const patientTotal = ref(0)
const manualPatient = ref(false)

const confirmDelete = ref(false)
const deleting = ref(false)
const deleteError = ref<unknown>(null)

const patientNames = usePatientNames()
const { printing, printedAt, print } = usePrint()

// The form as loaded or last saved, to tell whether anything has changed.
const baseline = ref('')
const dirty = computed(() => loaded.value && !readOnly.value && snapshot(form.value) !== baseline.value)
const { allowLeave } = useUnsavedChanges(() => dirty.value)

async function loadPatients(): Promise<void> {
  if (!auth.can('patients', 'read')) {
    manualPatient.value = true
    return
  }
  try {
    const page = await api.patients.list({ limit: 100, active: true })
    patients.value = page.data
    patientTotal.value = page.total
  } catch {
    manualPatient.value = true
  }
}

async function init(): Promise<void> {
  loaded.value = false
  loadError.value = null
  errors.value = {}
  if (props.id) {
    try {
      original.value = await api.observations.get(props.id)
      form.value = observationToForm(original.value)
    } catch (err) {
      loadError.value = err
      return
    }
  } else {
    original.value = null
    const pre = qs(route.query, 'patient')
    form.value = emptyObservationForm(isUuid(pre) ? pre : '')
  }
  if (readOnly.value) {
    // The read-only view names the patient when the viewer may read patients.
    if (original.value && auth.can('patients', 'read')) patientNames.load([observationPatientId(original.value)])
  } else {
    await loadPatients()
  }
  // Keep a preselected patient selectable even if it is not in the first page.
  const pid = form.value.patientId
  if (pid && !patients.value.some((p) => p.id === pid)) {
    if (auth.can('patients', 'read') && !readOnly.value) {
      try {
        patients.value = [await api.patients.get(pid), ...patients.value]
      } catch {
        manualPatient.value = true
      }
    }
  }
  baseline.value = snapshot(form.value)
  loaded.value = true
}

watch(() => props.id, () => void init(), { immediate: true })

const err = (field: string) => fieldError(errors.value, field)
// Fields are checked as the user leaves them, and all of them on save,
// reference range and component rows included. Some settle another field:
// a description is enough without a code; a range's description or either
// limit settles "low or high is required", and each limit settles "must not
// be lower than the low limit"; a component's name settles its code.
const checks = useFieldValidation(() => validateObservationForm(form.value), errors, { dependents: dependentFields })

function dependentFields(field: string): string[] {
  if (field === 'code.text') return ['code']
  const range = /^referenceRange\[(\d+)\]\./.exec(field)
  if (range) return [`referenceRange[${range[1]}].low`, `referenceRange[${range[1]}].high`]
  const part = /^component\[(\d+)\]\.name$/.exec(field)
  if (part) return [`component[${part[1]}].code`]
  return []
}

async function submit(): Promise<void> {
  submitError.value = null
  errors.value = validateObservationForm(form.value)
  if (hasErrors(errors.value)) {
    await nextTick()
    document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }
  saving.value = true
  try {
    const input = formToObservationInput(form.value, original.value ?? undefined)
    const saved = props.id ? await api.observations.update(props.id, input) : await api.observations.create(input)
    toast.success(props.id ? 'Observation updated.' : 'Observation recorded.')
    if (props.id) {
      original.value = saved
      form.value = observationToForm(saved)
      baseline.value = snapshot(form.value)
    } else {
      allowLeave()
      await router.push(`/observations/${saved.id}`)
    }
  } catch (e) {
    submitError.value = e
    if (e instanceof ApiError && e.problem.errors?.length) errors.value = e.fieldErrors
  } finally {
    saving.value = false
  }
}

async function remove(): Promise<void> {
  if (!props.id) return
  deleting.value = true
  deleteError.value = null
  try {
    await api.observations.remove(props.id)
    toast.success('Observation deleted.')
    allowLeave()
    await router.push('/observations')
  } catch (e) {
    deleteError.value = e
  } finally {
    deleting.value = false
  }
}

const title = computed(() => {
  if (!isEdit.value) return 'New observation'
  if (!original.value) return 'Observation'
  return readOnly.value || printing.value ? observationTitle(original.value) : `Edit ${observationTitle(original.value)}`
})

// Editors print the saved observation as the read-only summary, not the form.
const printPatientName = computed(() => {
  const id = original.value ? observationPatientId(original.value) : undefined
  const p = id ? patients.value.find((x) => x.id === id) : undefined
  return p ? patientName(p) : patientNames.nameOf(id)
})

// While an existing observation loads, the header holds the space of its
// status badge and buttons so the form does not move down when it arrives.
const loadingRecord = computed(() => isEdit.value && !loaded.value && !loadError.value)
const actionPlaceholders = computed(() => [
  ...(auth.can('patients', 'read') ? ['w-24'] : []),
  'w-21 max-sm:hidden',
  ...(auth.can('observations', 'delete') ? ['w-24'] : []),
])

// A new observation started from a patient record goes back to that record,
// named like every other back link, even if another patient is picked.
const fromPatient = computed(() => {
  const id = qs(route.query, 'patient')
  return !isEdit.value && isUuid(id) ? id : ''
})
// A vital sign reading links to that sign's history for the patient.
const historyLink = computed(() => {
  const o = original.value
  const id = o ? observationPatientId(o) : undefined
  const code = o ? vitalCodeOf(o) : undefined
  return id && code && auth.can('patients', 'read') ? vitalHistoryPath(id, { code }) : undefined
})
const backTo = computed(() => (fromPatient.value ? `/patients/${fromPatient.value}` : '/observations'))
const backLabel = computed(() => {
  if (!fromPatient.value) return 'Observations'
  const p = patients.value.find((x) => x.id === fromPatient.value)
  return p ? patientName(p) : 'Patient'
})
</script>

<template>
  <div class="max-w-4xl">
    <RouterLink :to="backTo" class="back-link">
      <AppIcon name="arrow-left" class="size-4" /> {{ backLabel }}
    </RouterLink>
    <p v-if="original" class="mb-4 hidden border-b border-slate-300 pb-2 text-xs print:block">
      HealthHub observation<template v-if="!readOnly">, as last saved</template><template v-if="printedAt">, printed {{ printedAt }}</template>.
      <template v-if="dirty">Unsaved changes are not included. </template>Confidential: contains personal health information.
    </p>
    <PageHeader :title="title" :description="!loadError && readOnly ? 'Read only. Your role can view observations but not change them.' : undefined">
      <template v-if="original || loadingRecord" #eyebrow>
        <div class="mb-1.5 flex h-5 items-center">
          <ObservationStatus v-if="original" :status="original.status" />
          <span v-else class="skeleton h-5 w-16 rounded-full" aria-hidden="true" />
        </div>
      </template>
      <template #actions>
        <template v-if="loadingRecord">
          <div v-for="(w, i) in actionPlaceholders" :key="i" :class="['skeleton h-10 rounded-lg', w]" aria-hidden="true" />
        </template>
        <RouterLink v-if="original && form.patientId && auth.can('patients', 'read')" :to="`/patients/${form.patientId}`" class="btn btn-secondary">
          <AppIcon name="user" class="size-4" /> Patient
        </RouterLink>
        <RouterLink v-if="historyLink" :to="historyLink" class="btn btn-secondary" data-history-link>
          <AppIcon name="heart" class="size-4" /> History<span class="sr-only">{{ ` of ${observationTitle(original!)}` }}</span>
        </RouterLink>
        <button v-if="original" type="button" class="btn btn-secondary max-sm:hidden" @click="print">
          <AppIcon name="printer" class="size-4" /> Print
        </button>
        <button v-if="original && auth.can('observations', 'delete')" type="button" class="btn btn-danger-soft" @click="confirmDelete = true">
          <AppIcon name="trash" class="size-4" /> Delete
        </button>
      </template>
    </PageHeader>

    <ProblemAlert v-if="loadError" :error="loadError" :retry="init" not-found="Observation not found" />

    <ObservationSummary
      v-else-if="loaded && readOnly && original"
      :observation="original"
      :patient-name="patientNames.nameOf(observationPatientId(original))"
      :can-open-patient="auth.can('patients', 'read')"
    />

    <form v-else-if="loaded" class="space-y-6 print:hidden" novalidate :aria-busy="saving" @input.capture="checks.onInput" @focusout="checks.onFocusout" @submit.prevent="submit">
      <ProblemAlert v-if="submitError" :error="submitError" title="Could not save the observation" />
      <RequiredLegend v-if="!readOnly" class="mb-4" />

      <fieldset :disabled="readOnly" class="min-w-0 space-y-6">
        <FormSection title="What was observed" description="A code, a description, or both.">
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-6">
            <FormField v-slot="{ attrs }" label="Code system" class="sm:col-span-3" hint="Usually http://loinc.org for LOINC codes.">
              <input v-bind="attrs" v-model="form.codeSystem" class="input" />
            </FormField>
            <FormField v-slot="{ attrs }" label="Code" :error="err('code')" field="code" class="sm:col-span-3" hint="Code or description is required.">
              <input v-bind="attrs" v-model="form.code" class="input font-mono" placeholder="8867-4" />
            </FormField>
            <FormField v-slot="{ attrs }" label="Display name" class="sm:col-span-3">
              <input v-bind="attrs" v-model="form.codeDisplay" class="input" placeholder="Heart rate" />
            </FormField>
            <FormField v-slot="{ attrs }" label="Description" :error="err('code.text')" field="code.text" class="sm:col-span-3">
              <input v-bind="attrs" v-model="form.codeText" class="input" maxlength="1000" />
            </FormField>
            <FormField v-slot="{ attrs }" label="Category" :error="err('category')" field="category" class="sm:col-span-2">
              <select v-bind="attrs" v-model="form.category" class="input">
                <option value="">None</option>
                <option v-for="c in CATEGORIES" :key="c.code" :value="c.code">{{ c.display }}</option>
              </select>
            </FormField>
            <FormField v-slot="{ attrs }" label="Status" :error="err('status')" field="status" class="sm:col-span-2" required>
              <select v-bind="attrs" v-model="form.status" class="input">
                <option v-for="s in OBSERVATION_STATUSES" :key="s" :value="s">{{ observationStatusLabel(s) }}</option>
              </select>
            </FormField>
            <FormField v-slot="{ attrs }" label="Effective" :error="err('effectiveDateTime')" field="effectiveDateTime" class="sm:col-span-2" required>
              <input v-bind="attrs" v-model="form.effective" type="datetime-local" class="input" />
            </FormField>
          </div>
        </FormSection>

        <FormSection title="Patient">
          <FormField
            v-if="!manualPatient && !readOnly"
            v-slot="{ attrs }"
            label="Patient"
            :error="err('subject.reference')" field="subject.reference"
            :hint="`Type to filter the ${patients.length} most recent active patients${patientTotal > patients.length ? ', or search everyone by exact family name, phone number, email or birth date (YYYY-MM-DD)' : ''}.`"
            required
          >
            <PatientPicker
              :id="attrs.id"
              v-model="form.patientId"
              :patients="patients"
              :invalid="!!attrs['aria-invalid']"
              :describedby="attrs['aria-describedby']"
            />
          </FormField>
          <FormField v-else v-slot="{ attrs }" label="Patient ID" :error="err('subject.reference')" field="subject.reference" hint="The patient's UUID, shown on their record." required>
            <input v-bind="attrs" v-model="form.patientId" class="input font-mono" />
          </FormField>
          <p v-if="!readOnly" class="text-muted mt-2 flex flex-wrap items-center gap-x-2 text-xs">
            <button type="button" class="link min-h-8" @click="manualPatient = !manualPatient">
              {{ manualPatient ? 'Choose from the list instead' : 'Enter a patient ID instead' }}
            </button>
          </p>
        </FormSection>

        <FormSection title="Result">
          <div class="@container grid grid-cols-1 gap-4 sm:grid-cols-6">
            <FormField v-slot="{ attrs }" label="Value type" class="sm:col-span-2">
              <select v-bind="attrs" v-model="form.valueType" class="input">
                <option value="quantity">Quantity</option>
                <option value="string">Text</option>
                <option value="integer">Whole number</option>
                <option value="boolean">Yes or no</option>
                <option value="none">No value</option>
                <option v-if="form.valueType === 'other'" value="other">Keep existing value</option>
              </select>
            </FormField>
            <!-- Comparator, value and unit read as one quantity, so on phones
                 they share a row where the card has room (a container query
                 at 16rem, which a 360 pixel screen gives) and stack below
                 that, as component rows do. The unit hint runs under the row
                 rather than wrapping in the narrow Unit column. From 640 to
                 767 pixels a sixth of the card left Comparator and Value
                 narrower than on a phone, so the row keeps those phone
                 columns in its four sixths. From md up a subgrid keeps their
                 places in the six columns, with the hint under Unit. -->
            <div
              v-if="form.valueType === 'quantity'"
              class="grid grid-cols-1 gap-4 max-sm:@min-[16rem]:grid-cols-[5.5rem_minmax(0,1fr)_minmax(0,1fr)] sm:col-span-4 sm:max-md:grid-cols-[5.5rem_minmax(0,1fr)_minmax(0,1fr)] md:grid-cols-subgrid"
              data-quantity-row
            >
              <FormField v-slot="{ attrs }" label="Comparator" class="sm:col-span-1">
                <select v-bind="attrs" v-model="form.quantityComparator" class="input">
                  <option value="">=</option>
                  <option v-for="c in COMPARATORS" :key="c" :value="c">{{ c }}</option>
                </select>
              </FormField>
              <FormField v-slot="{ attrs }" label="Value" :error="err('valueQuantity')" field="valueQuantity" class="sm:col-span-1" required>
                <input v-bind="attrs" v-model="form.quantityValue" class="input tabular-nums" inputmode="decimal" />
              </FormField>
              <FormField :id="unitId" v-slot="{ attrs }" label="Unit" class="md:col-span-2">
                <input v-bind="attrs" v-model="form.quantityUnit" class="input" :aria-describedby="`${unitId}-hint`" />
              </FormField>
              <p :id="`${unitId}-hint`" class="field-hint -mt-2.5 max-sm:@min-[16rem]:col-span-3 sm:max-md:col-span-3 md:col-span-2 md:col-start-3">A UCUM unit, such as mmol/L.</p>
            </div>
            <FormField v-else-if="form.valueType === 'string'" v-slot="{ attrs }" label="Value" :error="err('valueString')" field="valueString" class="sm:col-span-4" required>
              <input v-bind="attrs" v-model="form.valueString" class="input" maxlength="10000" />
            </FormField>
            <FormField v-else-if="form.valueType === 'integer'" v-slot="{ attrs }" label="Value" :error="err('valueInteger')" field="valueInteger" class="sm:col-span-2" required>
              <input v-bind="attrs" v-model="form.valueInteger" class="input tabular-nums" inputmode="numeric" />
            </FormField>
            <FormField v-else-if="form.valueType === 'boolean'" v-slot="{ attrs }" label="Value" class="sm:col-span-2">
              <select v-bind="attrs" v-model="form.valueBoolean" class="input">
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            </FormField>
            <p v-else-if="form.valueType === 'other'" class="text-muted text-sm sm:col-span-4 sm:self-end">
              <template v-if="original && observationValue(original)">
                The current value, <span class="font-mono text-slate-900 dark:text-white">{{ observationValue(original) }}</span>, is a type this form cannot edit. It is kept unchanged.
              </template>
              <template v-else>This observation has a value type the editor does not support. It is kept unchanged.</template>
            </p>
            <FormField v-slot="{ attrs }" label="Interpretation" class="sm:col-span-2">
              <select v-bind="attrs" v-model="form.interpretation" class="input">
                <option value="">None</option>
                <option v-for="i in INTERPRETATIONS" :key="i.code" :value="i.code">{{ i.display }} ({{ i.code }})</option>
                <option v-if="form.interpretation === KEEP_INTERPRETATION" :value="KEEP_INTERPRETATION">
                  Keep {{ conceptText(original?.interpretation?.[0]) || 'existing' }}
                </option>
              </select>
            </FormField>
            <FormField v-slot="{ attrs }" label="Note" :error="err('note')" field="note" class="sm:col-span-6">
              <textarea v-bind="attrs" v-model="form.note" rows="3" class="input" />
            </FormField>
          </div>
        </FormSection>

        <ReferenceRangesEditor
          v-model="form.referenceRange"
          :errors="errors"
          :default-unit="form.valueType === 'quantity' ? form.quantityUnit : ''"
          @removed="(i) => checks.rowRemoved('referenceRange', i)"
        />
        <ObservationComponentsEditor v-model="form.component" :errors="errors" @removed="(i) => checks.rowRemoved('component', i)" />
      </fieldset>

      <!-- The observation ID as the same chip as on the record pages: on
           one line, ending in an ellipsis where there is no room for it. -->
      <div v-if="original" class="text-muted flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" data-observation-footer>
        <span>Recorded {{ formatDateTime(original.createdAt) }}, last updated {{ formatDateTime(original.updatedAt) }}.</span>
        <span class="flex max-w-full min-w-0 items-center gap-1.5">
          <span class="shrink-0">Observation ID</span>
          <RecordId :value="original.id" label="Copy observation ID" />
        </span>
      </div>

      <div
        v-if="!readOnly"
        class="sticky bottom-0 z-10 -mx-4 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:bottom-4 sm:mx-0 sm:rounded-xl sm:border sm:shadow-lg dark:border-slate-800 dark:bg-slate-900/95"
        data-toast-avoid
      >
        <div class="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <RouterLink :to="backTo" class="btn btn-secondary" :aria-disabled="saving || undefined" :tabindex="saving ? -1 : undefined">Cancel</RouterLink>
          <button type="submit" class="btn btn-primary" :disabled="saving">
            <Spinner v-if="saving" />
            {{ saving ? 'Saving...' : isEdit ? 'Save changes' : 'Record observation' }}
          </button>
        </div>
      </div>
    </form>

    <div v-if="loaded && !loadError && !readOnly && original" class="hidden print:block">
      <ObservationSummary :observation="original" :patient-name="printPatientName" />
    </div>

    <div v-if="!loaded && !loadError" class="space-y-6" aria-busy="true" aria-label="Loading observation">
      <div v-for="i in 3" :key="i" class="card space-y-4 p-5">
        <div class="skeleton h-5 w-40" />
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div v-for="j in 3" :key="j" class="space-y-2">
            <div class="skeleton h-3 w-24" />
            <div class="skeleton h-10 w-full" />
          </div>
        </div>
      </div>
    </div>

    <ConfirmDialog
      :open="confirmDelete"
      title="Delete observation?"
      confirm-label="Delete observation"
      busy-label="Deleting..."
      danger
      :busy="deleting"
      :error="deleteError"
      @cancel="(confirmDelete = false), (deleteError = null)"
      @confirm="remove"
    >
      This permanently deletes the observation. This cannot be undone.
    </ConfirmDialog>
  </div>
</template>
