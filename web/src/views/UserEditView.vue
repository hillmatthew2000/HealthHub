<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { api } from '@/api'
import type { Role, UpdateUserRequest, UserInfo } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { userName } from '@/lib/format'
import { focusFirstInvalid, serverFieldErrors } from '@/lib/formErrors'
import { useFieldValidation } from '@/lib/fieldValidation'
import { useUnsavedChanges } from '@/lib/unsavedChanges'
import { type Errors, EMAIL_MAX, emailProblem, fieldError, hasErrors, sameEmail } from '@/lib/validation'
import AppIcon from '@/components/AppIcon.vue'
import FormField from '@/components/FormField.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageHeaderSkeleton from '@/components/PageHeaderSkeleton.vue'
import ProblemAlert from '@/components/ProblemAlert.vue'
import RecordId from '@/components/RecordId.vue'
import RelativeTime from '@/components/RelativeTime.vue'
import RequiredLegend from '@/components/RequiredLegend.vue'
import RolePicker from '@/components/RolePicker.vue'
import Spinner from '@/components/Spinner.vue'
import StatusBadge from '@/components/StatusBadge.vue'

const props = defineProps<{ id: string }>()
const auth = useAuthStore()
const toast = useToastStore()

const user = ref<UserInfo | null>(null)
const roles = ref<Role[]>([])
const active = ref(true)
const email = ref('')
const loadError = ref<unknown>(null)
const submitError = ref<unknown>(null)
const errors = ref<Errors>({})
const saving = ref(false)
// Set once a save goes through, until the form changes again. Saving or
// resetting disables the button that had focus, which would drop focus to
// the page, so focus goes to the saved note, or after Reset to the first
// field, and stays where the user was working.
const saved = ref(false)
const form = ref<HTMLFormElement | null>(null)
const savedNote = ref<HTMLElement | null>(null)

/** The form's names for the API's fields, for the error summary. */
const LABELS = { email: 'Email', roles: 'Roles', active: 'Account active' }

const isSelf = computed(() => user.value?.id === auth.user?.id)
const sameRoles = (a: Role[], b: Role[]) => [...a].sort().join() === [...b].sort().join()
const emailChanged = computed(() => !!user.value && !sameEmail(email.value, user.value.email))
/** A new address worth warning about: changed and well formed. */
const pendingEmail = computed(() => emailChanged.value && !emailProblem(email.value))

/** The address is checked only when it changed: the stored one is the API's to judge. */
function validate(): Errors {
  const p = emailChanged.value ? emailProblem(email.value) : undefined
  return p ? { email: p } : {}
}
// Checked as the user leaves the field, and on save. A corrected address
// stops reading as wrong at once.
const checks = useFieldValidation(validate, errors)
const dirty = computed(
  () => !!user.value && (!sameRoles(roles.value, user.value.roles) || active.value !== user.value.active || emailChanged.value),
)
useUnsavedChanges(() => dirty.value)
watch(dirty, (d) => {
  if (d) saved.value = false
})

function reset(u: UserInfo): void {
  user.value = u
  roles.value = [...u.roles]
  active.value = u.active
  email.value = u.email
  errors.value = {}
}

async function load(): Promise<void> {
  loadError.value = null
  try {
    reset(await api.users.get(props.id))
  } catch (e) {
    loadError.value = e
  }
}

watch(
  () => props.id,
  () => {
    saved.value = false
    void load()
  },
  { immediate: true },
)

/** Undoes the changes and puts focus on the first field, as Reset is now disabled. */
async function discard(): Promise<void> {
  if (!user.value) return
  reset(user.value)
  await nextTick()
  form.value?.querySelector<HTMLElement>('input, select, textarea')?.focus()
}

