import { describe, expect, it } from 'vitest'
import { errorMessage } from '../modules/theme/fields'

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
