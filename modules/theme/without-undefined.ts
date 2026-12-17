// The theme modules' own copy of `withoutUndefined` of `app/helpers/site.ts`. The compiler may import only the folders its build id hashes (`CORE_SOURCE_DIRS`), which `site.ts` leaves; and the helper stays in `site.ts` for the pages, where a file of its own becomes one more client chunk.

/** `T` with each key that may hold `undefined` made optional, and `undefined` taken out of its value. */
type WithoutUndefined<T> = {
  [K in keyof T as undefined extends T[K] ? never : K]: T[K]
} & {
  [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<T[K], undefined>
}

/**
 * A shallow copy of `value` without the keys that hold `undefined`, for an optional key that is left out when it has no value (`exactOptionalPropertyTypes`).
 *
 * @remarks
 * `null`, `false`, `0` and `''` are values and stay. The other keys keep their order. For `modules/theme/` only; the app and the server use the one of `app/helpers/site.ts`.
 */
export function withoutUndefined<T extends object>(value: T): WithoutUndefined<T>
export function withoutUndefined(value: object): object {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined))
}
