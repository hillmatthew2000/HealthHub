<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '@/api'
import { focusFirstInvalid, serverFieldErrors } from '@/lib/formErrors'
import type { Role } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import { useUnsavedChanges } from '@/lib/unsavedChanges'
import { useFieldValidation } from '@/lib/fieldValidation'
import { type Errors, charLength, fieldError, hasErrors, isEmail, passwordProblem, PASSWORD_MAX, PASSWORD_MIN } from '@/lib/validation'
import AppIcon from '@/components/AppIcon.vue'
import FormField from '@/components/FormField.vue'
import PasswordInput from '@/components/PasswordInput.vue'
import PageHeader from '@/components/PageHeader.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import RequiredLegend from '@/components/RequiredLegend.vue'
import RolePicker from '@/components/RolePicker.vue'
import Spinner from '@/components/Spinner.vue'

const router = useRouter()
const toast = useToastStore()

const form = reactive({ email: '', firstName: '', lastName: '', password: '', confirm: '', roles: [] as Role[] })
const errors = ref<Errors>({})
const submitError = ref<unknown>(null)
const saving = ref(false)
const { allowLeave } = useUnsavedChanges(
  () => form.roles.length > 0 || [form.email, form.firstName, form.lastName, form.password, form.confirm].some((v) => v.trim() !== ''),
)

function validate(): Errors {
  const e: Errors = {}
  if (!form.email.trim()) e.email = 'is required'
  else if (!isEmail(form.email) || charLength(form.email.trim()) > 254) e.email = 'must be a valid email address'
  for (const k of ['firstName', 'lastName'] as const) {
    if (!form[k].trim()) e[k] = 'is required'
    else if (charLength(form[k]) > 100) e[k] = 'must have at most 100 characters'
  }
  const pw = passwordProblem(form.password)
  if (pw) e.password = pw
  else if (form.confirm !== form.password) e.confirm = 'does not match the password'
  if (form.roles.length > 4) e.roles = 'must have at most 4 items'
  return e
}

const err = (f: string) => fieldError(errors.value, f)
const checks = useFieldValidation(validate, errors, { dependents: { password: ['confirm'] } })
/** The form's names for the API's fields, for the error summary. */
const LABELS = { email: 'Email', firstName: 'First name', lastName: 'Last name', password: 'Initial password', roles: 'Roles' }

async function submit(): Promise<void> {
  submitError.value = null
  errors.value = validate()
  if (hasErrors(errors.value)) {
    await focusFirstInvalid()
    return
  }
  saving.value = true
  try {
    await api.users.create({
      email: form.email.trim(),
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      password: form.password,
      roles: form.roles,
    })
    form.password = form.confirm = ''
    toast.success('User created. Share the initial password with them securely.')
    allowLeave()
    await router.push('/users')
  } catch (e) {
    submitError.value = e
    errors.value = serverFieldErrors(e, 'email')
    void focusFirstInvalid()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="max-w-3xl">
    <RouterLink to="/users" class="back-link"><AppIcon name="arrow-left" class="size-4" /> Users</RouterLink>
    <PageHeader title="New user" description="Create a staff account. The user should change this password after first sign in." />

    <form class="card" novalidate :aria-busy="saving" @input.capture="checks.onInput" @focusout="checks.onFocusout" @submit.prevent="submit">
      <div class="card-body space-y-5">
        <ProblemAlert v-if="submitError" :error="submitError" :labels="LABELS" title="Could not create the user" />
        <RequiredLegend />
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField v-slot="{ attrs }" label="First name" :error="err('firstName')" field="firstName" required>
            <input v-bind="attrs" v-model="form.firstName" class="input" maxlength="100" autocomplete="off" />
          </FormField>
          <FormField v-slot="{ attrs }" label="Last name" :error="err('lastName')" field="lastName" required>
            <input v-bind="attrs" v-model="form.lastName" class="input" maxlength="100" autocomplete="off" />
          </FormField>
          <FormField v-slot="{ attrs }" label="Email" :error="err('email')" field="email" hint="The user signs in with this address." class="sm:col-span-2" required>
            <input v-bind="attrs" v-model="form.email" type="email" class="input" maxlength="254" autocomplete="off" />
          </FormField>
          <FormField v-slot="{ attrs }" label="Initial password" :error="err('password')" field="password" :hint="`${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`" required>
            <PasswordInput v-bind="attrs" v-model="form.password" autocomplete="new-password" />
          </FormField>
          <FormField v-slot="{ attrs }" label="Confirm password" :error="err('confirm')" field="confirm" required>
            <PasswordInput v-bind="attrs" v-model="form.confirm" autocomplete="new-password" />
          </FormField>
        </div>
        <RolePicker v-model="form.roles" :error="err('roles')" field="roles" />
        <p
          v-if="form.roles.length === 0"
          class="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <AppIcon name="info" class="mt-0.5 size-4 shrink-0" />
          An account without roles can sign in but cannot see any records.
        </p>
      </div>
      <div class="form-actions border-t border-slate-200 px-5 py-4 dark:border-slate-800">
        <RouterLink to="/users" class="btn btn-secondary" :aria-disabled="saving || undefined" :tabindex="saving ? -1 : undefined">Cancel</RouterLink>
        <button type="submit" class="btn btn-primary" :disabled="saving">
          <Spinner v-if="saving" />
          {{ saving ? 'Creating...' : 'Create user' }}
        </button>
      </div>
    </form>
  </div>
</template>
