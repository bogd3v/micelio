import { z } from 'zod'
import { Locale } from '~/interfaces/locale'
import type { DraftPage, DraftPageSection, DraftPlaygroundSection, Page, PageSection, PostListSection, ReusableTarget, StrapiImageCreditKind, StrapiImageLicense } from '~/interfaces'

import { ICON_NAME } from '~/constants/icons'
import { PAGE_SLUG_PATTERN } from '~/constants/pages'
import { isGlbUrl } from '~/helpers/scene'
import { optionInputShape } from '~/schemas/blockOptions'
import { asInterface } from '~/schemas/response'
import type { OptionalMayBeUndefined } from '~/interfaces/schema'
import { BLOCK_OPTIONS } from '~/interfaces/block-options'
import { calloutIcon } from '~/helpers/callout'
import { highlightLines } from '~/helpers/code'
import { CODE_LANGUAGES, highlightCodeLines } from '~/helpers/highlight'
import { tableCells } from '~/helpers/table'
import { fieldOf } from '../../modules/theme/fields'

/** Fewest posts a `section.post-list` shows: its `count` is clamped up to this. */
const POST_LIST_MIN = 1
/** Most posts a `section.post-list` shows: its `count` is clamped down to this. */
const POST_LIST_MAX = 12
const POST_LIST_DEFAULT = 3

/** The route parameters of `GET /api/pages/:slug`: a `slug` that matches `PAGE_SLUG_PATTERN`, checked before any CMS call. A slug that fails it is a 400 `Invalid slug`. */
export const pageParamsSchema = z.object({
  slug: z.string({ error: 'Invalid slug' }).regex(PAGE_SLUG_PATTERN, 'Invalid slug'),
})

/** Renders Markdown from the CMS to HTML for a text section. The renderer of `markdownRenderer` sanitizes its output. */
type RenderMarkdown = (markdown: string) => string

// Strapi sends null (or '') for what was never set; an invalid optional value drops itself alone
function optional<T extends z.ZodType>(schema: T) {
  return z.preprocess(value => (value === null || value === '' ? undefined : value), schema.optional()).catch(undefined) as z.ZodType<z.output<T> | undefined>
}

function variant<const V extends readonly [string, ...string[]]>(values: V) {
  return z.preprocess(value => value ?? undefined, z.enum(values).default(values[0]))
}

/** Items one by one: an invalid one is dropped, and a list with none left is invalid. */
function list<T extends z.ZodType>(schema: T) {
  return z.array(z.unknown()).transform(entries =>
    entries.flatMap((entry) => {
      const parsed = schema.safeParse(entry)
      return parsed.success ? [parsed.data] : []
    }),
  ).refine(entries => entries.length > 0, 'Empty list')
}

const text = z.string().trim().min(1)

const CREDIT_KINDS = ['photo', 'illustration', 'diagram', 'screenshot'] as const satisfies readonly StrapiImageCreditKind[]
const CREDIT_LICENSES = ['own-work', 'cc0', 'public-domain', 'cc-by-4.0', 'cc-by-sa-4.0', 'cc-by-nc-4.0', 'unsplash', 'permission', 'other'] as const satisfies readonly StrapiImageLicense[]

/** A kebab-case slug: lowercase letters and digits in groups joined by single hyphens. */
const ANCHOR = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

// One leading slash and no backslash: `//host` and `/\host` both leave the site in a browser
const SITE_PATH = String.raw`\/(?![\/\\])[^\s\\]*`
const sitePath = new RegExp(`^${SITE_PATH}$`)
const linkUrl = text.regex(new RegExp(String.raw`^(?:https?:\/\/\S+|mailto:\S+|${SITE_PATH})$`))
const httpUrl = text.regex(/^https?:\/\/\S+$/)

// The directives of the robots meta tag that Google documents
const ROBOTS_TOKEN = /^(?:all|none|index|noindex|follow|nofollow|noarchive|nosnippet|noimageindex|notranslate|max-image-preview:(?:none|standard|large)|max-snippet:-?\d+|max-video-preview:-?\d+)$/

