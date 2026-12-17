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
})
