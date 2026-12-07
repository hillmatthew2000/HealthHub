<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { noteAccountChange } from '@/lib/accountChange'
import { changeEmailRequest, emptyChangeEmailForm, validateChangeEmailForm } from '@/lib/emailForm'
import { focusFirstInvalid, serverFieldErrors } from '@/lib/formErrors'
import { useFieldValidation } from '@/lib/fieldValidation'
import { type Errors, EMAIL_MAX, emailProblem, fieldError, hasErrors, sameEmail } from '@/lib/validation'
import AppIcon from '@/components/AppIcon.vue'
import FormField from '@/components/FormField.vue'
import PasswordInput from '@/components/PasswordInput.vue'
import PageHeader from '@/components/PageHeader.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import RequiredLegend from '@/components/RequiredLegend.vue'
import Spinner from '@/components/Spinner.vue'

const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const form = reactive(emptyChangeEmailForm())
const errors = ref<Errors>({})
const submitError = ref<unknown>(null)
const saving = ref(false)
// Fields are checked as the user leaves them, and all of them on save.
const checks = useFieldValidation(() => validateChangeEmailForm(form, auth.user?.email), errors, { dependents: { newEmail: ['confirmEmail'] } })

/** The form's names for the API's fields, for the error summary. */
const LABELS = { currentPassword: 'Current password', newEmail: 'New email' }

/** The confirmation matches a valid new address. */
const confirmed = computed(() => !!form.confirmEmail && !emailProblem(form.newEmail) && sameEmail(form.confirmEmail, form.newEmail))

async function submit(): Promise<void> {
  submitError.value = null
  errors.value = validateChangeEmailForm(form, auth.user?.email)
  if (hasErrors(errors.value)) {
    await focusFirstInvalid()
    return
  }
  saving.value = true
  try {
    // The change revokes every existing token, including this one; the
    // response carries the token that keeps this session going.
    auth.applySession(await api.auth.changeEmail(changeEmailRequest(form)))
    Object.assign(form, emptyChangeEmailForm())
    toast.success('Email address changed. Your other sessions have been signed out.')
    noteAccountChange('email')
    await router.push('/profile')
  } catch (e) {
    submitError.value = e
    errors.value = serverFieldErrors(e, 'newEmail')
    void focusFirstInvalid()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="max-w-xl">
    <RouterLink to="/profile" class="back-link"><AppIcon name="arrow-left" class="size-4" /> Profile</RouterLink>
    <PageHeader title="Change email" description="You sign in with this address. Changing it signs out your other sessions; this one stays signed in." />

    <form class="card" novalidate :aria-busy="saving" @input.capture="checks.onInput" @focusout="checks.onFocusout" @submit.prevent="submit">
      <div class="card-body space-y-4">
        <ProblemAlert v-if="submitError" :error="submitError" :labels="LABELS" title="Could not change the email address" />
        <RequiredLegend />
        <div v-if="auth.user" class="rounded-lg bg-slate-50 px-3 py-2.5 text-sm dark:bg-slate-800/40">
          <p class="term">Current address</p>
          <p class="mt-0.5 font-medium break-all text-slate-900 dark:text-white">{{ auth.user.email }}</p>
        </div>
        <FormField v-slot="{ attrs }" label="New email" :error="fieldError(errors, 'newEmail')" field="newEmail" required>
          <input v-bind="attrs" v-model="form.newEmail" type="email" class="input" :maxlength="EMAIL_MAX" autocomplete="email" inputmode="email" />
        </FormField>
        <div>
          <FormField v-slot="{ attrs }" label="Confirm new email" :error="fieldError(errors, 'confirmEmail')" field="confirmEmail" required>
            <input v-bind="attrs" v-model="form.confirmEmail" type="email" class="input" :maxlength="EMAIL_MAX" autocomplete="off" inputmode="email" />
          </FormField>
          <div aria-live="polite">
            <p v-if="confirmed && !fieldError(errors, 'confirmEmail')" class="field-hint flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
              <AppIcon name="check" class="size-3.5" /> Matches the new address.
            </p>
          </div>
        </div>
        <FormField v-slot="{ attrs }" label="Current password" :error="fieldError(errors, 'currentPassword')" field="currentPassword" hint="Confirms it is you making the change." required>
          <PasswordInput v-bind="attrs" v-model="form.currentPassword" autocomplete="current-password" maxlength="1024" />
        </FormField>
        <p class="flex gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-600 dark:bg-slate-800/40 dark:text-slate-300">
          <AppIcon name="info" class="size-4 shrink-0" />
          Sign in with the new address from now on. Your password stays the same.
        </p>
      </div>
      <div class="form-actions border-t border-slate-200 px-5 py-4 dark:border-slate-800">
        <RouterLink to="/profile" class="btn btn-secondary" :aria-disabled="saving || undefined" :tabindex="saving ? -1 : undefined">Cancel</RouterLink>
        <button type="submit" class="btn btn-primary" :disabled="saving">
          <Spinner v-if="saving" />
          {{ saving ? 'Saving...' : 'Change email' }}
        </button>
      </div>
    </form>
  </div>
</template>