function originOf(url: string): string | null {
  try {
    return new URL(url).origin
  } catch {
    return null
  }
}

/** What the schemas need besides the data: the Markdown renderer and the origins the site trusts. */
export interface PageContext {
  render: RenderMarkdown
  /** The site's public URL; a canonical URL must be on its origin */
  siteUrl?: string
  /** Origins media may come from (the CSP `img-src` ones); site paths only under /uploads/ */
  mediaOrigins: string[]
}

function sharedSchemas(context: PageContext) {
  const siteOrigin = context.siteUrl ? originOf(context.siteUrl) : null
  const mediaOrigins = new Set(context.mediaOrigins.flatMap(url => originOf(url) ?? []))

  // Site paths only under /uploads/ (Strapi local uploads), without `..`; the frontend applies the same rule
  const mediaUrl = text.refine(url => (sitePath.test(url) && url.startsWith('/uploads/') && !url.includes('..')) || (httpUrl.safeParse(url).success && mediaOrigins.has(originOf(url) ?? '')))

  const media = z.object({
    url: mediaUrl,
    alternativeText: optional(z.string().trim()),
    width: optional(z.number().positive()),
    height: optional(z.number().positive()),
    mime: optional(z.string()),
  })

  // The icon and the three fields beside it are optional: a value the contract does not know drops itself alone and the link stays
  const link = z.object({
    label: text,
    url: linkUrl,
    icon: optional(text.regex(ICON_NAME)),
    iconPosition: optional(z.enum(BLOCK_OPTIONS.iconPosition.values)),
    external: optional(z.boolean()),
    download: optional(z.boolean()),
  })

  // The credit of a picture, as the CMS stores it: its links are http(s) and a field that is not drops itself alone, but the kind and the license are required
  const imageCredit = z.object({
    kind: z.enum(CREDIT_KINDS),
    author: optional(text),
    authorUrl: optional(httpUrl),
    source: optional(text),
    sourceUrl: optional(httpUrl),
    license: z.enum(CREDIT_LICENSES),
    licenseUrl: optional(httpUrl),
    modifications: optional(text),
  })

  const seo = z.object({
    metaTitle: text,
    metaDescription: text,
    metaImage: optional(media),
    metaRobots: optional(text.refine(value => value.split(',').every(token => ROBOTS_TOKEN.test(token.trim().toLowerCase())))),
    keywords: optional(text),
    canonicalURL: optional(httpUrl.refine(url => siteOrigin !== null && originOf(url) === siteOrigin)),
  })

  return { media, link, seo, imageCredit }
}

function html(render: RenderMarkdown): z.ZodType<string> {
  return text.transform(render).refine(value => value.length > 0, 'Empty text')
}

