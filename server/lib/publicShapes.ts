import { allow, each, fields, variants } from '~/helpers/allowList'
import { exposedOptions, parseOption } from '~/helpers/blockOptions'
import { CONTENT_OPTION_NAMES } from '~/constants/block-options'
import { BLOCK_OPTION_NAMES } from '~/interfaces/block-options'
import type { OptionBlockUid } from '~/interfaces/block-options'
import type { Shape } from '~/helpers/allowList'
import { toPublicComments } from '~/helpers/comments'
import type { CommentsResponse } from '~/interfaces/comment'
import type { DraftListItem } from '~/interfaces/draft'
import type { PostListItem, RawStrapiArticle, StrapiAbout } from '~/interfaces'

// The fields of each CMS answer that may leave the server (ASVS V15.3.1). They follow the interfaces in `app/interfaces/`: a field the pages
// do not read, like the hash, size or provider of a file, a folder or a share override, is not here, and neither is one the CMS adds later.

const media = fields({ id: true, documentId: true, url: true, alternativeText: true, caption: true, width: true, height: true })
const credit = fields({ id: true, kind: true, author: true, authorUrl: true, source: true, sourceUrl: true, license: true, licenseUrl: true, modifications: true })
const category = fields({ id: true, documentId: true, name: true, slug: true })
const tag = fields({ id: true, documentId: true, name: true, slug: true })
const author = fields({ id: true, documentId: true, name: true, avatar: media })
const seoImage = fields({ url: true, alternativeText: true, data: fields({ attributes: fields({ url: true, alternativeText: true, width: true, height: true }) }) })
const seo = fields({ id: true, metaTitle: true, metaDescription: true, metaImage: seoImage, keywords: true, metaRobots: true, structuredData: true, canonicalURL: true })
const reference = fields({ id: true, key: true, type: true, authors: true, year: true, title: true, language: true, container: true, volume: true, issue: true, pages: true, venueLabel: true, doi: true, url: true, accessedAt: true })
const localization = fields({ id: true, documentId: true, slug: true, locale: true, publishedAt: true })

/** The allow-list entries of a block's presentation options. */
function optionFields(uid: OptionBlockUid): Record<string, true> {
  return Object.fromEntries(exposedOptions(uid).map(name => [name, true as const]))
}

const sharedBlocks = {
  'shared.rich-text': fields({ id: true, __component: true, blockId: true, body: true, html: true }),
  'shared.quote': fields({ id: true, __component: true, blockId: true, body: true, html: true, title: true, ...optionFields('shared.quote') }),
  'shared.media': fields({ id: true, __component: true, blockId: true, file: media, caption: true, credit, ...optionFields('shared.media') }),
  'shared.slider': fields({ id: true, __component: true, blockId: true, items: each(fields({ id: true, itemId: true, file: media, caption: true, credit })), files: each(media), ...optionFields('shared.slider') }),
  'section.gallery': fields({ id: true, __component: true, blockId: true, variant: true, eyebrow: true, anchor: true, title: true, items: each(fields({ id: true, itemId: true, file: media, caption: true, credit })), images: each(media), ...optionFields('section.gallery') }),
}

const fact = fields({ id: true, label: true, value: true, mono: true })
const link = fields({ id: true, label: true, url: true, variant: true })
const item = fields({ id: true, title: true, text: true, html: true })
/**
 * The allow-list of each About block, by `__component`.
 *
 * @internal Exported for the test that keeps `ABOUT_POPULATE` in step with it.
 */
export const aboutBlocks: Record<string, Shape> = {
  'about.profile': fields({ id: true, __component: true, eyebrow: true, title: true, lead: true, facts: each(fact), links: each(link), photo: media, plateLabel: true, plateCoordinates: true, caption: true }),
  'about.statement': fields({ id: true, __component: true, eyebrow: true, statement: true, body: true }),
  'about.topics': fields({ id: true, __component: true, eyebrow: true, title: true, intro: true, topics: each(fields({ id: true, category: true, title: true, description: true })), footnoteLabel: true, footnote: true }),
  'about.projects': fields({
    id: true,
    __component: true,
    anchor: true,
    eyebrow: true,
    title: true,
    intro: true,
    projects: each(fields({
      id: true,
      eyebrow: true,
      meta: true,
      title: true,
      description: true,
      facts: each(fact),
      stack: each(fields({ id: true, name: true })),
      badges: each(fields({ id: true, label: true, icon: true, customIcon: media, url: true })),
      links: each(link),
      featured: true,
      visual: true,
      visualCaption: true,
    })),
  }),
  'about.principles': fields({ id: true, __component: true, eyebrow: true, title: true, principles: each(item) }),
  'about.open-source': fields({ id: true, __component: true, eyebrow: true, text: true, code: true, guideTitle: true, guide: each(item) }),
  'about.contact': fields({
    id: true,
    __component: true,
    eyebrow: true,
    title: true,
    fediverseLabel: true,
    fediverseHandle: true,
    fediverseLink: link,
    extraLink: link,
    socials: each(fields({ id: true, network: true, handle: true, url: true })),
  }),
}

const cardFields = { id: true, documentId: true, title: true, slug: true, locale: true, description: true, publishedAt: true, readTime: true, tags: each(tag), cover: media, category, author, seo, snippet: true } as const

/**
 * The allow-list of a full article.
 *
 * @internal Exported for the test that keeps the response schemas in step with it.
 */
