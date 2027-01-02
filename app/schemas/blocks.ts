import { z } from 'zod'
import { SLUG_PATTERN } from '~/constants/slug'
import type {
  StrapiBlock,
  StrapiCode,
  StrapiTable,
  StrapiTableColumn,
  StrapiTableRow,
  StrapiTab,
  StrapiTabs,
  StrapiContact,
  StrapiContactLink,
  StrapiFact,
  StrapiImageCredit,
  StrapiItem,
  StrapiLink,
  StrapiMedia,
  StrapiMediaFile,
  StrapiOpenSource,
  StrapiPlayground,
  StrapiPrinciples,
  StrapiProfile,
  StrapiProject,
  StrapiProjects,
  StrapiQuote,
  StrapiRichText,
  StrapiSlide,
  StrapiSlider,
  StrapiGallery,
  StrapiStatement,
  StrapiTechItem,
  StrapiBadge,
  StrapiTopic,
  StrapiTopics,
} from '~/interfaces/strapi-blocks'
import type { StrapiAbout, StrapiAboutResponse } from '~/interfaces/strapi-about'
import type { StrapiMediaRef } from '~/interfaces/strapi-post'
import type { StrapiMetaSocial, StrapiSEO } from '~/interfaces/strapi-seo'
import { CODE_LANGUAGES } from '~/helpers/highlight'
import { optionResponseShape } from './blockOptions'
import { calloutBlockSchema } from './callout'
import { responseSchema } from './response'

// Everything an article carries besides its own fields: images, SEO and the dynamic-zone blocks, with the About sections the block union includes.
// The routes rebuild each one from the allow-lists of `publicShapes` (server/lib/publicShapes.ts), so objects are strict

/** An upload as a block, a slide or a slider file carries it. */
const mediaFileSchema = responseSchema<StrapiMediaFile>()(
  z.strictObject({
    id: z.int().optional(),
    documentId: z.string().optional(),
    url: z.string(),
    alternativeText: z.string().nullish(),
    caption: z.string().nullish(),
    width: z.int().nullish(),
    height: z.int().nullish(),
  }).meta({ id: 'StrapiMediaFile', description: 'An upload of a block, a slide or a slider: a `/uploads/` path or an absolute URL, with its text and size when the CMS has them.' }),
)

/** An image of an article or an author. */
export const mediaRefSchema = responseSchema<StrapiMediaRef>()(
  z.strictObject({
    id: z.int().optional(),
    documentId: z.string().optional(),
    url: z.string(),
    alternativeText: z.string().nullish(),
    caption: z.string().nullish(),
    width: z.int().nullish(),
    height: z.int().nullish(),
  }).meta({ id: 'StrapiMediaRef', description: 'An image of an article or an author: a `/uploads/` path or an absolute URL, with its text and size when the CMS has them.' }),
)

/** The credit line of an image. */
export const imageCreditSchema = responseSchema<StrapiImageCredit>()(
  z.strictObject({
    id: z.int().optional(),
    kind: z.enum(['photo', 'illustration', 'diagram', 'screenshot']),
    author: z.string().nullish(),
    authorUrl: z.string().nullish(),
    source: z.string().nullish(),
    sourceUrl: z.string().nullish(),
    license: z.enum(['own-work', 'cc0', 'public-domain', 'cc-by-4.0', 'cc-by-sa-4.0', 'cc-by-nc-4.0', 'unsplash', 'permission', 'other']),
    licenseUrl: z.string().nullish(),
    modifications: z.string().nullish(),
  }).meta({ id: 'StrapiImageCredit', description: 'Who made an image, where it comes from and under which licence.' }),
)

/** A share override of the SEO component; the allow-list of `publicShapes` drops it, so the route never sends one. */
const metaSocialSchema = responseSchema<StrapiMetaSocial>()(
  z.strictObject({
    id: z.int(),
    socialNetwork: z.enum(['Facebook', 'Twitter']),
    title: z.string(),
    description: z.string(),
    image: z.strictObject({ data: z.strictObject({ attributes: z.strictObject({ url: z.string(), alternativeText: z.string().nullish() }) }) }).optional(),
  }).meta({ id: 'StrapiMetaSocial', description: 'A social share override of the SEO component. The route does not send it.' }),
)

