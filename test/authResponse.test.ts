import { describe, expect, it } from 'vitest'
import { toPublicUser } from '~/helpers/auth'
import { authUserResponseSchema, okResponseSchema } from '~/schemas/auth'
import { responseSchema } from '~/schemas/response'
import { z } from 'zod'
import type { Comment } from '~/interfaces/comment'

describe('auth response schemas', () => {
  it('accept what the routes send', () => {
    expect(okResponseSchema.parse({ ok: true })).toEqual({ ok: true })
    expect(authUserResponseSchema.parse({ user: null })).toEqual({ user: null })
    const user = toPublicUser({ id: 1, username: 'alejandro', email: 'alejandro@example.com', role: { type: 'editor' }, createdAt: '2026-01-15T15:00:00.000Z' })
    expect(authUserResponseSchema.parse({ user })).toEqual({ user })
    expect(authUserResponseSchema.parse({ user: toPublicUser({ id: 2, username: 'lectora', email: 'l@example.com' }) }).user?.createdAt).toBeNull()
  })

  it('reject a wrong shape', () => {
    expect(okResponseSchema.safeParse({ ok: false }).success).toBe(false)
    expect(authUserResponseSchema.safeParse({}).success).toBe(false)
    expect(okResponseSchema.safeParse({ ok: true, extra: 1 }).success).toBe(false)
    expect(authUserResponseSchema.safeParse({ user: null, extra: 1 }).success).toBe(false)
    expect(authUserResponseSchema.safeParse({ user: { username: 'a', email: 'a@example.com', role: 'admin', createdAt: null } }).success).toBe(false)
  })
})

describe('responseSchema', () => {
  it('returns the schema unchanged when it matches the interface', () => {
    const schema = z.strictObject({ a: z.string(), b: z.number().nullable() })
    expect(responseSchema<{ a: string, b: number | null }>()(schema)).toBe(schema)
  })

  // Each `@ts-expect-error` must keep failing: when the helper stops rejecting drift, the unused directive fails `npm run typecheck`
  it('rejects a schema that drifts from its interface (a type-level check)', () => {
    interface Pair { a: string, b: number | null }
    responseSchema<Pair>()(z.strictObject({ a: z.string(), b: z.number().nullable() }))
    // @ts-expect-error the schema lacks the nullable `b`
    responseSchema<Pair>()(z.strictObject({ a: z.string(), b: z.number() }))
    // @ts-expect-error the schema has a field the interface does not
    responseSchema<Pair>()(z.strictObject({ a: z.string(), b: z.number().nullable(), c: z.string() }))
    // @ts-expect-error the schema lacks a field of the interface
    responseSchema<Pair>()(z.strictObject({ a: z.string() }))
  })

  // Without `exactOptionalPropertyTypes` the two are one type, so only under that option do the accepted calls test the comparison
  it('reads an optional field and an optional field that may be undefined as the same', () => {
    interface Item { id: number, label?: string, parent?: { id: number, note?: string }, extra?: unknown }
    const schema = z.strictObject({ id: z.number(), label: z.string().optional(), parent: z.strictObject({ id: z.number(), note: z.string().optional() }).optional(), extra: z.unknown().optional() })
    expect(responseSchema<Item>()(schema)).toBe(schema)
    expect(responseSchema<Item[]>()(z.array(schema)).parse([{ id: 1, label: undefined }])).toEqual([{ id: 1, label: undefined }])
    // @ts-expect-error a required field made optional
    responseSchema<{ a: string }>()(z.strictObject({ a: z.string().optional() }))
    // @ts-expect-error a required field of a nested object made optional
    responseSchema<{ a: { b: string } }>()(z.strictObject({ a: z.strictObject({ b: z.string().optional() }) }))
    // @ts-expect-error an optional field made required
    responseSchema<{ a?: string }>()(z.strictObject({ a: z.string() }))
    // @ts-expect-error a required field that may be undefined is not an optional field
    responseSchema<{ a: string | undefined }>()(z.strictObject({ a: z.string().optional() }))
    // @ts-expect-error an index signature has no optional field: its values may not become undefined
    responseSchema<Record<string, string>>()(z.record(z.string(), z.union([z.string(), z.undefined()])))
  })

  // `commentSchema` adds `children` by annotation, which checks it one way only (app/schemas/comments.ts); this pins the other way: the
  // interface's `children` must stay exactly an optional list of comments, as the schema's getter builds it
  it('keeps `Comment.children` an optional list of comments (a type-level check)', () => {
    type Same<A, B> = (<X>() => X extends A ? 1 : 2) extends (<X>() => X extends B ? 1 : 2) ? true : false
    const childrenStayOptionalComments: Same<Pick<Comment, 'children'>, { children?: Comment[] }> = true
    expect(childrenStayOptionalComments).toBe(true)
  })
})
