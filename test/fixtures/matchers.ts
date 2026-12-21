// The asymmetric matchers of Vitest answer `any`, which the typed rules refuse inside an object a suite builds. These answer `unknown`, which
// `toEqual` and `toMatchObject` accept and which compares exactly as the matcher does.
import { expect } from 'vitest'

/** `expect.anything()`: anything but `null` and `undefined`. */
export function anything(): unknown {
  return expect.anything()
}

/** `expect.stringContaining(text)`. */
export function stringContaining(text: string): unknown {
  return expect.stringContaining(text)
}

/** `expect.stringMatching(pattern)`. */
export function stringMatching(pattern: string | RegExp): unknown {
  return expect.stringMatching(pattern)
}

/** `expect.objectContaining(subset)`. */
export function objectContaining(subset: Record<string, unknown>): unknown {
  return expect.objectContaining(subset)
}
