<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { safeRedirect } from '@/router'
import { useFieldValidation } from '@/lib/fieldValidation'
import { focusFirstInvalid } from '@/lib/formErrors'
import { type Errors, hasErrors, isEmail } from '@/lib/validation'
import AppIcon from '@/components/AppIcon.vue'
import FormField from '@/components/FormField.vue'
import HealthBadge from '@/components/HealthBadge.vue'
import PasswordInput from '@/components/PasswordInput.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import Spinner from '@/components/Spinner.vue'
import ThemeToggle from '@/components/ThemeToggle.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const form = reactive({ email: '', password: '' })
const errors = ref<Errors>({})

function validate(): Errors {
  const e: Errors = {}
  if (!form.email.trim()) e.email = 'is required'
  else if (!isEmail(form.email)) e.email = 'must be a valid email address'
  if (!form.password) e.password = 'is required'
  return e
}
// Checked as the user leaves each field, and both on Sign in.
const checks = useFieldValidation(validate, errors)
const busy = ref(false)
const error = ref<unknown>(null)

const notice = computed(() => {
  switch (auth.logoutReason) {
    case 'expired':
    case 'unauthorized':
      return 'Your session has ended. Sign in again to continue.'
    case 'idle':
      return 'You were signed out after a period of inactivity.'
    case 'manual':
      return 'You have signed out.'
    default:
      return ''
  }
})

const features = [
  { icon: 'shield', title: 'Role-based access', text: 'Staff see only the records and actions their role allows.' },
  { icon: 'lock', title: 'Encrypted at rest', text: 'Names and contact details are stored encrypted.' },
  { icon: 'clock', title: 'Complete audit trail', text: 'Every view and change is recorded with who and when.' },
] as const

async function submit(): Promise<void> {
  errors.value = validate()
  if (hasErrors(errors.value)) {
    await focusFirstInvalid()
    return
  }
  busy.value = true
  error.value = null
  try {
    await auth.login(form.email.trim(), form.password)
    form.password = ''
    await router.replace(safeRedirect(route.query.redirect))
  } catch (err) {
    error.value = err
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="relative flex min-h-screen bg-white dark:bg-slate-950">
    <div class="absolute top-3 right-3 z-10 sm:top-4 sm:right-4"><ThemeToggle /></div>

    <section
      class="relative hidden w-[46%] max-w-2xl flex-col justify-between overflow-hidden bg-linear-to-br from-brand-700 via-brand-800 to-slate-900 p-12 text-white lg:flex"
      aria-hidden="true"
    >
      <!-- Decorative dot grid and rings, drawn inline so nothing loads from the network. -->
      <svg class="absolute inset-0 size-full text-white/[0.07]" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="login-dots" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.25" fill="currentColor" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#login-dots)" />
      </svg>
      <div class="absolute -right-32 -bottom-32 size-[28rem] rounded-full border border-white/10" />
      <div class="absolute -right-16 -bottom-16 size-80 rounded-full border border-white/10" />
      <div class="absolute top-1/4 -right-12 size-48 rounded-full bg-white/5" />

      <div class="relative flex items-center gap-3">
        <div class="flex size-10 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
          <AppIcon name="heart" class="size-6" />
        </div>
        <div>
          <p class="text-lg leading-tight font-semibold">HealthHub</p>
          <p class="text-sm leading-tight text-brand-100/80">Clinical records</p>
        </div>
      </div>

      <div class="relative max-w-md">
        <p class="text-3xl leading-tight font-semibold tracking-tight text-balance">
          Patient records and clinical observations, in one secure place.
        </p>
        <ul class="mt-8 space-y-5">
          <li v-for="f in features" :key="f.title" class="flex gap-3">
            <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
              <AppIcon :name="f.icon" class="size-5" />
            </span>
            <span>
              <span class="block font-medium">{{ f.title }}</span>
              <span class="block text-sm text-brand-100/80">{{ f.text }}</span>
            </span>
          </li>
        </ul>
      </div>

      <div />
    </section>

    <main class="flex flex-1 flex-col items-center justify-center bg-slate-50 px-4 py-12 sm:px-8 dark:bg-slate-950">
      <div class="w-full max-w-sm">
        <div class="mb-8 flex items-center gap-3 lg:hidden">
          <div class="flex size-10 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
            <AppIcon name="heart" class="size-6" />
          </div>
          <div>
            <p class="leading-tight font-semibold text-slate-900 dark:text-white">HealthHub</p>
            <p class="text-muted text-sm leading-tight">Clinical records</p>
          </div>
        </div>

        <div class="card p-6 sm:p-8">
          <h1 id="page-title" tabindex="-1" class="text-xl font-semibold tracking-tight focus:outline-none sm:text-2xl">Sign in to HealthHub</h1>
          <p class="text-muted mt-1 text-sm">Use the account your administrator created for you.</p>

          <p
            v-if="notice && !error"
            role="status"
            class="mt-5 flex gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200"
          >
            <AppIcon name="info" class="mt-px size-4 shrink-0" />
            {{ notice }}
          </p>

          <form class="mt-6 space-y-4" novalidate :aria-busy="busy" @input.capture="checks.onInput" @focusout="checks.onFocusout" @submit.prevent="submit">
            <ProblemAlert :error="error" :title="error ? 'Sign in failed' : undefined" />
            <FormField v-slot="{ attrs }" label="Email" :error="errors.email" field="email" required>
              <input v-bind="attrs" v-model="form.email" type="email" autocomplete="username" class="input" maxlength="254" inputmode="email" />
            </FormField>
            <FormField v-slot="{ attrs }" label="Password" :error="errors.password" field="password" required>
              <PasswordInput v-bind="attrs" v-model="form.password" autocomplete="current-password" maxlength="1024" />
            </FormField>
            <button type="submit" class="btn btn-primary w-full" :disabled="busy">
              <Spinner v-if="busy" />
              {{ busy ? 'Signing in...' : 'Sign in' }}
            </button>
          </form>
        </div>

        <div class="text-muted mt-6 flex flex-col items-center gap-3 text-center text-xs">
          <HealthBadge detailed />
          <p>Authorised staff only. Access is logged.</p>
        </div>
      </div>
    </main>
  </div>
</template>