function sectionSchemas(context: PageContext, { media, link, imageCredit }: ReturnType<typeof sharedSchemas>): Record<string, z.ZodType<OptionalMayBeUndefined<PageSection>>> {
  const markdown = html(context.render)
  const slugRelation = optional(z.object({ slug: text }).transform(relation => relation.slug))

  // An anchor that is not a kebab-case slug is dropped alone: the plugin refuses it on save, but content stored before may hold one
  const headFields = { eyebrow: optional(text), anchor: optional(text.regex(ANCHOR)) }

  // The `group` key (ADR 0022, section 2). A key with no `groupId` makes no member and one with a `tone` the contract does not know cannot be placed: both drop the key alone and the block stays, outside any group. Stored content is not re-checked by the CMS, so the contiguity of a group is left to the renderer
  const group = optional(z.object({ groupId: text, tone: z.enum(BLOCK_OPTIONS.tone.values) }))

  const schemas: Record<string, z.ZodType<OptionalMayBeUndefined<PageSection>>> = {
    'section.hero': z.object({
      __component: z.literal('section.hero'),
      ...optionInputShape('section.hero'),
      group,
      ...headFields,
      blockId: optional(text),
      variant: variant(['centered', 'split', 'full-bleed']),
      title: text,
      text: optional(text),
      // A badge renders only with a text: one without is dropped whole, and an icon the catalogue cannot name drops itself alone
      badge: optional(z.object({ text, icon: optional(text.regex(ICON_NAME)) })),
      primaryLink: optional(link),
      secondaryLink: optional(link),
      media: optional(media),
      background: optional(media),
    }),
    'section.feature-grid': z.object({
      __component: z.literal('section.feature-grid'),
      ...optionInputShape('section.feature-grid'),
      group,
      ...headFields,
      blockId: optional(text),
      variant: variant(['grid', 'list', 'bento', 'numbered']),
      title: optional(text),
      text: optional(text),
      // An icon that is not a name (the upload stored before the field changed type) drops itself alone, and so does each badge without a label
      items: list(z.object({
        itemId: optional(text),
        icon: optional(text.regex(ICON_NAME)),
        title: text,
        text: optional(text),
        link: optional(link),
        badges: optional(list(z.object({ label: text, icon: optional(text.regex(ICON_NAME)), customIcon: optional(media), url: optional(linkUrl) }))),
      })),
    }),
    'section.media-showcase': z.object({
      __component: z.literal('section.media-showcase'),
      ...optionInputShape('section.media-showcase'),
      group,
      blockId: optional(text),
      variant: variant(['left', 'right', 'stacked']),
      eyebrow: optional(text),
      title: optional(text),
      text: optional(markdown),
      // A bullet without a text is dropped alone, and an icon the catalogue cannot name leaves its bullet without one
      bullets: optional(list(z.object({ itemId: optional(text), text, icon: optional(text.regex(ICON_NAME)) }))),
      media,
      link: optional(link),
    }).transform(({ text: rendered, ...rest }) => ({ ...rest, ...(rendered && { html: rendered }) })),
    'section.stats': z.object({
      __component: z.literal('section.stats'),
      ...optionInputShape('section.stats'),
      group,
      ...headFields,
      blockId: optional(text),
      variant: variant(['row', 'cards']),
      title: optional(text),
      items: list(z.object({ itemId: optional(text), value: text, label: text })),
    }),
    'section.logo-cloud': z.object({
      __component: z.literal('section.logo-cloud'),
      ...optionInputShape('section.logo-cloud'),
      group,
      ...headFields,
      blockId: optional(text),
      variant: variant(['row', 'marquee']),
      title: optional(text),
      logos: list(z.object({ itemId: optional(text), image: media, name: text, url: optional(httpUrl) })),
    }),
    'section.testimonials': z.object({
      __component: z.literal('section.testimonials'),
      ...optionInputShape('section.testimonials'),
      group,
      ...headFields,
      blockId: optional(text),
      variant: variant(['single', 'grid']),
      title: optional(text),
      items: list(z.object({
        itemId: optional(text),
        quote: text,
        author: text,
        role: optional(text),
        avatar: optional(media),
        // Strapi checks `min` and the URL format on publish only: a draft may hold a value that is dropped alone here
        sourceUrl: optional(httpUrl),
        logo: optional(media),
        rating: optional(z.number().int().min(1).max(5)),
      })),
    }),
    'section.pricing': z.object({
      __component: z.literal('section.pricing'),
      ...optionInputShape('section.pricing'),
      group,
      ...headFields,
      blockId: optional(text),
      variant: variant(['cards', 'table']),
      title: optional(text),
      text: optional(text),
      plans: list(z.object({
        itemId: optional(text),
        name: text,
        // The old shape: retired once micelio-cms moves it to `prices` and `featureItems`, so a plan may have neither (bogd3v/micelio-cms#469)
        price: optional(text),
        period: optional(text),
        features: optional(z.string()).transform(features => (features ?? '').split('\n').map(line => line.trim()).filter(Boolean)),
        // `icon` leaves here as the marker the page draws, so the sprite of a client-side navigation finds it (`iconRequestsIn`): a cross says what the plan lacks, whatever its icon
        featureItems: optional(list(z.object({
          itemId: optional(text),
          text,
          included: optional(z.boolean()).transform(included => included !== false),
          icon: optional(text.regex(ICON_NAME)),
        }).transform(({ icon, ...item }) => ({ ...item, icon: item.included ? icon ?? 'check' : 'x' })))),
        prices: optional(list(z.object({ period: z.enum(['month', 'year', 'once']), amount: text }))),
        currency: optional(text.regex(/^[A-Z]{3}$/)),
        priceNote: optional(text),
        highlightLabel: optional(text),
        link: optional(link),
        recommended: z.boolean().catch(false),
      })),
    }),
    'section.faq': z.object({
      __component: z.literal('section.faq'),
      ...optionInputShape('section.faq'),
      group,
      ...headFields,
      blockId: optional(text),
      variant: variant(['list', 'two-columns']),
      title: optional(text),
      items: list(z.object({ itemId: optional(text), question: text, answer: markdown, defaultOpen: z.boolean().catch(false) }).transform(({ answer, ...rest }) => ({ ...rest, html: answer }))),
    }),
    'section.cta': z.object({
      __component: z.literal('section.cta'),
      ...optionInputShape('section.cta'),
      group,
      ...headFields,
      blockId: optional(text),
      variant: variant(['banner', 'card']),
      title: text,
      text: optional(text),
      primaryLink: optional(link),
      secondaryLink: optional(link),
      media: optional(media),
    }),
    'section.post-list': z.object({
      __component: z.literal('section.post-list'),
      ...optionInputShape('section.post-list'),
      group,
      ...headFields,
      blockId: optional(text),
      variant: variant(['cards', 'list', 'featured']),
      title: optional(text),
      showExcerpt: optional(z.boolean()),
      sort: optional(z.enum(['newest', 'oldest', 'alphabetical'])),
      category: slugRelation,
      tag: slugRelation,
      count: z.number().catch(POST_LIST_DEFAULT).transform(count => Math.min(POST_LIST_MAX, Math.max(POST_LIST_MIN, Math.trunc(count)))),
    }).transform((section): OptionalMayBeUndefined<PostListSection> => {
      // The CMS refuses both; if one gets through, the category wins
      const { tag, ...rest } = section
      return { ...rest, ...(section.category ? {} : { tag }), posts: [] }
    }),
    'section.newsletter': z.object({
      __component: z.literal('section.newsletter'),
      ...optionInputShape('section.newsletter'),
      group,
      ...headFields,
      blockId: optional(text),
      variant: variant(['inline', 'card']),
      title: optional(text),
      text: optional(text),
      buttonLabel: optional(text),
      consentText: optional(text),
      successMessage: optional(text),
      placeholder: optional(text),
    }),
    'section.rich-text': z.object({
      __component: z.literal('section.rich-text'),
      ...optionInputShape('section.rich-text'),
      blockId: optional(text),
      body: markdown,
    }).transform(({ body, ...rest }) => ({ ...rest, html: body })),
    'shared.rich-text': z.object({
      __component: z.literal('shared.rich-text'),
      blockId: optional(text),
      body: markdown,
    }).transform(({ body, ...rest }) => ({ ...rest, html: body })),
    // A reference to a reusable block (ADR 0022, section 1): it has no options and no content, so only the target's document id is kept
    'section.reusable': z.object({
      __component: z.literal('section.reusable'),
      blockId: optional(text),
      group,
      reusableBlock: optional(z.object({ documentId: text }).transform(({ documentId }) => ({ documentId }))),
    }),
    'shared.code': z.object({
      __component: z.literal('shared.code'),
      ...optionInputShape('shared.code'),
      blockId: optional(text),
      // Not trimmed: the first line keeps its indentation. A block with no code is left out
      code: z.string().refine(code => code.trim() !== ''),
      language: optional(z.enum(CODE_LANGUAGES)),
      filename: optional(text),
      highlight: z.unknown().optional().transform(highlightLines).transform(lines => lines?.length ? lines : undefined),
      caption: optional(text),
    }).transform(section => ({ ...section, lines: highlightCodeLines(section.code, section.language) })),
    'shared.table': z.object({
      __component: z.literal('shared.table'),
      ...optionInputShape('shared.table'),
      blockId: optional(text),
      caption: optional(text),
      // Every column is kept, whatever it holds: dropping one would move the cells under another header. A table with none is left out
      columns: z.array(z.object({ itemId: optional(text), label: optional(text), align: optional(z.enum(['start', 'center'])) })).min(1),
      rows: z.array(z.object({ itemId: optional(text), cells: z.unknown().transform(tableCells) })).catch([]),
      headerColumn: optional(z.boolean()),
    }),
    'shared.tabs': z.object({
      __component: z.literal('shared.tabs'),
      ...optionInputShape('shared.tabs'),
      blockId: optional(text),
      variant: variant(['tabs', 'pills']),
      items: list(z.object({ itemId: optional(text), label: text, body: markdown, icon: optional(text.regex(ICON_NAME)) }).transform(({ body, ...rest }) => ({ ...rest, html: body }))),
    }),
    'shared.callout': z.object({
      __component: z.literal('shared.callout'),
      ...optionInputShape('shared.callout'),
      blockId: optional(text),
      kind: variant(['note', 'tip', 'warning', 'danger']),
      title: optional(text),
      body: markdown,
      icon: optional(z.string()),
    }).transform(({ body, icon, ...rest }) => ({ ...rest, html: body, icon: calloutIcon(rest.kind, icon) })),
    'section.gallery': z.object({
      __component: z.literal('section.gallery'),
      ...optionInputShape('section.gallery'),
      group,
      ...headFields,
      blockId: optional(text),
      variant: variant(['grid', 'masonry', 'slider']),
      title: optional(text),
      // `items` carry a caption and a credit; `images` are the plain files stored before them. A list that has nothing valid drops itself, and the section needs one of the two
      items: optional(list(z.object({ itemId: optional(text), file: media, caption: optional(text), credit: optional(imageCredit) }))),
      images: optional(list(media)),
    }).refine(section => Boolean(section.items?.length || section.images?.length), 'No pictures'),
    'section.scene': z.object({
      __component: z.literal('section.scene'),
      ...optionInputShape('section.scene'),
      group,
      ...headFields,
      blockId: optional(text),
      variant: variant(['background', 'inline']),
      // Binary glTF only: a .gltf names external buffers the island would not fetch (ADR 0006, amendment of #246)
      model: media.refine(file => isGlbUrl(file.url), 'Not a .glb file'),
      poster: media,
      alt: text,
      title: optional(text),
      text: optional(text),
    }),
  }
  return schemas
}

