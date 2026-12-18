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

/** True for anything JavaScript calls an object, arrays included; `null` is not one. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** The own enumerable properties of an object, an array or a string, as `Object.entries` lists them, and none for any other value. */
export function entriesOf(value: unknown): [string, unknown][] {
  return isRecord(value) || typeof value === 'string' ? Object.entries(value) : []
}

/** A type guard for the names of `object`'s own properties, to keep their type through `Object.keys`. */
export function isKeyOf<T extends object>(object: T): (key: string) => key is Extract<keyof T, string> {
  return (key: string): key is Extract<keyof T, string> => Object.hasOwn(object, key)
}

/** The message of a caught value: an `Error`'s own, a `message` of text on anything else (an error of another realm), or the value as `String` writes it. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  const message = fieldOf(error, 'message')
  return typeof message === 'string' ? message : String(error)
}
