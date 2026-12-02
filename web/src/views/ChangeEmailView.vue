<script setup lang="ts">
import { nextTick, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, ApiError } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { changeEmailRequest, emptyChangeEmailForm, validateChangeEmailForm } from '@/lib/emailForm'
import { type Errors, EMAIL_MAX, fieldError, hasErrors } from '@/lib/validation'
import AppIcon from '@/components/AppIcon.vue'
import FormField from '@/components/FormField.vue'
import PasswordInput from '@/components/PasswordInput.vue'
import PageHeader from '@/components/PageHeader.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import Spinner from '@/components/Spinner.vue'

const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const form = reactive(emptyChangeEmailForm())
const errors = ref<Errors>({})
const submitError = ref<unknown>(null)
const saving = ref(false)

async function submit(): Promise<void> {
  submitError.value = null
  errors.value = validateChangeEmailForm(form, auth.user?.email)
  if (hasErrors(errors.value)) {
    await nextTick()
    document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }
  saving.value = true
  try {
    // The change revokes every existing token, including this one; the
    // response carries the token that keeps this session going.
    auth.applySession(await api.auth.changeEmail(changeEmailRequest(form)))
    Object.assign(form, emptyChangeEmailForm())
    toast.success('Email address changed. Your other sessions have been signed out.')
    await router.push('/profile')
  } catch (e) {
    submitError.value = e
    if (e instanceof ApiError && e.problem.errors?.length) errors.value = e.fieldErrors
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="max-w-xl">
    <RouterLink to="/profile" class="back-link"><AppIcon name="arrow-left" class="size-4" /> Profile</RouterLink>
    <PageHeader
      title="Change email"
      description="You sign in with this address. Changing it signs out your other sessions; this one stays signed in."
    />

    <form class="card" novalidate :aria-busy="saving" @submit.prevent="submit">
      <div class="card-body space-y-4">
        <ProblemAlert v-if="submitError" :error="submitError" title="Could not change the email address" />
        <div v-if="auth.user" class="rounded-lg bg-slate-50 px-3 py-2.5 text-sm dark:bg-slate-800/40">
          <p class="term">Current address</p>
          <p class="mt-0.5 font-medium break-all text-slate-900 dark:text-white">{{ auth.user.email }}</p>
        </div>
        <FormField v-slot="{ attrs }" label="New email" :error="fieldError(errors, 'newEmail')" required>
          <input v-bind="attrs" v-model="form.newEmail" type="email" class="input" :maxlength="EMAIL_MAX" autocomplete="email" inputmode="email" />
        </FormField>
        <FormField v-slot="{ attrs }" label="Confirm new email" :error="fieldError(errors, 'confirmEmail')" required>
          <input v-bind="attrs" v-model="form.confirmEmail" type="email" class="input" :maxlength="EMAIL_MAX" autocomplete="off" inputmode="email" />
        </FormField>
        <FormField v-slot="{ attrs }" label="Current password" :error="fieldError(errors, 'currentPassword')" hint="Confirms it is you making the change." required>
          <PasswordInput v-bind="attrs" v-model="form.currentPassword" autocomplete="current-password" maxlength="1024" />
        </FormField>
      </div>
      <div class="form-actions border-t border-slate-200 px-5 py-4 dark:border-slate-800">
        <RouterLink to="/profile" class="btn btn-secondary">Cancel</RouterLink>
        <button type="submit" class="btn btn-primary" :disabled="saving">
          <Spinner v-if="saving" />
          {{ saving ? 'Saving...' : 'Change email' }}
        </button>
      </div>
    </form>
  </div>
</template>