/** One section, or null when its component is unknown or it fails its schema. */
export function parseSection(raw: unknown, context: PageContext): PageSection | null {
  const section = parseWith(raw, sectionSchemas(context, sharedSchemas(context)))
  return section && asInterface<PageSection>(section)
}

/**
 * The one block of a reusable block's entry, as the CMS answers it (its `blocks` dynamic zone), parsed into a reference's `block` (ADR 0022, section 1).
 *
 * @remarks
 * Null when the entry has no `blocks` list of exactly one block, when that block is a reference (one level), carries a `group` key (the reference holds it) or fails its section schema. The caller reads the target's published version in the page's locale.
 */
export function parseReusableTarget(entry: unknown, context: PageContext): ReusableTarget | null {
  const blocks = entry && typeof entry === 'object' ? (entry as { blocks?: unknown }).blocks : undefined
  if (!Array.isArray(blocks) || blocks.length !== 1) return null
  const raw: unknown = blocks[0]
  if (!raw || typeof raw !== 'object' || ('group' in raw && raw.group !== null && raw.group !== undefined)) return null
  const section = parseSection(raw, context)
  if (!section || section.__component === 'section.reusable') return null
  // The parse leaves `group` as an undefined key on a block that has none; the target carries no such key
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- `section` without its `group` key and, by the line above, not a reference, which `fromEntries` cannot say
  return Object.fromEntries(Object.entries(section).filter(([key]) => key !== 'group')) as ReusableTarget
}