/** The SEO component of an entry. */
export const seoSchema = responseSchema<StrapiSEO>()(
  z.strictObject({
    id: z.int(),
    metaTitle: z.string(),
    metaDescription: z.string(),
    metaImage: z.strictObject({
      url: z.string().optional(),
      alternativeText: z.string().nullish(),
      data: z.strictObject({
        attributes: z.strictObject({ url: z.string(), alternativeText: z.string().nullish(), width: z.int().optional(), height: z.int().optional() }),
      }).optional(),
    }).nullish(),
    metaSocial: z.array(metaSocialSchema).optional().meta({ description: 'Never sent: the allow-list leaves it out.' }),
    keywords: z.string().nullish(),
    metaRobots: z.string().nullish(),
    // JSON-LD passes through as the editors wrote it: an object, an array of objects, or null when empty
    structuredData: z.union([z.record(z.string(), z.unknown()), z.array(z.unknown())]).nullish(),
    metaViewport: z.string().nullish().meta({ description: 'Never sent: the allow-list leaves it out.' }),
    canonicalURL: z.string().nullish(),
  }).meta({ id: 'StrapiSEO', description: 'The SEO component of an entry: titles, share image, robots and optional JSON-LD.' }),
)

/** The slug of a category: any slug of the CMS, checked by shape only (ADR 0016, section 7). */
const categorySlugSchema = z.string().regex(SLUG_PATTERN)

// The About sections: the route rebuilds each one from the allow-list of `aboutBlocks` (server/lib/publicShapes.ts), so every object is strict

/** A label and value pair of a profile or a project. */
const factSchema = responseSchema<StrapiFact>()(
  z.strictObject({ id: z.int(), label: z.string(), value: z.string(), mono: z.boolean().nullish() }).meta({ id: 'StrapiFact', description: 'A label and value pair, shown as a definition list item.' }),
)

/** The symbols a response carries for the icons it uses (ADR 0021): symbol id to `<symbol>` markup. */
export const iconSymbolsSchema = z.record(z.string(), z.string()).meta({ id: 'IconSymbols', description: 'The `<symbol>` of each icon the response uses, by symbol id (`myc-i-<name>`), for a client-side navigation to add to the page\'s sprite. Absent when the response uses no icon.' })

/** A link button of an About section. */
const linkSchema = responseSchema<StrapiLink>()(
  z.strictObject({ id: z.int(), label: z.string(), url: z.string(), variant: z.enum(['primary', 'secondary', 'text']) }).meta({ id: 'StrapiLink', description: 'A link button: an absolute URL or a path, and its style.' }),
)

/** A principle, or a step of the open source guide. */
const itemSchema = responseSchema<StrapiItem>()(
  z.strictObject({ id: z.int(), title: z.string().nullish(), text: z.string(), html: z.string().optional() }).meta({ id: 'StrapiItem', description: 'A principle or a guide step; `html` is the rendered `text` of a guide step.' }),
)

/** A topic with the category it belongs to. */
const topicSchema = responseSchema<StrapiTopic>()(
  z.strictObject({ id: z.int(), category: categorySlugSchema, title: z.string(), description: z.string().nullish() }).meta({ id: 'StrapiTopic', description: 'A topic card and the slug of the category that sets its colour.' }),
)

/** A technology in the stack of a project. */
const techItemSchema = responseSchema<StrapiTechItem>()(
  z.strictObject({ id: z.int(), name: z.string() }).meta({ id: 'StrapiTechItem', description: 'A technology of a project stack.' }),
)

/** A badge of a project. */
const badgeSchema = responseSchema<StrapiBadge>()(
  z.strictObject({
    id: z.int(),
    label: z.string(),
    icon: z.string().nullish().meta({ description: 'A name of the icon catalogue, decorative beside the label.' }),
    customIcon: mediaFileSchema.nullish(),
    url: z.string().nullish().meta({ description: 'An http(s) or `mailto:` URL, or a path on the site: the badge is a link.' }),
  }).meta({ id: 'StrapiBadge', description: 'A badge of a project: a short label with an optional icon or image and an optional address.' }),
)

/** A project card. */
const projectSchema = responseSchema<StrapiProject>()(
  z.strictObject({
    id: z.int(),
    eyebrow: z.string().nullish(),
    meta: z.string().nullish(),
    title: z.string(),
    description: z.string().nullish(),
    facts: z.array(factSchema).optional(),
    stack: z.array(techItemSchema).optional(),
    badges: z.array(badgeSchema).optional(),
    links: z.array(linkSchema).optional(),
    featured: z.boolean().nullish(),
    visual: z.enum(['none', 'fediverse', 'palette']),
    visualCaption: z.string().nullish(),
  }).meta({ id: 'StrapiProject', description: 'A project card of the projects section.' }),
)

