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
import PageHeader from '@/components/PageHeader.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'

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
    <RouterLink to="/profile" class="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white">
      <AppIcon name="arrow-left" class="size-4" /> Profile
    </RouterLink>
    <PageHeader
      title="Change email"
      description="You sign in with this address. Changing it signs out your other sessions; this one stays signed in."
    />

    <form class="card space-y-4 p-5" novalidate @submit.prevent="submit">
      <ProblemAlert v-if="submitError" :error="submitError" title="Could not change the email address" />
      <p v-if="auth.user" class="text-sm text-slate-600 dark:text-slate-300">
        Current address: <span class="font-medium">{{ auth.user.email }}</span>
      </p>
      <FormField v-slot="{ attrs }" label="New email" :error="fieldError(errors, 'newEmail')" required>
        <input v-bind="attrs" v-model="form.newEmail" type="email" class="input" :maxlength="EMAIL_MAX" autocomplete="email" />
      </FormField>
      <FormField v-slot="{ attrs }" label="Confirm new email" :error="fieldError(errors, 'confirmEmail')" required>
        <input v-bind="attrs" v-model="form.confirmEmail" type="email" class="input" :maxlength="EMAIL_MAX" autocomplete="off" />
      </FormField>
      <FormField v-slot="{ attrs }" label="Current password" :error="fieldError(errors, 'currentPassword')" required>
        <input v-bind="attrs" v-model="form.currentPassword" type="password" class="input" autocomplete="current-password" maxlength="1024" />
      </FormField>
      <div class="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
        <RouterLink to="/profile" class="btn btn-secondary">Cancel</RouterLink>
        <button type="submit" class="btn btn-primary" :disabled="saving">{{ saving ? 'Saving...' : 'Change email' }}</button>
      </div>
    </form>
  </div>
</template>
