import { describe, expect, it } from 'vitest'
import { asInterface } from '~/schemas/response'
import { z } from 'zod'

describe('asInterface', () => {
  it('`asInterface` returns the parsed value itself and refuses one that needs more than the optional fields (a type-level check)', () => {
    interface Item { id: number, label?: string }
    const parsed = z.object({ id: z.number(), label: z.string().optional() }).parse({ id: 1, label: undefined })
    const item: Item = asInterface<Item>(parsed)
    expect(item).toBe(parsed)
    expect(Object.hasOwn(item, 'label')).toBe(true)
    // @ts-expect-error a required field that may be missing
    asInterface<{ id: number }>({} as { id?: number | undefined })
  })
})
