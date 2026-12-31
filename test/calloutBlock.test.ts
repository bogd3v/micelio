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
  __component: 'shared.callout',
  blockId: 'b-1',
  kind: 'warning',
  title: 'Mind the frost',
  body: 'Cover **them**.<script>x</script>',
  icon: 'leaf',
  iconStyle: 'filled',
  width: 'full',
}
const html = '<p>Cover <strong>them</strong>.</p>\n'
const sent = (value: unknown): unknown => JSON.parse(JSON.stringify(value))

describe('the callout block in a page', () => {
  it('keeps its fields, with its Markdown as sanitized HTML and no source', () => {
    const section = sent(parseSection({ ...raw, id: 9, align: 'center' }, context))
    const { body: _body, ...rest } = raw
    expect(section).toEqual({ ...rest, html })
    expect(pageSectionSchema.safeParse(section).success).toBe(true)
  })

  it('takes the defaults: a note, no title, and the icon of the kind for an empty or a malformed one', () => {
    const icons = { note: 'info-circle', tip: 'bulb', warning: 'alert-triangle', danger: 'alert-octagon' }
    for (const [kind, icon] of Object.entries(icons)) {
      for (const empty of [undefined, null, '', 'Not A Name', 7]) {
        const section = parseSection({ __component: 'shared.callout', kind, body: 'Text', icon: empty }, context)
        expect(section, `${kind}, ${empty}`).toMatchObject({ kind, icon })
        // The icon travels in the response, so a client-side navigation gets its symbol
        expect(iconRequestsIn(section)).toEqual([{ name: icon, style: 'outline' }])
      }
    }
    expect(sent(parseSection({ __component: 'shared.callout', kind: null, title: ' ', body: 'Text', iconStyle: 'duotone', width: 'huge' }, context))).toEqual({ __component: 'shared.callout', kind: 'note', html: '<p>Text</p>\n', icon: 'info-circle' })
  })

  it('leaves the block out when it has no text', () => {
    for (const body of [undefined, null, '', ' ']) expect(parseSection({ ...raw, body }, context), JSON.stringify(body)).toBeNull()
  })

  it('is a section the renderer knows, no entry of a landing\'s navigation, and may be the block of a reusable block', () => {
    const section = parseSection(raw, context)!
    expect(knownSections([section])).toHaveLength(1)
    expect(sectionAnchors([section], { newsletterOn: true, blogEnabled: true })).toEqual([])
    const block = sent(parseReusableTarget({ blocks: [raw] }, context))
    expect(pageSectionSchema.safeParse({ __component: 'section.reusable', reusableBlock: { documentId: 'reusable-a' }, block }).success).toBe(true)
  })
})

describe('the callout block in an article', () => {
  it('has the HTML of its text, and passes the route with the fields of the block and no other', () => {
    const [rendered] = renderArticleBlocks([{ ...raw, id: 3, secret: 'x' } as unknown as StrapiBlock], [], renderer)
    const [kept] = publicArticle({ blocks: [rendered] } as unknown as RawStrapiArticle).blocks!
    expect(kept).toEqual({ ...raw, id: 3, html })
    expect(strapiBlockSchema.safeParse(kept).success).toBe(true)
  })

  it('has the icon of its kind when it has none, and does not number a citation', () => {
    const [danger, none] = renderArticleBlocks([{ id: 4, __component: 'shared.callout', kind: 'danger', body: 'See [@guide].', icon: null }, { id: 5, __component: 'shared.callout' }], [{ key: 'guide' }] as never, renderer)
    expect(danger).toMatchObject({ icon: 'alert-octagon', html: '<p>See [@guide].</p>\n' })
    expect(none).toMatchObject({ icon: 'info-circle', html: '' })
    for (const block of [danger, none]) expect(strapiBlockSchema.safeParse(block).success).toBe(true)
  })
})

describe('the populates of the callout block', () => {
  it('ask the CMS for it in a page, a page draft and an article', () => {
    for (const on of [PAGE_POPULATE.sections.on, DRAFT_PAGE_POPULATE.sections.on, ARTICLE_POPULATE.blocks.on]) expect(on).toHaveProperty(['shared.callout'], true)
  })

  it('do not name it in a reusable block, whose zone the CMS\'s plugin 0.7.0 fills without it', () => {
    const reference = REFERENCE_PAGE_POPULATE.sections.on['section.reusable'].populate.reusableBlock.populate.blocks.on
    for (const on of [REUSABLE_BLOCK_POPULATE.blocks.on, reference]) expect(on).not.toHaveProperty(['shared.callout'])
  })
})
