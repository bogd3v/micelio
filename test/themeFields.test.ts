import { describe, expect, it } from 'vitest'
import { errorMessage, fieldOf } from '../modules/theme/fields'

describe('errorMessage', () => {
  it('is the message of an Error', () => {
    expect(errorMessage(new RangeError('out of range'))).toBe('out of range')
  })

  it.each([
    ['a string', 'the disk is full', 'the disk is full'],
    ['a number', 7, '7'],
    ['null', null, 'null'],
  ])('writes %s as String does', (_name, thrown, text) => {
    expect(errorMessage(thrown)).toBe(text)
  })
})

describe('fieldOf', () => {
  it('reads the member of an object, whatever its type', () => {
    const nested = { deep: true }
    expect(fieldOf({ token: 'abc' }, 'token')).toBe('abc')
    expect(fieldOf({ token: nested }, 'token')).toBe(nested)
    expect(fieldOf({ token: null }, 'token')).toBeNull()
  })

  it('is undefined for a member the value does not have', () => {
    expect(fieldOf({}, 'token')).toBeUndefined()
    expect(fieldOf('text', 'token')).toBeUndefined()
    expect(fieldOf(7, 'token')).toBeUndefined()
  })

  it('is undefined for null and undefined instead of throwing', () => {
    expect(fieldOf(null, 'token')).toBeUndefined()
    expect(fieldOf(undefined, 'token')).toBeUndefined()
  })

  it('reads a member a primitive has', () => {
    expect(fieldOf('four', 'length')).toBe(4)
  })
})

// Imported here, so that the import of the cases above stays as it was
const { entriesOf, isKeyOf, isRecord } = await import('../modules/theme/fields')

describe('errorMessage of a value that is not an Error', () => {
  it('is its message when that is text', () => {
    expect(errorMessage({ message: 'foreign' })).toBe('foreign')
  })

  it('is the value as String writes it when the message is not text', () => {
    expect(errorMessage({ message: 7, toString: () => 'seven' })).toBe('seven')
  })
})

describe('isRecord', () => {
  it('accepts objects and arrays, and nothing else', () => {
    expect([{}, { a: 1 }, []].map(isRecord)).toEqual([true, true, true])
    expect([null, undefined, 'text', 5, true].map(isRecord)).toEqual([false, false, false, false, false])
  })
})

describe('entriesOf', () => {
  it('lists the own properties of objects, arrays and strings', () => {
    expect(entriesOf({ a: 1 })).toEqual([['a', 1]])
    expect(entriesOf(['a'])).toEqual([['0', 'a']])
    expect(entriesOf('ab')).toEqual([['0', 'a'], ['1', 'b']])
  })

  it('lists none for a value that has none', () => {
    expect([null, undefined, 5, true].map(entriesOf)).toEqual([[], [], [], []])
  })
})

describe('isKeyOf', () => {
  it('accepts own keys only', () => {
    const own = isKeyOf({ color: 1, shadow: 2 })
    expect(['color', 'shadow', 'toString', 'other'].filter(own)).toEqual(['color', 'shadow'])
  })
})
