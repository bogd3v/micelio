import { describe, expect, it } from 'vitest'
import { figureNumbers } from '../app/helpers/figures'
import { creditLine, galleryOf, lightboxLabels } from '../app/helpers/gallery'
import type { StrapiGallery, StrapiImageCredit, StrapiSlider } from '../app/interfaces'
import { pageSectionSchema } from '../app/schemas/pages'
import { strapiBlockSchema } from '../app/schemas/blocks'
import { anything, objectContaining } from './fixtures/matchers'
import { ARTICLE_POPULATE, ABOUT_POPULATE, PAGE_POPULATE } from '../server/lib/constants'
import { articleShape, aboutShape } from '../server/lib/publicShapes'
import { parseSection } from '../server/schemas/page'

const context = { render: (markdown: string): string => `<p>${markdown}</p>`, siteUrl: 'https://bogdev.test/', mediaOrigins: ['https://media.test'] }
const file = (name: string): Record<string, unknown> => ({ id: 1, url: `/uploads/${name}`, alternativeText: name, width: 800, height: 600, mime: 'image/png' })
const credit = { id: 3, kind: 'photo', author: 'Ana', authorUrl: 'https://ana.test', license: 'cc-by-4.0' }
const own: StrapiImageCredit = { kind: 'illustration', author: 'Ana', source: 'BogDev', license: 'own-work' }

describe('galleryOf', () => {
  it('draws the items of a gallery that have a file, with their trimmed captions and credits', () => {
    const block: StrapiGallery = { id: 1, __component: 'section.gallery', variant: 'masonry', items: [
      { itemId: 'g-i1', file: { url: '/a.jpg', alternativeText: 'A', width: 10, height: 20 }, caption: ' First ', credit: own },
      { file: undefined as never, caption: 'No file' },
      { file: { url: '/b.jpg' } },
    ] }
    const view = galleryOf(block)
    expect(view.variant).toBe('masonry')
    expect(view.slides).toEqual([
      { media: { url: '/a.jpg', alternativeText: 'A', width: 10, height: 20 }, caption: 'First', credit: own, key: 'g-i1' },
      { media: { url: '/b.jpg' }, caption: '', credit: null, key: null },
    ])
  })

  it('draws the images when there are no items, and a grid when no variant is stored', () => {
    const view = galleryOf({ id: 1, __component: 'section.gallery', variant: null, items: [], images: [{ url: '/a.jpg', caption: 'From the file' }, { url: '/b.jpg', caption: null }] })
    expect(view.variant).toBe('grid')
    expect(view.slides.map(slide => [slide.media.url, slide.caption])).toEqual([['/a.jpg', 'From the file'], ['/b.jpg', '']])
    // A page's gallery of the same shape: files without a caption of their own
    expect(galleryOf({ __component: 'section.gallery', variant: 'grid', images: [{ url: '/c.png', mime: 'image/png' }] }).slides).toEqual([{ media: { url: '/c.png', mime: 'image/png' }, caption: '', credit: null, key: null }])
    expect(galleryOf({ id: 1, __component: 'section.gallery' }).slides).toEqual([])
  })

  it('draws a shared.slider as a gallery of variant slider, with its items or else its files', () => {
    const slider: StrapiSlider = { id: 2, __component: 'shared.slider', items: [{ itemId: 's1', file: { url: '/a.jpg' }, caption: 'One', credit: own }], files: [{ url: '/z.jpg' }] }
    expect(galleryOf(slider)).toEqual({ variant: 'slider', slides: [{ media: { url: '/a.jpg' }, caption: 'One', credit: own, key: 's1' }] })
    expect(galleryOf({ ...slider, items: [] }).slides.map(slide => slide.media.url)).toEqual(['/z.jpg'])
  })
})

describe('the figure numbers of a gallery of an article', () => {
  it('numbers a slider with a caption or a credit and no other gallery', () => {
    const gallery = (id: number, variant: 'grid' | 'slider', extra: Partial<StrapiGallery>): StrapiGallery => ({ id, __component: 'section.gallery', variant, ...extra })
    const captioned = [{ file: { url: '/a.jpg' }, caption: 'A' }]
    const numbers = figureNumbers([
      gallery(1, 'grid', { items: captioned }),
      gallery(2, 'slider', { items: captioned }),
      gallery(3, 'slider', { items: [{ file: { url: '/a.jpg' }, credit: own }] }),
      gallery(4, 'slider', { items: [{ file: { url: '/a.jpg' } }] }),
      gallery(5, 'slider', { items: [], images: [{ url: '/a.jpg', caption: 'From the file' }] }),
      gallery(6, 'slider', { items: [], images: [{ url: '/a.jpg' }] }),
    ])
    expect(numbers).toEqual({ 'section.gallery-2': 1, 'section.gallery-3': 2, 'section.gallery-5': 3 })
  })
})

