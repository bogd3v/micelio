import { describe, expect, it } from 'vitest'
import { tableCells } from '../app/helpers/table'
import { createMarkdownRenderer, renderArticleBlocks } from '../app/helpers/markdown'
import { sectionAnchors } from '../app/helpers/landing'
import { knownSections } from '../app/helpers/pages'
import { publicArticle } from '../server/lib/publicShapes'
import { parseReusableTarget, parseSection } from '../server/schemas/page'
import { ARTICLE_POPULATE, DRAFT_PAGE_POPULATE, PAGE_POPULATE, REUSABLE_BLOCK_POPULATE } from '../server/lib/constants'
import { pageSectionSchema } from '../app/schemas/pages'
import { strapiBlockSchema } from '../app/schemas/blocks'
import type { RawStrapiArticle, StrapiBlock } from '../app/interfaces'

const context = { render: (markdown: string): string => markdown, siteUrl: 'https://site.test/', mediaOrigins: [] }
const renderer = createMarkdownRenderer({ callout: tone => tone, cite: n => `Source ${n}` })

const raw = {
  __component: 'shared.table',
  blockId: 'b-1',
  caption: ' Harvest ',
  columns: [{ id: 1, itemId: 'c-1', label: 'Crop', align: 'start' }, { id: 2, itemId: 'c-2', label: 'Days', align: 'center' }],
  rows: [{ id: 1, itemId: 'r-1', cells: ['Lettuce', '60'] }],
  headerColumn: true,
  width: 'full',
  density: 'compact',
}

describe('tableCells', () => {
  it('keeps text, writes a number and leaves anything else an empty cell in its column', () => {
    expect(tableCells(['a', 60, null, { x: 1 }, 'b'])).toEqual(['a', '60', '', '', 'b'])
  })

  it('is no cells for what is not a list', () => {
    for (const value of [null, undefined, 'a,b', 4, { 0: 'a' }]) expect(tableCells(value)).toEqual([])
  })
})

describe('the table block in a page', () => {
  it('keeps its fields and the options it exposes', () => {
    const section = parseSection({ ...raw, align: 'center' }, context)
    expect(section).toEqual({
      __component: 'shared.table',
      blockId: 'b-1',
      caption: 'Harvest',
      columns: [{ itemId: 'c-1', label: 'Crop', align: 'start' }, { itemId: 'c-2', label: 'Days', align: 'center' }],
      rows: [{ itemId: 'r-1', cells: ['Lettuce', '60'] }],
      headerColumn: true,
      width: 'full',
      density: 'compact',
    })
    expect(pageSectionSchema.safeParse(section).success).toBe(true)
  })

  it('drops an invalid field alone and keeps every column in its place', () => {
    const section = parseSection({ __component: 'shared.table', caption: null, headerColumn: null, columns: [{ label: null, align: 'right' }, { label: 'Days' }], rows: null, width: 'huge' }, context)
    // As JSON, as the route sends it: a dropped value leaves no key
    expect(JSON.parse(JSON.stringify(section))).toEqual({ __component: 'shared.table', columns: [{}, { label: 'Days' }], rows: [] })
    expect(pageSectionSchema.safeParse(section).success).toBe(true)
  })

  it('leaves the block out when it has no column', () => {
    for (const columns of [undefined, null, []]) expect(parseSection({ ...raw, columns }, context), String(columns)).toBeNull()
  })

  it('is a section the renderer knows, and no entry of a landing\'s navigation', () => {
    const section = parseSection(raw, context)!
    expect(knownSections([section])).toHaveLength(1)
    expect(sectionAnchors([section], { newsletterOn: true, blogEnabled: true })).toEqual([])
  })

  it('is parsed as the block of a reusable block and accepted by the response schema', () => {
    const block = parseReusableTarget({ blocks: [raw] }, context)
    expect(block).toMatchObject({ __component: 'shared.table', caption: 'Harvest' })
    expect(pageSectionSchema.safeParse({ __component: 'section.reusable', reusableBlock: { documentId: 'reusable-a' }, block }).success).toBe(true)
  })
})

describe('the table block in an article', () => {
  it('has the cells of each row as text, and passes the route with the fields of the block and no other', () => {
    const block = { ...raw, id: 3, secret: 'x', rows: [{ id: 1, cells: ['Lettuce', 60] }, { id: 2, cells: null }] } as unknown as StrapiBlock
    const [rendered] = renderArticleBlocks([block], [], renderer)
    const [kept] = publicArticle({ blocks: [rendered] } as unknown as RawStrapiArticle).blocks!
    expect(kept).toEqual({ id: 3, __component: 'shared.table', blockId: 'b-1', caption: ' Harvest ', columns: raw.columns, rows: [{ id: 1, cells: ['Lettuce', '60'] }, { id: 2, cells: [] }], headerColumn: true, width: 'full', density: 'compact' })
    expect(strapiBlockSchema.safeParse(kept).success).toBe(true)
  })

  it('takes a block with nothing but its component', () => {
    const [rendered] = renderArticleBlocks([{ id: 4, __component: 'shared.table' } as StrapiBlock], [], renderer)
    expect(rendered).toMatchObject({ rows: null })
    expect(strapiBlockSchema.safeParse(rendered).success).toBe(true)
  })
})

describe('the populates of the table block', () => {
  it('ask the CMS for its columns and rows in a page, a page draft, an article and a reusable block', () => {
    for (const on of [PAGE_POPULATE.sections.on, DRAFT_PAGE_POPULATE.sections.on, ARTICLE_POPULATE.blocks.on, REUSABLE_BLOCK_POPULATE.blocks.on]) {
      expect(on).toHaveProperty(['shared.table'], { populate: { columns: true, rows: true } })
    }
  })
})