function parseWith<T>(raw: unknown, schemas: Record<string, z.ZodType<T>>): T | null {
  const component = raw && typeof raw === 'object' ? (raw as { __component?: unknown }).__component : undefined
  if (typeof component !== 'string') return null
  const schema = Object.hasOwn(schemas, component) ? schemas[component] : undefined
  if (!schema) return null
  const parsed = schema.safeParse(raw)
  return parsed.success ? parsed.data : null
}

const translation = z.object({
  slug: z.string().regex(PAGE_SLUG_PATTERN),
  locale: z.enum(Locale),
})

function pageHeader(seo: ReturnType<typeof sharedSchemas>['seo']) {
  return z.object({
    documentId: text,
    title: text,
    slug: z.string().regex(PAGE_SLUG_PATTERN),
    locale: optional(z.enum(Locale)),
    seo: optional(seo),
    sections: z.array(z.unknown()).nullish(),
    localizations: z.array(z.unknown()).nullish(),
  })
}

/** The Playground block of a page draft: its language and its saved code, which `micelio:run` runs. The block's other fields stay in the CMS. */
const draftPlayground = z.object({
  __component: z.literal('shared.playground'),
  runtime: text,
  code: z.string().min(1),
  setup: optional(z.string()),
}).transform(({ setup, ...rest }): DraftPlaygroundSection => ({ ...rest, position: 0, ...(setup && { setup }) }))