/** A social profile of the contact section. */
const contactLinkSchema = responseSchema<StrapiContactLink>()(
  z.strictObject({ id: z.int(), network: z.string(), handle: z.string(), url: z.string() }).meta({ id: 'StrapiContactLink', description: 'A social account: its network, handle and URL.' }),
)

/** The profile section (`about.profile`). */
const profileSchema = responseSchema<StrapiProfile>()(
  z.strictObject({
    id: z.int(),
    __component: z.literal('about.profile'),
    eyebrow: z.string().nullish(),
    title: z.string(),
    lead: z.string().nullish(),
    facts: z.array(factSchema).optional(),
    links: z.array(linkSchema).optional(),
    photo: mediaFileSchema.nullish(),
    plateLabel: z.string().nullish(),
    plateCoordinates: z.string().nullish(),
    caption: z.string().nullish(),
  }).meta({ id: 'AboutProfile', description: 'The profile section: a title, a lead, facts and a photo on a plate.' }),
)

/** The statement section (`about.statement`). */
const statementSchema = responseSchema<StrapiStatement>()(
  z.strictObject({ id: z.int(), __component: z.literal('about.statement'), eyebrow: z.string().nullish(), statement: z.string(), body: z.string().nullish() }).meta({ id: 'AboutStatement', description: 'A statement with an optional body text.' }),
)

/** The topics section (`about.topics`). */
const topicsSchema = responseSchema<StrapiTopics>()(
  z.strictObject({
    id: z.int(),
    __component: z.literal('about.topics'),
    eyebrow: z.string().nullish(),
    title: z.string().nullish(),
    intro: z.string().nullish(),
    topics: z.array(topicSchema).optional(),
    footnoteLabel: z.string().nullish(),
    footnote: z.string().nullish(),
  }).meta({ id: 'AboutTopics', description: 'One card per topic, with an optional footnote.' }),
)

/** The projects section (`about.projects`). */
const projectsSchema = responseSchema<StrapiProjects>()(
  z.strictObject({
    id: z.int(),
    __component: z.literal('about.projects'),
    anchor: z.string().nullish(),
    eyebrow: z.string().nullish(),
    title: z.string().nullish(),
    intro: z.string().nullish(),
    projects: z.array(projectSchema).optional(),
  }).meta({ id: 'AboutProjects', description: 'The project cards.' }),
)

/** The principles section (`about.principles`). */
const principlesSchema = responseSchema<StrapiPrinciples>()(
  z.strictObject({ id: z.int(), __component: z.literal('about.principles'), eyebrow: z.string().nullish(), title: z.string().nullish(), principles: z.array(itemSchema).optional() }).meta({ id: 'AboutPrinciples', description: 'A numbered list of principles.' }),
)

/** The open source section (`about.open-source`). */
const openSourceSchema = responseSchema<StrapiOpenSource>()(
  z.strictObject({
    id: z.int(),
    __component: z.literal('about.open-source'),
    eyebrow: z.string().nullish(),
    text: z.string().nullish(),
    code: z.string().nullish(),
    guideTitle: z.string().nullish(),
    guide: z.array(itemSchema).optional(),
  }).meta({ id: 'AboutOpenSource', description: 'A text, a shell command and a guide.' }),
)

/** The contact section (`about.contact`). */
const contactSchema = responseSchema<StrapiContact>()(
  z.strictObject({
    id: z.int(),
    __component: z.literal('about.contact'),
    eyebrow: z.string().nullish(),
    title: z.string().nullish(),
    fediverseLabel: z.string().nullish(),
    fediverseHandle: z.string().nullish(),
    fediverseLink: linkSchema.nullish(),
    extraLink: linkSchema.nullish(),
    socials: z.array(contactLinkSchema).optional(),
  }).meta({ id: 'AboutContact', description: 'A fediverse handle and links.' }),
)

// Every block is rebuilt from the allow-lists of `publicShapes` (server/lib/publicShapes.ts), so objects are strict. The server drops a block with an unknown `__component`, so the union is closed

