import { describe, expect, it } from 'vitest'
import { toastLift } from './toastPlacement'

// A toast at the bottom right of a 1366 x 900 window, as on the user edit page.
const stack = { top: 810, bottom: 876, left: 958, right: 1342 }

describe('toastLift', () => {
  it('stays put when nothing is covered', () => {
    expect(toastLift(stack, [], 76)).toBe(0)
    // Beside the toast, or well above it.
    expect(toastLift(stack, [{ top: 810, bottom: 850, left: 300, right: 900 }], 76)).toBe(0)
    expect(toastLift(stack, [{ top: 100, bottom: 140, left: 1000, right: 1300 }], 76)).toBe(0)
    expect(toastLift(null, [{ top: 810, bottom: 850, left: 900, right: 1100 }], 76)).toBe(0)
  })

  it('rises just above the buttons it would cover, with a gap', () => {
    // Reset and Save at the foot of the user edit card.
    expect(toastLift(stack, [{ top: 811, bottom: 851, left: 851, right: 1035 }], 76)).toBe(876 - 811 + 12)
  })

  it('counts buttons just under the toast as covered, to keep the gap', () => {
    expect(toastLift(stack, [{ top: 880, bottom: 900, left: 1000, right: 1100 }], 76)).toBe(876 - 880 + 12)
  })

  it('clears a second box that the first lift lands on', () => {
    const lift = toastLift(
      stack,
      [
        { top: 820, bottom: 860, left: 1000, right: 1100 },
        { top: 700, bottom: 760, left: 1200, right: 1300 },
      ],
      76,
    )
    expect(lift).toBe(876 - 700 + 12)
  })

  it('never goes above the header', () => {
    expect(toastLift(stack, [{ top: 90, bottom: 860, left: 1000, right: 1100 }], 76)).toBe(810 - 76)
  })
})
