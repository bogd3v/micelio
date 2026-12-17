// Reading what arrives as `any` or `unknown` (parsed JSON, a caught value) without saying what shape it has.

/**
 * The value under `key` of anything, unread until the caller checks it.
 *
 * @remarks
 * `null`, `undefined` and a primitive without the key give `undefined`: it never throws for the value it is given.
 */
export function fieldOf(value: unknown, key: string): unknown {
  return Reflect.get(Object(value), key)
}

/** The message of a caught value: an `Error`'s own, or anything else as `String` writes it. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
