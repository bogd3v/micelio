import { describe, expect, it } from 'vitest'
import { pinListOf, readPinList } from '../server/lib/themeSwitch/pinList'

const pin = (n: number): { id: string, version: string, digest: string } => ({ id: 'sample', version: `1.0.${n}`, digest: `sha256:${n.toString(16).padStart(64, '0')}` })

describe('the grammar of the site\'s list', () => {
  it('takes up to 8 pins, each once, and tells a field the CMS does not have from an empty list', () => {
    const eight = Array.from({ length: 8 }, (_, n) => pin(n))
    expect(readPinList(eight)).toEqual({ pins: eight })
    expect(readPinList([...eight, pin(8)])).toEqual({ problem: 'it holds 9 pins and the limit is 8' })
    expect(readPinList([pin(1), { ...pin(1), other: 'key' }, pin(2)])).toEqual({ pins: [pin(1), pin(2)] })
    expect(pinListOf(undefined)).toBeNull()
    expect(pinListOf(null)).toBeNull()
    expect(pinListOf([])).toEqual({ pins: [] })
    expect(pinListOf([{ id: 3, themeId: 'sample', themeVersion: '1.0.1', themeDigest: pin(1).digest }])).toEqual({ pins: [pin(1)] })
    expect(pinListOf({ themeId: 'sample' })).toEqual({ problem: 'it is not a list' })
  })

  it('never repeats a value of the list in the rule', () => {
    for (const bad of ['https://example.test/x', '/srv/themes', '<b>']) expect(JSON.stringify(pinListOf([{ themeId: bad, themeVersion: bad, themeDigest: bad }])), bad).not.toContain(bad)
  })
})
