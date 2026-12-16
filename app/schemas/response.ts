import type { z } from 'zod'
import type { OptionalMayBeUndefined } from '~/interfaces/schema'

type Same<A, B> = (<X>() => X extends A ? 1 : 2) extends (<X>() => X extends B ? 1 : 2) ? true : false

/** Resolves to `unknown` when the schema's output type is `T`, once both are read through `OptionalMayBeUndefined`; otherwise to an object no schema satisfies, which makes the call fail to type-check. */
type MustMatch<S extends z.ZodType, T> = Same<OptionalMayBeUndefined<z.output<S>>, OptionalMayBeUndefined<T>> extends true ? unknown : { readonly 'the schema and the interface differ': { schema: z.output<S>, interface: T } }

/**
 * Ties a response schema to the interface that is the source of truth, so either one changing alone fails `npm run typecheck`.
 *
 * @remarks
 * Call it as `responseSchema<Interface>()(z.strictObject({ ... }))`. The schema must produce exactly `Interface` (checked in both directions, optional and nullable fields included), with one difference ignored: `field?: T` and `field?: T | undefined` are read as the same, because zod's `.optional()` produces the second and `exactOptionalPropertyTypes` tells them apart. A required field made optional, or an optional one made required, still fails. It describes what the route sends, and is read by server code and tests only, never by components. Build objects with `z.strictObject`, so parsing rejects an extra key like the published `additionalProperties: false`; a shape that passes Strapi fields through unchanged uses `z.looseObject` on purpose. Give every schema its own `.meta({ id: 'Interface' })` so the OpenAPI document names it under `components.schemas`.
 *
 * @returns A function that takes the schema and returns it unchanged.
 */
export function responseSchema<T>(): <S extends z.ZodType<OptionalMayBeUndefined<T>>>(schema: S & MustMatch<S, T>) => S {
  return schema => schema
}

/**
 * Reads what a schema parsed as its interface `T`, and returns the value itself.
 *
 * @remarks
 * For a schema that `responseSchema` cannot tie, whose output zod types as `field?: T | undefined` where `T` says `field?: T`. The value must fit `T` once its optional fields may be `undefined`; nothing is checked or removed at run time. `T` is always written at the call.
 */
export function asInterface<T = never>(value: OptionalMayBeUndefined<NoInfer<T>>): T
export function asInterface(value: unknown): unknown {
  return value
}
