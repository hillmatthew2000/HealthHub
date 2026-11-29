import type { ChangeEmailRequest } from '@/api/types'
import { type Errors, emailProblem, sameEmail } from './validation'

/** The change email form. Field names match the API's so its errors land on the same inputs. */
export interface ChangeEmailForm {
  currentPassword: string
  newEmail: string
  confirmEmail: string
}

export function emptyChangeEmailForm(): ChangeEmailForm {
  return { currentPassword: '', newEmail: '', confirmEmail: '' }
}

/** Client-side checks for the change email form; the API re-checks all of them. */
export function validateChangeEmailForm(form: ChangeEmailForm, currentEmail: string | undefined): Errors {
  const e: Errors = {}
  if (!form.currentPassword) e.currentPassword = 'is required'
  const p = emailProblem(form.newEmail)
  if (p) e.newEmail = p
  else if (currentEmail && sameEmail(form.newEmail, currentEmail)) e.newEmail = 'must differ from the current email address'
  else if (!sameEmail(form.confirmEmail, form.newEmail)) e.confirmEmail = 'does not match the new email address'
  return e
}

export function changeEmailRequest(form: ChangeEmailForm): ChangeEmailRequest {
  return { currentPassword: form.currentPassword, newEmail: form.newEmail.trim() }
}