/** A Markdown text block (`shared.rich-text`). */
const richTextSchema = responseSchema<StrapiRichText>()(
  z.strictObject({ id: z.int(), __component: z.literal('shared.rich-text'), blockId: z.string().nullish(), body: z.string().nullable(), html: z.string().optional() }).meta({ id: 'RichTextBlock', description: 'Markdown as stored, and its sanitized HTML.' }),
)

/** A quote block (`shared.quote`). */
const quoteSchema = responseSchema<StrapiQuote>()(
  z.strictObject({ id: z.int(), __component: z.literal('shared.quote'), blockId: z.string().nullish(), ...optionResponseShape('shared.quote'), body: z.string().nullable(), html: z.string().optional(), title: z.string().nullish() }).meta({ id: 'QuoteBlock', description: 'A quote in Markdown, its inline HTML and the attribution.' }),
)

/** An image block (`shared.media`). */
const mediaBlockSchema = responseSchema<StrapiMedia>()(
  z.strictObject({ id: z.int(), __component: z.literal('shared.media'), blockId: z.string().nullish(), ...optionResponseShape('shared.media'), file: mediaFileSchema.nullable(), caption: z.string().nullish(), credit: imageCreditSchema.nullish() }).meta({ id: 'MediaBlock', description: 'An image with its caption and credit.' }),
)

/** A playground block (`shared.playground`). */
const playgroundSchema = responseSchema<StrapiPlayground>()(
  z.strictObject({
    id: z.int(),
    __component: z.literal('shared.playground'),
    blockId: z.string().nullish(),
    ...optionResponseShape('shared.playground'),
    runtime: z.string(),
    code: z.string(),
    expectedOutput: z.string().nullish(),
    setup: z.string().nullish(),
    caption: z.string().nullish(),
  }).meta({ id: 'PlaygroundBlock', description: 'Code with its runtime and expected output; `python`, `sql` and `javascript` can run.' }),
)

/** A code block (`shared.code`). */
const codeSchema = responseSchema<StrapiCode>()(
  z.strictObject({
    id: z.int(),
    __component: z.literal('shared.code'),
    blockId: z.string().nullish(),
    ...optionResponseShape('shared.code'),
    code: z.string().nullish(),
    language: z.enum(CODE_LANGUAGES).nullish().meta({ description: 'One of the languages the server\'s highlighter registers; the list is read from the highlighter.' }),
    filename: z.string().nullish(),
    highlight: z.array(z.int().min(1)).nullish().meta({ description: 'The numbers of the lines to mark, from 1.' }),
    caption: z.string().nullish(),
    lines: z.array(z.string()).optional().meta({ description: 'The sanitized HTML of each line of `code`, highlighted as `language`; set on the server.' }),
  }).meta({ id: 'CodeBlock', description: 'Code with a file name, highlighted lines and a caption, highlighted on the server.' }),
)

/** A column of a table block. */
const tableColumnSchema = responseSchema<StrapiTableColumn>()(
  z.strictObject({ id: z.int().optional(), itemId: z.string().nullish(), label: z.string().nullish(), align: z.enum(['start', 'center']).nullish() }).meta({ id: 'StrapiTableColumn', description: 'A column of a table: its header label and how its cells align.' }),
)

/** A row of a table block. */
const tableRowSchema = responseSchema<StrapiTableRow>()(
  z.strictObject({ id: z.int().optional(), itemId: z.string().nullish(), cells: z.array(z.string()).nullish() }).meta({ id: 'StrapiTableRow', description: 'A row of a table: one string for each column.' }),
)

/** A table block (`shared.table`). */
const tableSchema = responseSchema<StrapiTable>()(
  z.strictObject({
    id: z.int(),
    __component: z.literal('shared.table'),
    blockId: z.string().nullish(),
    ...optionResponseShape('shared.table'),
    caption: z.string().nullish(),
    columns: z.array(tableColumnSchema).nullish(),
    rows: z.array(tableRowSchema).nullish(),
    headerColumn: z.boolean().nullish(),
  }).meta({ id: 'TableBlock', description: 'A table of data with a caption and header cells.' }),
)

/** One tab of a tabs block. */
const tabSchema = responseSchema<StrapiTab>()(
  z.strictObject({ id: z.int().optional(), itemId: z.string().nullish(), label: z.string().nullish(), body: z.string().nullish(), icon: z.string().nullish(), html: z.string().optional() }).meta({ id: 'StrapiTab', description: 'A tab: its label, the Markdown of its panel as stored with its sanitized HTML, and the name of its icon.' }),
)