export const articleShape: Shape = fields({
  ...cardFields,
  // The draft strip shows when the draft was last edited
  updatedAt: true,
  coverCredit: credit,
  blocks: each(variants('__component', { ...sharedBlocks, 'shared.code': fields({ id: true, __component: true, blockId: true, code: true, language: true, filename: true, highlight: true, caption: true, lines: true, ...optionFields('shared.code') }), 'shared.table': fields({ id: true, __component: true, blockId: true, caption: true, columns: each(fields({ id: true, itemId: true, label: true, align: true })), rows: each(fields({ id: true, itemId: true, cells: true })), headerColumn: true, ...optionFields('shared.table') }), 'shared.tabs': fields({ id: true, __component: true, blockId: true, variant: true, items: each(fields({ id: true, itemId: true, label: true, body: true, icon: true, html: true })), ...optionFields('shared.tabs') }), 'shared.callout': fields({ id: true, __component: true, blockId: true, kind: true, title: true, body: true, icon: true, html: true, ...optionFields('shared.callout') }), 'shared.playground': fields({ id: true, __component: true, blockId: true, runtime: true, code: true, expectedOutput: true, setup: true, caption: true, ...optionFields('shared.playground') }) })),
  references: each(reference),
  localizations: each(localization),
})
/**
 * The allow-list of an article card of a list.
 *
 * @internal Exported for the test that keeps the response schemas in step with it.
 */
export const cardShape: Shape = fields(cardFields)
/**
 * The allow-list of the About page.
 *
 * @internal Exported for the test that keeps the response schemas in step with it.
 */
export const aboutShape: Shape = fields({ id: true, documentId: true, title: true, locale: true, seo, blocks: each(variants('__component', { ...sharedBlocks, ...aboutBlocks })) })

/**
 * Keeps in each block the presentation options it exposes and whose value it offers, as strings, and drops the rest (`null` included).
 * Every other field passes as it is, and so does a content field with an option's name (`CONTENT_OPTION_NAMES`: the `columns` of a table).
 */
function keepValidOptions<B extends { __component: string }>(blocks: B[]): B[] {
  return blocks.map((block) => {
    const content = CONTENT_OPTION_NAMES[block.__component] ?? []
    const kept = Object.fromEntries(Object.entries(block).filter(([key]) => content.includes(key) || !(BLOCK_OPTION_NAMES as readonly string[]).includes(key)))
    for (const name of exposedOptions(block.__component)) {
      const value = parseOption(block.__component, name, (block as Record<string, unknown>)[name])
      if (value !== undefined) kept[name] = value
    }
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- `kept` is `block` with the options it does not offer left out, which `fromEntries` cannot say
    return kept as unknown as B
  })
}

/**
 * The place of each Playground block among the CMS's blocks, in the order of the blocks `publicArticle` keeps, taken before it drops a block with an unknown component and shifts the ones after it.
 *
 * @remarks
 * Only the draft route calls it: `micelio:run` addresses a block by that place (ADR 0019, section 4). Every Playground block is a known variant, so the list lines up with the Playground blocks of the article it answers.
 */
export function playgroundPositions(blocks: RawStrapiArticle['blocks']): number[] {
  return (blocks ?? []).flatMap((block, position) => block?.__component === 'shared.playground' ? [position] : [])
}

/** A full article as the CMS sent it, reduced to the fields the article page reads. */
export function publicArticle(article: RawStrapiArticle): RawStrapiArticle {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- `allow` keeps the fields of the shape, which follows this interface; their values are the CMS's, not verified
  const result = allow(article, articleShape) as RawStrapiArticle
  return result?.blocks ? { ...result, blocks: keepValidOptions(result.blocks) } : result
}

/** An article of a list, reduced to the fields a card reads. */
export function publicPostCard(article: RawStrapiArticle): PostListItem {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- `allow` keeps the fields of the shape, which follows this interface; their values are the CMS's, not verified
  return allow(article, cardShape) as PostListItem
}

/** The About page as the CMS sent it, reduced to the fields its blocks render. */
export function publicAbout(about: StrapiAbout): StrapiAbout {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- `allow` keeps the fields of the shape, which follows this interface; their values are the CMS's, not verified
  const result = allow(about, aboutShape) as StrapiAbout
  return result?.blocks ? { ...result, blocks: keepValidOptions(result.blocks) } : result
}

/**
 * The allow-list of the flat comments list: the comments and their pagination.
 *
 * @internal Exported for the test that keeps the response schemas in step with it.
 */
export const commentsPageShape: Shape = fields({ data: true, pagination: fields({ page: true, pageSize: true, pageCount: true, total: true }) })

/**
 * The allow-list of a row of the drafts list.
 *
 * @internal Exported for the test that keeps the response schemas in step with it.
 */
export const draftRowShape: Shape = fields({
  documentId: true,
  title: true,
  slug: true,
  locale: true,
  updatedAt: true,
  publishedAt: true,
  state: true,
  category: fields({ name: true, slug: true }),
  author: fields({ name: true }),
})

/** A page of the flat comments list: the envelope reduced to `data` and `pagination`, and each comment made public with `toPublicComments`. */
export function publicCommentsPage(response: CommentsResponse): CommentsResponse {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- `allow` keeps the fields of the shape, which follows this interface; their values are the CMS's, not verified
  return { ...allow(response, commentsPageShape) as CommentsResponse, data: toPublicComments(response?.data ?? []) }
}

/** A row of the drafts list as the CMS sent it, reduced to the keys the list shows. */
export function publicDraftRow(row: DraftListItem): DraftListItem {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- `allow` keeps the fields of the shape, which follows this interface; their values are the CMS's, not verified
  return allow(row, draftRowShape) as DraftListItem
}