async function save(): Promise<void> {
  if (!user.value) return
  submitError.value = null
  errors.value = {}
  const body: UpdateUserRequest = {}
  if (!sameRoles(roles.value, user.value.roles)) body.roles = roles.value
  if (active.value !== user.value.active) body.active = active.value
  errors.value = validate()
  if (emailChanged.value && !errors.value.email) body.email = email.value.trim()
  if (hasErrors(errors.value)) {
    await focusFirstInvalid()
    return
  }
  saving.value = true
  try {
    const resp = await api.users.update(user.value.id, body)
    // For the signed-in administrator this switches to the new token when
    // their own email change revoked the old one.
    auth.applyUserUpdate(resp)
    reset(resp.user)
    saved.value = true
    await nextTick()
    savedNote.value?.focus()
    toast.success(
      body.email
        ? isSelf.value
          ? 'User updated. Your other sessions have been signed out.'
          : 'User updated. The new email address signed them out of every session.'
        : 'User updated. Changes apply when the user next signs in or refreshes their session.',
    )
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

    <template v-if="loadError">
      <h1 id="page-title" tabindex="-1" class="sr-only">Edit user</h1>
      <ProblemAlert :error="loadError" :retry="load" not-found="User not found" />
    </template>

    <template v-else-if="user">
      <PageHeader :title="userName(user)" :description="user.email">
        <template #eyebrow>
          <p class="mb-1.5 flex flex-wrap items-center gap-2 text-sm">
            <StatusBadge :tone="user.active ? 'success' : 'neutral'" dot>{{ user.active ? 'Active' : 'Deactivated' }}</StatusBadge>
            <span v-if="isSelf" class="text-muted">Your account</span>
          </p>
        </template>
      </PageHeader>

      <form ref="form" class="card" novalidate :aria-busy="saving" @input.capture="checks.onInput" @focusout="checks.onFocusout" @submit.prevent="save">
        <div class="card-body space-y-5">
          <ProblemAlert v-if="submitError" :error="submitError" :labels="LABELS" title="Could not update the user" />
          <RequiredLegend />
          <div
            v-if="isSelf"
            class="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <AppIcon name="info" class="mt-0.5 size-4 shrink-0" />
            <p>
              This is your own account. Removing your administrator role or deactivating yourself takes effect when your session
              refreshes. The API keeps at least one active administrator. Changing your email address signs out your other sessions;
              this one stays signed in.
            </p>
          </div>

          <div>
            <FormField
              v-slot="{ attrs }"
              label="Email"
              :error="fieldError(errors, 'email')" field="email"
              :hint="isSelf || pendingEmail ? undefined : 'Changing the address signs the user out of every session.'"
              required
            >
              <input v-bind="attrs" v-model="email" type="email" class="input" :maxlength="EMAIL_MAX" autocomplete="off" />
            </FormField>
            <div aria-live="polite">
              <div
                v-if="pendingEmail && !fieldError(errors, 'email')"
                class="mt-2 flex flex-wrap items-start gap-x-3 gap-y-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
              >
                <AppIcon name="info" class="mt-0.5 size-4 shrink-0" />
                <p class="min-w-0 flex-1 basis-56">
                  <template v-if="isSelf">Saving signs out your other sessions. Sign in with the new address from now on.</template>
                  <template v-else>Saving signs {{ userName(user) }} out of every session. They sign in with the new address from then on.</template>
                  <span class="mt-0.5 block text-xs break-all opacity-90">Was {{ user.email }}</span>
                </p>
                <button type="button" class="btn btn-ghost btn-sm -my-1 text-amber-900 dark:text-amber-200" @click="email = user.email">Undo</button>
              </div>
            </div>
          </div>

          <RolePicker v-model="roles" :error="fieldError(errors, 'roles')" field="roles" />

          <label class="choice">
            <input id="user-active" v-model="active" type="checkbox" class="checkbox mt-0.5" />
            <span>
              <span class="block text-sm font-medium text-slate-900 dark:text-white">Account active</span>
              <span class="text-muted block text-xs">Deactivated accounts cannot sign in or refresh their session.</span>
            </span>
          </label>

          <dl class="grid grid-cols-1 gap-4 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-2 dark:bg-slate-800/40">
            <div>
              <dt class="term">Last sign in</dt>
              <dd class="mt-1">
                <RelativeTime v-if="user.lastLoginAt" :value="user.lastLoginAt" show-absolute />
                <span v-else class="text-muted">Never</span>
              </dd>
            </div>
            <div>
              <dt class="term">Created</dt>
              <dd class="mt-1"><RelativeTime :value="user.createdAt" show-absolute /></dd>
            </div>
            <div class="sm:col-span-2">
              <dt class="term">User ID</dt>
              <dd class="mt-1"><RecordId :value="user.id" label="Copy user ID" /></dd>
            </div>
          </dl>
        </div>

        <div class="flex flex-col gap-3 border-t border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <p
            v-if="saved && !dirty"
            ref="savedNote"
            tabindex="-1"
            class="flex items-center gap-1.5 text-sm font-medium text-emerald-700 focus:outline-none dark:text-emerald-400"
            data-saved
          >
            <AppIcon name="check" class="size-4 shrink-0" /> Changes saved.
          </p>
          <p v-else class="text-muted text-xs"><template v-if="dirty">You have unsaved changes.</template></p>
          <div class="form-actions">
            <button type="button" class="btn btn-secondary" :disabled="!dirty || saving" @click="discard">Reset</button>
            <button type="submit" class="btn btn-primary" :disabled="!dirty || saving">
              <Spinner v-if="saving" />
              {{ saving ? 'Saving...' : 'Save changes' }}
            </button>
          </div>
        </div>
      </form>
    </template>

    <div v-else aria-busy="true" aria-label="Loading user">
      <PageHeaderSkeleton eyebrow description />
      <div class="card space-y-5 p-5">
        <div class="space-y-2">
          <div class="skeleton h-3 w-16" />
          <div class="skeleton h-10 w-full" />
        </div>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div v-for="i in 4" :key="i" class="skeleton h-16" />
        </div>
      </div>
    </div>
  </div>
</template>
