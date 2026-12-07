<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { noteAccountChange } from '@/lib/accountChange'
import { focusFirstInvalid, serverFieldErrors } from '@/lib/formErrors'
import { useFieldValidation } from '@/lib/fieldValidation'
import { type Errors, byteLength, charLength, fieldError, hasErrors, passwordProblem, PASSWORD_MAX, PASSWORD_MIN } from '@/lib/validation'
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

const form = reactive({ currentPassword: '', newPassword: '', confirm: '' })
const errors = ref<Errors>({})
const submitError = ref<unknown>(null)
const saving = ref(false)

/** The form's names for the API's fields, for the error summary. */
const LABELS = { currentPassword: 'Current password', newPassword: 'New password' }

const length = computed(() => charLength(form.newPassword))
const meter = computed(() => {
  const n = length.value
  if (!n) return { pct: 0, label: '', cls: '' }
  if (passwordProblem(form.newPassword)) return { pct: Math.min(100, (n / PASSWORD_MIN) * 40), label: 'Too short', cls: 'bg-red-500' }
  const variety = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(form.newPassword)).length
  if (n >= 20 || (n >= 16 && variety >= 3)) return { pct: 100, label: 'Strong', cls: 'bg-emerald-500' }
  if (n >= 14 || variety >= 3) return { pct: 70, label: 'Good', cls: 'bg-brand-500' }
  return { pct: 50, label: 'Fair', cls: 'bg-amber-500' }
})
/** The confirmation matches a new password that is long enough. */
const confirmed = computed(() => !!form.confirm && form.confirm === form.newPassword && !passwordProblem(form.newPassword))

function validate(): Errors {
  const e: Errors = {}
  if (!form.currentPassword) e.currentPassword = 'is required'
  const p = passwordProblem(form.newPassword)
  if (p) e.newPassword = p
  else if (form.newPassword === form.currentPassword) e.newPassword = 'must differ from the current password'
  if (!p && form.confirm !== form.newPassword) e.confirm = 'does not match the new password'
  return e
}
// Fields are checked as the user leaves them, and all of them on save.
const checks = useFieldValidation(validate, errors, { dependents: { newPassword: ['confirm'], currentPassword: ['newPassword'] } })

async function submit(): Promise<void> {
  submitError.value = null
  errors.value = validate()
  if (hasErrors(errors.value)) {
    await focusFirstInvalid()
    return
  }
  saving.value = true
  try {
    // The change revokes every existing token, including this one; the
    // response carries the token that keeps this session going.
    auth.applySession(await api.auth.changePassword({ currentPassword: form.currentPassword, newPassword: form.newPassword }))
    form.currentPassword = form.newPassword = form.confirm = ''
    toast.success('Password changed. Your other sessions have been signed out.')
    noteAccountChange('password')
    await router.push('/profile')
  } catch (e) {
    submitError.value = e
    errors.value = serverFieldErrors(e)
    void focusFirstInvalid()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="max-w-xl">
    <RouterLink to="/profile" class="back-link"><AppIcon name="arrow-left" class="size-4" /> Profile</RouterLink>
    <PageHeader title="Change password" :description="`Choose a new password of ${PASSWORD_MIN} to ${PASSWORD_MAX} characters. A long passphrase works well.`" />

    <form class="card" novalidate :aria-busy="saving" @input.capture="checks.onInput" @focusout="checks.onFocusout" @submit.prevent="submit">
      <div class="card-body space-y-4">
        <ProblemAlert v-if="submitError" :error="submitError" :labels="LABELS" title="Could not change the password" />
        <RequiredLegend />
        <FormField v-slot="{ attrs }" label="Current password" :error="fieldError(errors, 'currentPassword')" field="currentPassword" hint="Confirms it is you making the change." required>
          <PasswordInput v-bind="attrs" v-model="form.currentPassword" autocomplete="current-password" maxlength="1024" />
        </FormField>
        <div>
          <FormField
            v-slot="{ attrs }"
            label="New password"
            :error="fieldError(errors, 'newPassword')" field="newPassword"
            :hint="`${length} of ${PASSWORD_MIN} to ${PASSWORD_MAX} characters${byteLength(form.newPassword) > length ? `, ${byteLength(form.newPassword)} bytes` : ''}.`"
            required
          >
            <PasswordInput v-bind="attrs" v-model="form.newPassword" autocomplete="new-password" />
          </FormField>
          <div v-if="meter.label" class="mt-2 flex items-center gap-3" aria-hidden="true">
            <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div :class="['h-full rounded-full transition-all', meter.cls]" :style="{ width: `${meter.pct}%` }" />
            </div>
            <span class="text-muted w-16 text-right text-xs font-medium">{{ meter.label }}</span>
          </div>
        </div>
        <div>
          <FormField v-slot="{ attrs }" label="Confirm new password" :error="fieldError(errors, 'confirm')" field="confirm" required>
            <PasswordInput v-bind="attrs" v-model="form.confirm" autocomplete="new-password" />
          </FormField>
          <div aria-live="polite">
            <p v-if="confirmed && !fieldError(errors, 'confirm')" class="field-hint flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
              <AppIcon name="check" class="size-3.5" /> Matches the new password.
            </p>
          </div>
        </div>
        <p class="flex gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-600 dark:bg-slate-800/40 dark:text-slate-300">
          <AppIcon name="info" class="size-4 shrink-0" />
          Changing your password signs out your other sessions. This one stays signed in.
        </p>
      </div>
      <div class="form-actions border-t border-slate-200 px-5 py-4 dark:border-slate-800">
        <RouterLink to="/profile" class="btn btn-secondary" :aria-disabled="saving || undefined" :tabindex="saving ? -1 : undefined">Cancel</RouterLink>
        <button type="submit" class="btn btn-primary" :disabled="saving">
          <Spinner v-if="saving" />
          {{ saving ? 'Saving...' : 'Change password' }}
        </button>
      </div>
    </form>
  </div>
</template>