/** A tabs block (`shared.tabs`). */
const tabsSchema = responseSchema<StrapiTabs>()(
  z.strictObject({
    id: z.int(),
    __component: z.literal('shared.tabs'),
    blockId: z.string().nullish(),
    ...optionResponseShape('shared.tabs'),
    variant: z.enum(['tabs', 'pills']).nullish(),
    items: z.array(tabSchema).nullish(),
  }).meta({ id: 'TabsBlock', description: 'Panels of text behind a row of tabs.' }),
)

/** One slide of a slider. */
const slideSchema = responseSchema<StrapiSlide>()(
  z.strictObject({ id: z.int().optional(), itemId: z.string().nullish(), file: mediaFileSchema, caption: z.string().nullish(), credit: imageCreditSchema.nullish() }).meta({ id: 'StrapiSlide', description: 'A slide with its own caption and credit.' }),
)

/** A slider block (`shared.slider`). */
const sliderSchema = responseSchema<StrapiSlider>()(
  z.strictObject({ id: z.int(), __component: z.literal('shared.slider'), blockId: z.string().nullish(), ...optionResponseShape('shared.slider'), items: z.array(slideSchema).nullish(), files: z.array(mediaFileSchema).nullish() }).meta({ id: 'SliderBlock', description: 'Slides, or plain uploads when there are none.' }),
)

/** A gallery (`section.gallery`) in the zone of an article or of the About page. */
const galleryBlockSchema = responseSchema<StrapiGallery>()(
  z.strictObject({
    id: z.int(),
    __component: z.literal('section.gallery'),
    blockId: z.string().nullish(),
    ...optionResponseShape('section.gallery'),
    variant: z.enum(['grid', 'masonry', 'slider']).nullish(),
    eyebrow: z.string().nullish(),
    anchor: z.string().nullish(),
    title: z.string().nullish(),
    items: z.array(slideSchema).nullish(),
    images: z.array(mediaFileSchema).nullish(),
  }).meta({ id: 'GalleryBlock', description: 'A grid, a masonry or a slider of pictures: `items` with a caption and a credit each, or `images` when there are none.' }),
)

/**
 * Any block of a dynamic zone, by `__component`.
 *
 * @remarks
 * An article carries the `shared.*` ones only, but `RawStrapiArticle.blocks` is typed with the whole `StrapiBlock` union, so the article schema accepts the `about.*` ones too.
 */
export const strapiBlockSchema = responseSchema<StrapiBlock>()(
  z.discriminatedUnion('__component', [
    richTextSchema,
    quoteSchema,
    mediaBlockSchema,
    playgroundSchema,
    codeSchema,
    tableSchema,
    tabsSchema,
    calloutBlockSchema,
    sliderSchema,
    galleryBlockSchema,
    profileSchema,
    statementSchema,
    topicsSchema,
    projectsSchema,
    principlesSchema,
    openSourceSchema,
    contactSchema,
  ]).meta({ id: 'StrapiBlock', description: 'A block of a dynamic zone, discriminated by `__component`.' }),
)

/**
 * The About page (`GET /api/about`).
 *
 * @remarks
 * Rebuilt from the allow-list `aboutShape`, so unknown keys are rejected. The CMS sends `title: null` for an untitled page and `seo: null` for an empty SEO component.
 */
export const aboutSchema = responseSchema<StrapiAbout>()(
  z.strictObject({
    id: z.int(),
    documentId: z.string(),
    title: z.string().nullable(),
    locale: z.string(),
    seo: seoSchema.nullish(),
    blocks: z.array(strapiBlockSchema),
  }).meta({ id: 'StrapiAbout', description: 'The About page with its blocks, Markdown already rendered to sanitized HTML.' }),
)

/** The About page as `GET /api/about` sends it: the page, with the symbols of its icons when its blocks use some. */
export const aboutResponseSchema = responseSchema<StrapiAboutResponse>()(
  z.strictObject({
    ...aboutSchema.shape,
    iconSymbols: iconSymbolsSchema.optional(),
  }).meta({ id: 'StrapiAboutResponse', description: 'The About page as the route sends it, with `iconSymbols` when its blocks use icons.' }),
)
