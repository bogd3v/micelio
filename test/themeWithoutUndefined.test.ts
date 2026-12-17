import { describe, expect, it } from 'vitest'
import { withoutUndefined } from '../modules/theme/without-undefined'

describe('withoutUndefined of modules/theme', () => {
  it('leaves out the keys that hold undefined and keeps every other value, in order', () => {
    const value = { a: undefined, b: null, c: false, d: 0, e: '', f: 'text' }
    const result = withoutUndefined(value)
    expect(result).toStrictEqual({ b: null, c: false, d: 0, e: '', f: 'text' })
    expect(Object.keys(result)).toEqual(['b', 'c', 'd', 'e', 'f'])
  })

  it('leaves the object it received as it was', () => {
    const value = { id: 'starter', version: undefined }
    expect(withoutUndefined(value)).toStrictEqual({ id: 'starter' })
    expect(Object.keys(value)).toEqual(['id', 'version'])
  })
})
