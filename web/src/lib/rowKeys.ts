import { toRaw } from 'vue'

// Stable keys for rows in an editable list, so Vue keeps each row's inputs
// (and focus) with the right row when an earlier one is removed. Keys live
// outside the rows, so they never reach the API or the unsaved-changes check.

const keys = new WeakMap<object, number>()
let next = 0

export function rowKey(row: object): number {
  const raw = toRaw(row)
  let k = keys.get(raw)
  if (k === undefined) {
    k = ++next
    keys.set(raw, k)
  }
  return k
}
