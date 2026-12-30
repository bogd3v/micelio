import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readDrawings } from '../app/theme/drawingData'
import { themeDataOf, themeMessagesOf } from '../server/lib/themeData'
import { parseSlotSvg } from '../modules/theme/slot-svg'
import type { SlotSvgElement } from '../modules/theme/types'
import type { RuntimeData } from '../modules/theme/install/types'

const RUNTIME = {
  id: 'sample',
  digest: 'a'.repeat(64),
  modes: [{ id: 'day', scheme: 'light', name: 'Day' }],
  images: { favicon: `/_t/${'a'.repeat(64)}/images/favicon.svg` },
  layout: { header: 'bar', home: 'showcase', postList: 'grid', article: 'aside', footer: 'columns' },
  mermaid: { primaryColor: '#fff' },
  palette: { modes: {}, rules: [] },
  messages: { en: { hero: { t: 0 } } },
  fonts: [],
  declarativeSlots: {
    ThemeHero: { 'slots/ThemeHero.svg': { name: 'svg', attributes: {}, children: [] } },
    ThemeProgressMarker: {},
    ThemeMark: { 'slots/ThemeMark.svg': { name: 'svg', attributes: {}, children: [] } },
    ThemeIllustration: { 'slots/ThemeIllustration/1.svg': { name: 'svg', attributes: {}, children: [] } },
  },
  slotFiles: { 'slots/ThemeHero.svg': { slot: 'ThemeHero', bytes: 120 } },
} as unknown as RuntimeData

/** The tree of a drawing, as the install stores it. */
function treeOf(source: Uint8Array): SlotSvgElement {
  const result = parseSlotSvg(source, 'slots/test.svg')
  if (!result.ok) throw new Error(result.failure.message)
  return result.tree
}

describe('themeDataOf', () => {
  it('keeps what a page needs and leaves the palette, the messages and the fonts on the server', () => {
    const data = themeDataOf(RUNTIME)
    expect(Object.keys(data).sort()).toEqual(['declarativeSlots', 'digest', 'id', 'images', 'layout', 'mermaid', 'modes', 'sections'])
    expect(data.modes).toEqual(RUNTIME.modes)
  })

  it('gives the page the drawings of every slot the theme draws, the mark and the illustrations among them, and its mark', () => {
    expect(readDrawings(themeDataOf(RUNTIME))).toEqual(RUNTIME.declarativeSlots)
    expect(themeDataOf({ ...RUNTIME, declarativeSlots: {} })).not.toHaveProperty('declarativeSlots')
    expect(themeDataOf({ ...RUNTIME, mark: 'name' }).mark).toBe('name')
    expect(themeDataOf(RUNTIME)).not.toHaveProperty('mark')
  })

  it('writes the drawings as one string that reads back as the same trees', () => {
    const slots = join(process.cwd(), 'test/fixtures/declarative-slots/slots')
    const files = readdirSync(slots, { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.svg')).sort()
    expect(files).toHaveLength(9)
    const drawings: Partial<Record<string, Record<string, SlotSvgElement>>> = {}
    for (const file of files) {
      // `ThemeHero.compact.svg` and `ThemeIllustration/2.svg` belong to the slot their path starts with
      const slot = file.split(/[./]/)[0]!
      drawings[slot] = { ...drawings[slot], [`slots/${file}`]: treeOf(new Uint8Array(readFileSync(join(slots, file)))) }
    }
    const title = 'A "hill" and a \'tree\'\n</script>'
    drawings.ThemeDivider = {
      'slots/ThemeDivider.svg': {
        name: 'svg',
        attributes: { viewBox: '0 0 1 1' },
        children: [
          { name: 'title', attributes: {}, children: [title] },
          // A text that looks like the form the string writes an element in stays a text
          { name: 'desc', attributes: { id: 'more' }, children: ['One\r\ntwo ["g",{}]'] },
          { name: 'g', attributes: {}, children: [] },
        ],
      },
    }
    drawings.ThemeProgressMarker = {}
    const data = themeDataOf({ ...RUNTIME, declarativeSlots: drawings })
    expect(data.declarativeSlots).toBeTypeOf('string')
    expect(data.declarativeSlots).toContain(`["title",{},${JSON.stringify(title)}]`)
    const read = readDrawings(data)
    expect(read).toEqual(drawings)
    // A second call reads nothing again
    expect(readDrawings(data)).toBe(read)
  })

  it('says whether the entry has section styles', () => {
    expect(themeDataOf(RUNTIME).sections).toBe(false)
    expect(themeDataOf(RUNTIME, true).sections).toBe(true)
  })

  it('is frozen all the way down, so one request cannot change what the next sees', () => {
    const data = themeDataOf(RUNTIME)
    expect(Object.isFrozen(data)).toBe(true)
    expect(Object.isFrozen(data.modes)).toBe(true)
    expect(Object.isFrozen(data.modes[0])).toBe(true)
    expect(Object.isFrozen(data.layout)).toBe(true)
    expect(() => {
      data.modes[0]!.id = 'night'
    }).toThrow(TypeError)
  })

  it('is a copy: freezing it does not freeze the parsed runtime', () => {
    themeDataOf(RUNTIME)
    expect(Object.isFrozen(RUNTIME.modes)).toBe(false)
  })
})

describe('themeMessagesOf', () => {
  it('gives the messages of every locale, frozen all the way down, as a copy', () => {
    const messages = themeMessagesOf(RUNTIME)
    expect(Object.keys(messages)).toEqual(['en'])
    expect(Object.isFrozen(messages)).toBe(true)
    expect(Object.isFrozen(messages.en)).toBe(true)
    expect(Object.isFrozen((messages.en as { hero: object }).hero)).toBe(true)
    expect(Object.isFrozen(RUNTIME.messages.en)).toBe(false)
  })
})
