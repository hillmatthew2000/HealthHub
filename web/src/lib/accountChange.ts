// The profile marks the sign-in detail the user just changed. The change
// pages note it here before going back to the profile, which takes it once,
// so a reload or a later visit shows nothing.

export type AccountChange = 'email' | 'password'

let last: AccountChange | null = null

export function noteAccountChange(change: AccountChange): void {
  last = change
}

export function takeAccountChange(): AccountChange | null {
  const change = last
  last = null
  return change
}