function parsePageWith<T extends OptionalMayBeUndefined<DraftPageSection>>(data: unknown, context: PageContext, extra: Record<string, z.ZodType<T>>, place?: (section: T, position: number, raw: unknown) => T): (OptionalMayBeUndefined<Omit<Page, 'sections'>> & { sections: T[] }) | null {
  const shared = sharedSchemas(context)
  const header = pageHeader(shared.seo).safeParse(data)
  if (!header.success) return null
  const { sections, localizations, seo: pageSeo, ...rest } = header.data
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- `T` is a page section, or one with what `extra` adds: the caller names both
  const schemas = { ...sectionSchemas(context, shared), ...extra } as Record<string, z.ZodType<T>>
  return {
    ...rest,
    ...(pageSeo && { seo: pageSeo }),
    sections: (sections ?? []).flatMap((section, position) => {
      const parsed = parseWith(section, schemas)
      return parsed ? [place ? place(parsed, position, section) : parsed] : []
    }),
    translations: (localizations ?? []).flatMap((entry) => {
      const parsed = translation.safeParse(entry)
      return parsed.success ? [parsed.data] : []
    }),
  }
}

/**
 * Strapi's page, validated: an invalid or unknown section is dropped alone, never the page.
 * Null when the page itself has no title or slug.
 */
export function parsePage(data: unknown, context: PageContext): Page | null {
  const page = parsePageWith<OptionalMayBeUndefined<PageSection>>(data, context, {})
  return page && asInterface<Page>(page)
}

/**
 * Strapi's page draft, validated as `parsePage` does, and keeping the Playground blocks (`shared.playground`) that have a language and code, which `micelio:run` runs.
 *
 * @param options - `targets` sets the `block` of each reference (`section.reusable`) from the reusable block its relation carries, with `parseReusableTarget`. The draft route asks for it only for the copy of a grant bound to a reference, whose reusable block is the block's draft (ADR 0019, amendment of 2026-11-23); a reference whose block does not parse keeps none and draws nothing.
 *
 * @remarks
 * Only the draft route calls it: the public page never carries a Playground block, nor a reusable block's draft.
 */
export function parseDraftPage(data: unknown, context: PageContext, options: { targets?: boolean } = {}): DraftPage | null {
  // A Playground block keeps its place in the CMS's list, which a section dropped before it does not shift (`micelio:run` addresses it so)
  const page = parsePageWith<OptionalMayBeUndefined<DraftPageSection>>(data, context, { 'shared.playground': draftPlayground }, (section, position, raw) => {
    if (section.__component === 'shared.playground') return { ...section, position }
    if (!options.targets || section.__component !== 'section.reusable') return section
    const block = parseReusableTarget(fieldOf(raw, 'reusableBlock'), context)
    return block ? { ...section, block } : section
  })
  return page && asInterface<DraftPage>(page)
}
