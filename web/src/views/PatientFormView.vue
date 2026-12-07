<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { api, ApiError } from '@/api'
import type { Patient } from '@/api/types'
import { ADDRESS_TYPES, ADDRESS_USES, GENDERS, NAME_USES, TELECOM_SYSTEMS, TELECOM_USES } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import { rowKey, useEditableRows } from '@/lib/editableRows'
import { formatName, patientName, sentenceCase } from '@/lib/format'
import {
  emptyAddress,
  emptyPatientForm,
  emptyTelecom,
  formToPatientInput,
  patientToForm,
  validatePatientForm,
  type PatientForm,
} from '@/lib/patientForm'
import { useFieldValidation } from '@/lib/fieldValidation'
import { snapshot, useUnsavedChanges } from '@/lib/unsavedChanges'
import { type Errors, fieldError, hasErrors } from '@/lib/validation'
import AppIcon from '@/components/AppIcon.vue'
import FormField from '@/components/FormField.vue'
import FormSection from '@/components/FormSection.vue'
import PageHeader from '@/components/PageHeader.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import RequiredLegend from '@/components/RequiredLegend.vue'
import Spinner from '@/components/Spinner.vue'

const props = defineProps<{ id?: string }>()
const router = useRouter()
const toast = useToastStore()

const isEdit = computed(() => !!props.id)
const form = ref<PatientForm>(emptyPatientForm())
const original = ref<Patient | null>(null)
const errors = ref<Errors>({})
const loadError = ref<unknown>(null)
const submitError = ref<unknown>(null)
const saving = ref(false)
const loaded = ref(!props.id)
const today = new Date().toISOString().slice(0, 10)
// The form as loaded, to tell whether anything has changed since.
const baseline = ref(snapshot(form.value))
const { allowLeave } = useUnsavedChanges(() => loaded.value && snapshot(form.value) !== baseline.value)

async function load(): Promise<void> {
  const id = props.id
  loadError.value = null
  if (!id) {
    form.value = emptyPatientForm()
    baseline.value = snapshot(form.value)
    loaded.value = true
    return
  }
  loaded.value = false
  try {
    original.value = await api.patients.get(id)
    form.value = patientToForm(original.value)
    baseline.value = snapshot(form.value)
    loaded.value = true
  } catch (err) {
    loadError.value = err
  }
}

watch(() => props.id, load, { immediate: true })

const err = (field: string) => fieldError(errors.value, field)
// Fields are checked as the user leaves them, and all of them on save.
const checks = useFieldValidation(() => validatePatientForm(form.value), errors)

// Adding a contact or address focuses it; removing one moves focus to the
// next row (or Add) and announces it, so keyboard users keep their place.
// The errors of the rows after it move up with them.
const contacts = useEditableRows(
  () => form.value.telecom,
  (_t, i) => `Contact ${i + 1}`,
  (i) => checks.rowRemoved('telecom', i),
)
const addresses = useEditableRows(
  () => form.value.address,
  (_a, i) => `Address ${i + 1}`,
  (i) => checks.rowRemoved('address', i),
)

async function focusFirstError(): Promise<void> {
  await nextTick()
  document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
}

async function submit(): Promise<void> {
  submitError.value = null
  errors.value = validatePatientForm(form.value)
  if (hasErrors(errors.value)) {
    void focusFirstError()
    return
  }
  saving.value = true
  try {
    const input = formToPatientInput(form.value)
    const saved = props.id ? await api.patients.update(props.id, input) : await api.patients.create(input)
    toast.success(props.id ? 'Patient updated.' : 'Patient created.')
    allowLeave()
    await router.push(`/patients/${saved.id}`)
  } catch (e) {
    submitError.value = e
    if (e instanceof ApiError && e.problem.errors?.length) {
      errors.value = e.fieldErrors
      void focusFirstError()
    }
  } finally {
    saving.value = false
  }
}

const cancelTo = computed(() => (props.id ? `/patients/${props.id}` : '/patients'))
</script>

