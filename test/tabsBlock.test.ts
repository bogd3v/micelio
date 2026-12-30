import { describe, expect, it } from 'vitest'
import { iconRequestsIn } from '../app/helpers/icons'
import { sectionAnchors } from '../app/helpers/landing'
import { createMarkdownRenderer, renderArticleBlocks } from '../app/helpers/markdown'
import { knownSections } from '../app/helpers/pages'
import { strapiBlockSchema } from '../app/schemas/blocks'
import { pageSectionSchema } from '../app/schemas/pages'
import { ARTICLE_POPULATE, DRAFT_PAGE_POPULATE, PAGE_POPULATE, REFERENCE_PAGE_POPULATE, REUSABLE_BLOCK_POPULATE } from '../server/lib/constants'
import { publicArticle } from '../server/lib/publicShapes'
import { parseReusableTarget, parseSection } from '../server/schemas/page'
import type { RawStrapiArticle, StrapiBlock } from '../app/interfaces'

const renderer = createMarkdownRenderer({ callout: tone => tone, cite: n => `Source ${n}` })
const context = { render: (markdown: string): string => renderer.renderMarkdown(markdown), siteUrl: 'https://site.test/', mediaOrigins: [] }

const raw = {
  __component: 'shared.tabs',
  blockId: 'b-1',
  variant: 'pills',
  iconStyle: 'filled',
  items: [{ id: 1, itemId: 't-1', label: ' Linux ', body: 'Run **it**.<script>x</script>', icon: 'leaf' }, { id: 2, itemId: null, label: 'macOS', body: 'Open it.', icon: null }],
}

describe('the tabs block in a page', () => {
  it('keeps its fields, with the Markdown of each panel as sanitized HTML and no source', () => {
    const section = parseSection({ ...raw, align: 'center' }, context)
    const sent: unknown = JSON.parse(JSON.stringify(section))
    expect(sent).toEqual({
      __component: 'shared.tabs',
      blockId: 'b-1',
      variant: 'pills',
      iconStyle: 'filled',
      items: [{ itemId: 't-1', label: 'Linux', icon: 'leaf', html: '<p>Run <strong>it</strong>.</p>\n' }, { label: 'macOS', html: '<p>Open it.</p>\n' }],
    })
    expect(pageSectionSchema.safeParse(sent).success).toBe(true)
    expect(iconRequestsIn(sent)).toEqual([{ name: 'leaf', style: 'filled' }])
  })

  it('takes the default variant, and drops an invalid icon or style alone and a tab with no label or no text', () => {
    const items = [{ label: 'Kept', body: 'Text', icon: 'Not A Name' }, { label: null, body: 'Text' }, { label: 'Empty', body: ' ' }]
    const section = parseSection({ __component: 'shared.tabs', variant: null, iconStyle: 'duotone', items }, context)
    expect(JSON.parse(JSON.stringify(section))).toEqual({ __component: 'shared.tabs', variant: 'tabs', items: [{ label: 'Kept', html: '<p>Text</p>\n' }] })
  })

  it('leaves the block out when it has no tab', () => {
    for (const items of [undefined, null, [], [{ label: 'Empty', body: null }]]) expect(parseSection({ ...raw, items }, context), JSON.stringify(items)).toBeNull()
  })

  it('is a section the renderer knows, no entry of a landing\'s navigation, and may be the block of a reusable block', () => {
    const section = parseSection(raw, context)!
    expect(knownSections([section])).toHaveLength(1)
    expect(sectionAnchors([section], { newsletterOn: true, blogEnabled: true })).toEqual([])
    const block = JSON.parse(JSON.stringify(parseReusableTarget({ blocks: [raw] }, context))) as unknown
    expect(pageSectionSchema.safeParse({ __component: 'section.reusable', reusableBlock: { documentId: 'reusable-a' }, block }).success).toBe(true)
  })
})

describe('the tabs block in an article', () => {
  it('has the HTML of each panel, and passes the route with the fields of the block and no other', () => {
    const [rendered] = renderArticleBlocks([{ ...raw, id: 3, secret: 'x' } as unknown as StrapiBlock], [], renderer)
    const [kept] = publicArticle({ blocks: [rendered] } as unknown as RawStrapiArticle).blocks!
    expect(kept).toEqual({ ...raw, id: 3, items: [{ ...raw.items[0], html: '<p>Run <strong>it</strong>.</p>\n' }, { ...raw.items[1], html: '<p>Open it.</p>\n' }] })
    expect(strapiBlockSchema.safeParse(kept).success).toBe(true)
  })

  it('takes a block with nothing but its component', () => {
    const [rendered] = renderArticleBlocks([{ id: 4, __component: 'shared.tabs' }], [], renderer)
    expect(rendered).toMatchObject({ items: null })
    expect(strapiBlockSchema.safeParse(rendered).success).toBe(true)
  })
})

describe('the populates of the tabs block', () => {
  it('ask the CMS for its items in a page, a page draft and an article', () => {
    for (const on of [PAGE_POPULATE.sections.on, DRAFT_PAGE_POPULATE.sections.on, ARTICLE_POPULATE.blocks.on]) {
      expect(on).toHaveProperty(['shared.tabs'], { populate: { items: true } })
    }
  })

  it('do not name it in a reusable block, whose zone the CMS\'s plugin 0.7.0 fills without it', () => {
    const reference = REFERENCE_PAGE_POPULATE.sections.on['section.reusable'].populate.reusableBlock.populate.blocks.on
    for (const on of [REUSABLE_BLOCK_POPULATE.blocks.on, reference]) expect(on).not.toHaveProperty(['shared.tabs'])
  })
})
