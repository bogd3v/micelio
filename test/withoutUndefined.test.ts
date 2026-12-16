import { describe, expect, it } from 'vitest'
import { withoutUndefined } from '~/helpers/site'

describe('withoutUndefined', () => {
  it('leaves out the keys that hold undefined and keeps every other value', () => {
    const value = { a: undefined, b: null, c: false, d: 0, e: '', f: 'text' }
    expect(withoutUndefined(value)).toStrictEqual({ b: null, c: false, d: 0, e: '', f: 'text' })
  })

  it('clears a key of a spread object and leaves the object it received as it was', () => {
    const filters = { tag: 'soil', page: 2 }
    const merged = { ...filters, tag: undefined, page: 1 }
    expect(withoutUndefined(merged)).toStrictEqual({ page: 1 })
    expect(Object.keys(merged)).toEqual(['tag', 'page'])
  })
})
