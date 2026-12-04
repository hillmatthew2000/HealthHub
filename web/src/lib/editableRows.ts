import { nextTick, ref, toRaw, useId, type ComponentPublicInstance } from 'vue'

// Helpers for a form's editable lists (contacts, addresses, reference
// ranges, components): stable row keys, and focus that follows the user
// when a row is added or removed.

const keys = new WeakMap<object, number>()
let next = 0

/**
 * A stable key for a row, so Vue keeps each row's inputs (and focus) with
 * the right row when an earlier one is removed. Keys live outside the rows,
 * so they never reach the API or the unsaved-changes check.
 */
export function rowKey(row: object): number {
  const raw = toRaw(row)
  let k = keys.get(raw)
  if (k === undefined) {
    k = ++next
    keys.set(raw, k)
  }
  return k
}

/**
 * Add and remove for one list. Give each row's first control the id from
 * firstId(row) and bind :ref="setAddButton" on the list's Add button. Adding focuses
 * the new row; removing focuses the row that took its place, else the one
 * before, else Add, and announces the removal through `announce`.
 * onRemoved hears the index of each row removed, so a form can move its
 * row errors up with the rows (useFieldValidation's rowRemoved).
 */
export function useEditableRows<T extends object>(
  rows: () => T[],
  name: (row: T, index: number) => string,
  onRemoved?: (index: number) => void,
) {
  const uid = useId()
  const firstId = (row: T) => `row-${uid}-${rowKey(row)}`
  let addButton: HTMLElement | null = null
  const setAddButton = (el: Element | ComponentPublicInstance | null) => {
    addButton = el instanceof HTMLElement ? el : null
  }
  const announce = ref('')

  async function add(row: T): Promise<void> {
    rows().push(row)
    await nextTick()
    const list = rows()
    document.getElementById(firstId(list[list.length - 1]!))?.focus()
  }

  async function remove(index: number): Promise<void> {
    const list = rows()
    const removed = list[index]
    if (!removed) return
    const label = name(removed, index)
    list.splice(index, 1)
    onRemoved?.(index)
    announce.value = `${label} removed.`
    await nextTick()
    const after = rows()
    const target = after[index] ?? after[index - 1]
    ;((target && document.getElementById(firstId(target))) || addButton)?.focus()
  }

  return { firstId, setAddButton, announce, add, remove }
}
