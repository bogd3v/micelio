/**
 * `T` with `undefined` added to the value of each optional field, at any depth, so `field?: T` and `field?: T | undefined` are one type.
 *
 * @remarks
 * It is what zod infers for an interface whose optional fields are `.optional()`, and what `responseSchema` compares through. Required fields and index signatures are left as they are.
 */
export type OptionalMayBeUndefined<T> = T extends object
  ? { [K in keyof T]: Pick<T, K> extends Required<Pick<T, K>> ? OptionalMayBeUndefined<T[K]> : OptionalMayBeUndefined<T[K]> | undefined }
  : T
