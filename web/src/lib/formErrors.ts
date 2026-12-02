import { nextTick, type Ref, watch } from 'vue'
import { ApiError } from '@/api'
import type { Errors } from './validation'

/** Shown on the email field when another account already has the address. */
export const EMAIL_TAKEN = 'is already used by another account'

/**
 * The field errors to show after a failed save: the API's own, and for a
 * taken email address, which the API reports as a 409 conflict with no
 * field, an error on the form's email field so the problem is marked where
 * it can be fixed. Other conflicts, such as removing the last administrator,
 * stay in the summary only.
 */
export function serverFieldErrors(e: unknown, emailField?: string): Errors {
  if (!(e instanceof ApiError)) return {}
  if (e.problem.errors?.length) return e.fieldErrors
  if (emailField && e.status === 409 && /email/i.test(e.problem.detail ?? '')) return { [emailField]: EMAIL_TAKEN }
  return {}
}

/** Moves focus to the first field marked invalid, once Vue has rendered the errors. */
export async function focusFirstInvalid(root: ParentNode = document): Promise<void> {
  await nextTick()
  root.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
}

/**
 * Drops a field's error as soon as its value changes, so a corrected field
 * stops reading as wrong before the next save. Watches each top-level field
 * of the form; call it from a component's setup.
 */
export function clearErrorsOnEdit<T extends object>(form: T, errors: Ref<Errors>): void {
  for (const key of Object.keys(form) as (keyof T & string)[]) {
    watch(
      () => form[key],
      () => {
        if (!errors.value[key]) return
        const next = { ...errors.value }
        delete next[key]
        errors.value = next
      },
    )
  }
}

/**
 * Whether trying a failed request again could help: a network failure, a
 * timeout, rate limiting or a server error. A record that does not exist or
 * a request the API refused fails the same way every time, so pages offer
 * "Try again" only for errors this returns true for.
 */
export function isRetryable(e: unknown): boolean {
  if (!(e instanceof ApiError)) return true
  return e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500
}