describe('the lightbox text', () => {
  const t = (key: string, named?: Record<string, string>): string => `${key}${named ? JSON.stringify(named) : ''}`

  it('writes a credit as one line: the kind, then author, source, license and modifications', () => {
    expect(creditLine(own, 'en', t)).toBe('myc.figure.kind.illustration Ana · BogDev · myc.figure.license.ownWork')
    expect(creditLine({ kind: 'photo', license: 'other', modifications: 'cropped' }, 'es', t)).toBe('myc.figure.kind.photo myc.figure.license.other · cropped')
  })

  it('leaves the placeholders of the count for the island to fill', () => {
    expect(lightboxLabels(t)).toEqual({
      'data-label': 'myc.lightbox.label',
      'data-close': 'myc.lightbox.close',
      'data-prev': 'myc.lightbox.prev',
      'data-next': 'myc.lightbox.next',
      'data-count': 'myc.lightbox.count{"n":"{n}","total":"{total}"}',
    })
  })
})

describe('a gallery of a page', () => {
  it('keeps the items that have a valid file, with their caption and credit, and drops what is invalid alone', () => {
    const parsed = parseSection({ id: 1, __component: 'section.gallery', variant: 'slider', title: 'T', images: [], items: [
      { id: 1, itemId: 'i1', file: file('a.png'), caption: ' One ', credit },
      { id: 2, file: { ...file('b.png'), url: 'https://evil.test/b.png' }, caption: 'Foreign file' },
      { id: 3, file: file('c.png'), caption: null, credit: { kind: 'photo' } },
    ] }, context)
    expect(parsed).toMatchObject({ __component: 'section.gallery', variant: 'slider', title: 'T' })
    const items = (parsed as unknown as { items: Array<{ file: { url: string }, caption?: string, credit?: unknown }> }).items
    expect(items.map(item => item.file.url)).toEqual(['/uploads/a.png', '/uploads/c.png'])
    expect(items[0]).toMatchObject({ caption: 'One', credit: { kind: 'photo', author: 'Ana', license: 'cc-by-4.0' } })
    // A credit without its license is not one: the picture stays, with none
    expect(items[1]).toEqual({ file: objectContaining({ url: '/uploads/c.png' }) })
    expect((parsed as unknown as { images?: unknown }).images).toBeUndefined()
    expect(pageSectionSchema.safeParse(parsed).success).toBe(true)
  })

  it('keeps the itemId of each item, which the renderers key by, and its response schema accepts it', () => {
    const parsed = parseSection({ id: 1, __component: 'section.gallery', variant: 'grid', images: [], items: [{ id: 1, itemId: 'i1', file: file('a.png') }, { id: 2, file: file('b.png') }] }, context)
    const items = (parsed as unknown as { items: Array<{ itemId?: string }> }).items
    expect(items.map(item => item.itemId)).toEqual(['i1', undefined])
    expect(pageSectionSchema.safeParse(parsed).success).toBe(true)
  })

  it('draws the images of the shape stored before the items, and drops a gallery with neither', () => {
    const old = parseSection({ id: 1, __component: 'section.gallery', variant: 'grid', images: [file('a.png')], items: [] }, context)
    expect((old as unknown as { images: unknown[] }).images).toHaveLength(1)
    expect((old as unknown as { items?: unknown }).items).toBeUndefined()
    expect(parseSection({ id: 1, __component: 'section.gallery', variant: 'grid', images: [], items: [] }, context)).toBeNull()
    expect(parseSection({ id: 1, __component: 'section.gallery', variant: 'grid', images: [], items: [{ file: { url: 'x' } }] }, context)).toBeNull()
    expect(parseSection({ id: 1, __component: 'section.gallery', variant: 'carousel', images: [file('a.png')] }, context)).toBeNull()
  })
})

describe('a gallery in an article and in the About page', () => {
  const block = { id: 4, __component: 'section.gallery', blockId: 'g1', variant: 'slider', eyebrow: null, anchor: null, title: 'T', width: 'wide', items: [{ id: 1, itemId: 'i1', file: { id: 1, url: '/uploads/a.png', alternativeText: 'a', width: 800, height: 600 }, caption: 'C', credit }], images: [] }

  it('is a block the response schema and the allow-list know, and the allow-list keeps its items, images and options', () => {
    expect(strapiBlockSchema.safeParse(block).success).toBe(true)
    expect(strapiBlockSchema.safeParse({ ...block, variant: 'carousel' }).success).toBe(false)
    for (const shape of [articleShape, aboutShape]) expect(JSON.stringify(shape)).toContain('section.gallery')
  })

  it('is asked of the CMS with its items and credits in every zone that holds it', () => {
    const zone = (populate: { blocks: { on: Record<string, unknown> } }): unknown => populate.blocks.on['section.gallery']
    const expected = { populate: { images: anything(), items: { populate: { file: anything(), credit: true } } } }
    expect(zone(ARTICLE_POPULATE)).toEqual(expected)
    expect(zone(ABOUT_POPULATE)).toEqual(expected)
    expect(PAGE_POPULATE.sections.on['section.gallery']).toEqual({ populate: objectContaining({ images: anything(), items: { populate: { file: anything(), credit: true } } }) })
    // The names of shared.slider stay until micelio-cms retires the component (bogd3v/micelio-cms#503)
    expect(Object.keys(ARTICLE_POPULATE.blocks.on)).toContain('shared.slider')
    expect(Object.keys(ABOUT_POPULATE.blocks.on)).toContain('shared.slider')
  })
})
