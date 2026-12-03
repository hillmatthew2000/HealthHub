import type { Ref } from 'vue'
import type { Errors } from './validation'

export interface FieldValidationOptions {
  /**
   * Fields whose result depends on another, by the field they depend on:
   * { password: ['confirm'] } checks Confirm password again when the
   * password changes, so "does not match" goes once they do.
   */
  dependents?: Record<string, string[]>
}

/** The error key of the field an element belongs to, from FormField's data-field. */
function fieldOf(target: EventTarget | null): string | undefined {
  return target instanceof Element ? (target.closest<HTMLElement>('[data-field]')?.dataset.field ?? undefined) : undefined
}

/**
 * Checks a form's fields when the user leaves them and when they submit,
 * never on each keystroke, so nobody is told an address is invalid while
 * still typing it. Pass the form's validator and its errors; bind onInput
 * (in the capture phase, @input.capture, so it sees every input event) and
 * onFocusout on the <form>, and give each FormField its error key as
 * field. A field is checked on leaving only if it was edited, so tabbing
 * through an empty form says nothing. An error goes as soon as the value is
 * fixed, without waiting for the user to leave the field. Submit still
 * validates everything, as before.
 */
export function useFieldValidation(validate: () => Errors, errors: Ref<Errors>, options: FieldValidationOptions = {}) {
  const edited = new Set<string>()

  function set(key: string, message: string | undefined): void {
    if (errors.value[key] === message) return
    const next = { ...errors.value }
    if (message) next[key] = message
    else delete next[key]
    errors.value = next
  }

  function onInput(e: Event): void {
    const key = fieldOf(e.target)
    if (!key) return
    edited.add(key)
    // Heard in the capture phase, before v-model has the new value: check once it does.
    queueMicrotask(() => {
      if (errors.value[key] && !validate()[key]) set(key, undefined)
    })
  }

  function onFocusout(e: FocusEvent): void {
    const key = fieldOf(e.target)
    if (!key || !edited.has(key)) return
    // Moving between parts of one field, such as a password and its Show button, is not leaving it.
    if (fieldOf(e.relatedTarget) === key) return
    edited.delete(key)
    const found = validate()
    set(key, found[key])
    for (const dep of options.dependents?.[key] ?? []) {
      if (errors.value[dep]) set(dep, found[dep])
    }
  }

  return { onInput, onFocusout }
}