<template>
  <div class="max-w-4xl">
    <RouterLink :to="cancelTo" class="back-link">
      <AppIcon name="arrow-left" class="size-4" /> {{ isEdit ? (original ? patientName(original) : 'Patient') : 'Patients' }}
    </RouterLink>
    <PageHeader
      :title="isEdit ? (original ? `Edit ${patientName(original)}` : 'Edit patient') : 'New patient'"
    />

    <ProblemAlert v-if="loadError" :error="loadError" :retry="load" not-found="Patient not found" />

    <form v-else-if="loaded" class="space-y-6" novalidate :aria-busy="saving" @input.capture="checks.onInput" @focusout="checks.onFocusout" @submit.prevent="submit">
      <ProblemAlert v-if="submitError" :error="submitError" :title="isEdit ? 'Could not save the patient' : 'Could not create the patient'" />
      <RequiredLegend class="-mb-2" />

      <FormSection title="Name" description="The name staff use to find and address the patient.">
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField v-slot="{ attrs }" label="Given names" :error="err('name[0].given')" field="name[0].given" hint="Separate multiple given names with spaces." required>
            <input v-bind="attrs" v-model="form.given" class="input" autocomplete="off" />
          </FormField>
          <FormField v-slot="{ attrs }" label="Family name" :error="err('name[0].family')" field="name[0].family" hint="Used for search, so spell it exactly." required>
            <input v-bind="attrs" v-model="form.family" class="input" maxlength="200" autocomplete="off" />
          </FormField>
          <FormField v-slot="{ attrs }" label="Prefix" :error="err('name[0].prefix')" field="name[0].prefix" hint="For example Dr or Ms.">
            <input v-bind="attrs" v-model="form.prefix" class="input" autocomplete="off" />
          </FormField>
          <FormField v-slot="{ attrs }" label="Suffix" :error="err('name[0].suffix')" field="name[0].suffix">
            <input v-bind="attrs" v-model="form.suffix" class="input" autocomplete="off" />
          </FormField>
          <FormField v-slot="{ attrs }" label="Name use" :error="err('name[0].use')" field="name[0].use">
            <select v-bind="attrs" v-model="form.nameUse" class="input">
              <option value="">Not specified</option>
              <option v-for="u in NAME_USES" :key="u" :value="u">{{ sentenceCase(u) }}</option>
            </select>
          </FormField>
        </div>
        <p v-if="form.otherNames.length" class="text-muted mt-4 text-sm">
          Other recorded names are kept unchanged: {{ form.otherNames.map(formatName).join('; ') }}.
        </p>
      </FormSection>

      <FormSection title="Details">
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <FormField v-slot="{ attrs }" label="Gender" :error="err('gender')" field="gender" required>
            <select v-bind="attrs" v-model="form.gender" class="input">
              <option value="" disabled>Select</option>
              <option v-for="g in GENDERS" :key="g" :value="g">{{ sentenceCase(g) }}</option>
            </select>
          </FormField>
          <FormField v-slot="{ attrs }" label="Birth date" :error="err('birthDate')" field="birthDate">
            <input v-bind="attrs" v-model="form.birthDate" type="date" class="input" :max="today" />
          </FormField>
          <div class="sm:pt-7">
            <label class="choice">
              <input v-model="form.active" type="checkbox" class="checkbox mt-0.5" />
              <span>
                <span class="block text-sm font-medium text-slate-900 dark:text-white">Active record</span>
                <span class="text-muted block text-xs">Whether this record is in active use.</span>
              </span>
            </label>
          </div>
        </div>
      </FormSection>

      <FormSection title="Contact details" description="Phone numbers, email addresses and other ways to reach the patient.">
        <template #actions>
          <button :ref="contacts.setAddButton" type="button" class="btn btn-secondary btn-sm" :disabled="form.telecom.length >= 20" @click="contacts.add(emptyTelecom())">
            <AppIcon name="plus" class="size-4" /> Add contact
          </button>
        </template>
        <p v-if="err('telecom')" class="field-error mt-0 mb-3">Contacts {{ err('telecom') }}</p>
        <p v-if="form.telecom.length === 0" class="text-muted text-sm">No contact details. Use Add contact to record one.</p>
        <fieldset
          v-for="(t, i) in form.telecom"
          :key="rowKey(t)"
          class="grid grid-cols-1 items-start gap-3 border-t border-slate-100 py-4 first-of-type:border-0 first-of-type:pt-0 last-of-type:pb-0 sm:grid-cols-[8rem_5rem_1fr] md:grid-cols-[8rem_1fr_8rem_5rem_auto] dark:border-slate-800"
        >
          <legend class="sr-only">Contact {{ i + 1 }}</legend>
          <FormField :id="contacts.firstId(t)" v-slot="{ attrs }" label="Type" :error="err(`telecom[${i}].system`)" :field="`telecom[${i}].system`" required>
            <select v-bind="attrs" v-model="t.system" class="input">
              <option v-for="s in TELECOM_SYSTEMS" :key="s" :value="s">{{ sentenceCase(s) }}</option>
            </select>
          </FormField>
          <!-- From 640 to 767 pixels, Value takes the rest of the first line and Use, Rank and Remove move to a second, so an email address fits. -->
          <FormField
            v-slot="{ attrs }"
            class="sm:col-span-2 md:col-span-1"
            label="Value"
            :error="err(`telecom[${i}].value`)"
            :field="`telecom[${i}].value`"
            required
          >
            <input v-bind="attrs" v-model="t.value" class="input" maxlength="254" :type="t.system === 'email' ? 'email' : t.system === 'url' ? 'url' : 'text'" />
          </FormField>
          <FormField v-slot="{ attrs }" label="Use" :error="err(`telecom[${i}].use`)" :field="`telecom[${i}].use`">
            <select v-bind="attrs" v-model="t.use" class="input">
              <option value="">Any</option>
              <option v-for="u in TELECOM_USES" :key="u" :value="u">{{ sentenceCase(u) }}</option>
            </select>
          </FormField>
          <FormField v-slot="{ attrs }" label="Rank" :error="err(`telecom[${i}].rank`)" :field="`telecom[${i}].rank`">
            <input v-bind="attrs" v-model="t.rank" class="input" inputmode="numeric" />
          </FormField>
          <!-- Labelled on phones, where it sits under the fields; an icon beside them on wider screens. -->
          <button
            type="button"
            class="btn btn-ghost justify-self-start text-slate-600 hover:text-red-700 max-sm:-ml-3 sm:mt-7 sm:min-w-10 sm:justify-self-end sm:px-0 dark:text-slate-300 dark:hover:text-red-400"
            :aria-label="`Remove contact ${i + 1}`"
            :title="`Remove contact ${i + 1}`"
            @click="contacts.remove(i)"
          >
            <AppIcon name="trash" class="size-4" /><span class="sm:sr-only">Remove contact</span>
          </button>
        </fieldset>
        <p class="sr-only" role="status" aria-live="polite">{{ contacts.announce.value }}</p>
      </FormSection>

      <FormSection title="Addresses">
        <template #actions>
          <button :ref="addresses.setAddButton" type="button" class="btn btn-secondary btn-sm" :disabled="form.address.length >= 10" @click="addresses.add(emptyAddress())">
            <AppIcon name="plus" class="size-4" /> Add address
          </button>
        </template>
        <p v-if="form.address.length === 0" class="text-muted text-sm">No addresses. Use Add address to record one.</p>
        <fieldset
          v-for="(a, i) in form.address"
          :key="rowKey(a)"
          class="border-t border-slate-100 py-4 first-of-type:border-0 first-of-type:pt-0 last-of-type:pb-0 dark:border-slate-800"
        >
          <legend class="sr-only">Address {{ i + 1 }}</legend>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-6">
            <FormField :id="addresses.firstId(a)" v-slot="{ attrs }" label="Use" :error="err(`address[${i}].use`)" :field="`address[${i}].use`" class="sm:col-span-2">
              <select v-bind="attrs" v-model="a.use" class="input">
                <option value="">Any</option>
                <option v-for="u in ADDRESS_USES" :key="u" :value="u">{{ sentenceCase(u) }}</option>
              </select>
            </FormField>
            <FormField v-slot="{ attrs }" label="Type" :error="err(`address[${i}].type`)" :field="`address[${i}].type`" class="sm:col-span-2">
              <select v-bind="attrs" v-model="a.type" class="input">
                <option value="">Any</option>
                <option v-for="t in ADDRESS_TYPES" :key="t" :value="t">{{ sentenceCase(t) }}</option>
              </select>
            </FormField>
            <div class="flex items-end justify-end sm:col-span-2">
              <button
                type="button"
                class="btn btn-ghost btn-sm text-slate-600 hover:text-red-700 dark:text-slate-300 dark:hover:text-red-400"
                :aria-label="`Remove address ${i + 1}`"
                @click="addresses.remove(i)"
              >
                <AppIcon name="trash" class="size-4" /> Remove address
              </button>
            </div>
            <FormField v-slot="{ attrs }" label="Street lines" :error="err(`address[${i}].line`)" :field="`address[${i}].line`" hint="One line per row, up to 5 lines." class="sm:col-span-6">
              <textarea v-bind="attrs" v-model="a.lines" rows="2" class="input" />
            </FormField>
            <FormField v-slot="{ attrs }" label="City" :error="err(`address[${i}].city`)" :field="`address[${i}].city`" class="sm:col-span-2">
              <input v-bind="attrs" v-model="a.city" class="input" maxlength="100" />
            </FormField>
            <FormField v-slot="{ attrs }" label="District" :error="err(`address[${i}].district`)" :field="`address[${i}].district`" class="sm:col-span-2">
              <input v-bind="attrs" v-model="a.district" class="input" maxlength="100" />
            </FormField>
            <FormField v-slot="{ attrs }" label="State" :error="err(`address[${i}].state`)" :field="`address[${i}].state`" class="sm:col-span-2">
              <input v-bind="attrs" v-model="a.state" class="input" maxlength="100" />
            </FormField>
            <FormField v-slot="{ attrs }" label="Postal code" :error="err(`address[${i}].postalCode`)" :field="`address[${i}].postalCode`" class="sm:col-span-2">
              <input v-bind="attrs" v-model="a.postalCode" class="input" maxlength="20" />
            </FormField>
            <FormField v-slot="{ attrs }" label="Country" :error="err(`address[${i}].country`)" :field="`address[${i}].country`" class="sm:col-span-4">
              <input v-bind="attrs" v-model="a.country" class="input" maxlength="100" />
            </FormField>
          </div>
        </fieldset>
        <p class="sr-only" role="status" aria-live="polite">{{ addresses.announce.value }}</p>
      </FormSection>

      <div
        class="sticky bottom-0 z-10 -mx-4 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:bottom-4 sm:mx-0 sm:rounded-xl sm:border sm:shadow-lg dark:border-slate-800 dark:bg-slate-900/95"
        data-toast-avoid
      >
        <div class="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <RouterLink :to="cancelTo" class="btn btn-secondary" :aria-disabled="saving || undefined" :tabindex="saving ? -1 : undefined">Cancel</RouterLink>
          <button type="submit" class="btn btn-primary" :disabled="saving">
            <Spinner v-if="saving" />
            {{ saving ? (isEdit ? 'Saving...' : 'Creating...') : isEdit ? 'Save changes' : 'Create patient' }}
          </button>
        </div>
      </div>
    </form>

    <div v-else class="space-y-6" aria-busy="true" aria-label="Loading patient">
      <div v-for="i in 3" :key="i" class="card space-y-4 p-5">
        <div class="skeleton h-5 w-32" />
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div v-for="j in 4" :key="j" class="space-y-2">
            <div class="skeleton h-3 w-24" />
            <div class="skeleton h-10 w-full" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
