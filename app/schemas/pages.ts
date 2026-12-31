import { z } from 'zod'
import { Locale } from '~/interfaces/locale'
import type {
  CtaSection,
  FaqItem,
  FaqSection,
  FeatureBadge,
  FeatureGridSection,
  FeatureItem,
  GalleryItem,
  GallerySection,
  HeroBadge,
  HeroSection,
  LogoCloudSection,
  LogoItem,
  MediaBullet,
  MediaShowcaseSection,
  NewsletterSection,
  Page,
  PageResponse,
  PageLink,
  PageMedia,
  PageSection,
  PageSeo,
  PostListSection,
  PlanFeature,
  PlanPrice,
  PricingPlan,
  PricingSection,
  CodeSection,
  TableColumn,
  TableRow,
  TableSection,
  TabItem,
  TabsSection,
  ProseSection,
  ReusableSection,
  ReusableTarget,
  RichTextSection,
  SectionGroup,
  SceneSection,
  StatItem,
  StatsSection,
  TestimonialItem,
  TestimonialsSection,
} from '~/interfaces/page'
import type { PostTranslation } from '~/interfaces/strapi-post'
import { BLOCK_OPTIONS } from '~/interfaces/block-options'
import { CODE_LANGUAGES } from '~/helpers/highlight'
import { optionResponseShape } from './blockOptions'
import { iconSymbolsSchema, imageCreditSchema } from './blocks'
import { calloutSectionSchema } from './callout'
import { postListItemSchema } from './posts'
import { responseSchema } from './response'

// What `GET /api/pages/{slug}` sends: the output of `parsePage` (server/schemas/page.ts), which rebuilds the page key by key, so every object is strict.
// A section the server dropped is simply absent; `variant` is always present because the server fills the default.

const localeSchema = z.enum(Object.values(Locale))

/** An image, a video or a 3D model file of a page section. */
const pageMediaSchema = responseSchema<PageMedia>()(
  z.strictObject({
    url: z.string().meta({ description: 'A `/uploads/` path, or an http(s) URL on the CMS or a configured media origin.' }),
    alternativeText: z.string().optional(),
    width: z.number().optional(),
    height: z.number().optional(),
    mime: z.string().optional(),
  }).meta({ id: 'PageMedia', description: 'An image, a video or a 3D model file of a page section, validated by the server.' }),
)

/** A link of a page section. */
const pageLinkSchema = responseSchema<PageLink>()(
  z.strictObject({
    label: z.string(),
    url: z.string().meta({ description: 'An http(s) or `mailto:` URL, or a path on the site.' }),
    icon: z.string().optional().meta({ description: 'A name of the icon catalogue.' }),
    iconPosition: z.enum(BLOCK_OPTIONS.iconPosition.values).optional().meta({ description: 'Where the icon sits: `start` when absent, `end`, or `only`, the icon alone with the label as its accessible name.' }),
    external: z.boolean().optional().meta({ description: 'The link leaves the site: rendered with `rel="noopener noreferrer"`.' }),
    download: z.boolean().optional().meta({ description: 'The link downloads a file: rendered with the `download` attribute.' }),
  }).meta({ id: 'PageLink', description: 'A link of a page section, to another page or to an external address.' }),
)

/** The search and share metadata of a page. */
const pageSeoSchema = responseSchema<PageSeo>()(
  z.strictObject({
    metaTitle: z.string(),
    metaDescription: z.string(),
    metaImage: pageMediaSchema.optional(),
    metaRobots: z.string().optional(),
    keywords: z.string().optional(),
    canonicalURL: z.string().optional().meta({ description: 'An absolute http(s) URL on the site\'s own origin.' }),
  }).meta({ id: 'PageSeo', description: 'The search and share metadata of a page, validated by the server.' }),
)

/** The other locale of a page, for hreflang. */
const pageTranslationSchema = responseSchema<PostTranslation>()(
  z.strictObject({ locale: localeSchema, slug: z.string() }).meta({ id: 'PageTranslation', description: 'The same page in another locale.' }),
)

/** The optional eyebrow and anchor of a section that renders a heading (`SectionHeadFields`). */
const sectionHeadShape = {
  eyebrow: z.string().optional().meta({ description: 'A short label above the title.' }),
  anchor: z.string().optional().meta({ description: 'The id of the heading and the target of its self-link: a kebab-case slug, unique in the page.' }),
}

/** The `group` key of a page section: the band it belongs to and the surface of that band (ADR 0022, section 2). */
const groupSchema = responseSchema<SectionGroup>()(
  z.strictObject({
    groupId: z.string().meta({ description: 'An opaque string, unique in the page; consecutive blocks that share it form one band.' }),
    tone: z.enum(BLOCK_OPTIONS.tone.values).meta({ description: 'The surface of the band: `default`, `raised` or `accent`.' }),
  }).meta({ id: 'SectionGroup', description: 'The group key of a page section: consecutive blocks that share a `groupId` form one band on the surface of its `tone`.' }),
)

/** The optional `group` of a section that may be a member of a group. */
const groupShape = {
  group: groupSchema.optional(),
}

const heroBadgeSchema = responseSchema<HeroBadge>()(
  z.strictObject({
    text: z.string(),
    icon: z.string().optional().meta({ description: 'A name of the icon catalogue (ADR 0021), decorative.' }),
  }).meta({ id: 'HeroBadge', description: 'A short label above the title of a hero, with an optional icon.' }),
)

const heroSchema = responseSchema<HeroSection>()(
  z.strictObject({
    __component: z.literal('section.hero'),
    ...optionResponseShape('section.hero'),
    ...groupShape,
    ...sectionHeadShape,
    blockId: z.string().optional(),
    variant: z.enum(['centered', 'split', 'full-bleed']),
    title: z.string(),
    text: z.string().optional(),
    badge: heroBadgeSchema.optional(),
    primaryLink: pageLinkSchema.optional(),
    secondaryLink: pageLinkSchema.optional(),
    media: pageMediaSchema.optional().meta({ description: 'Drawn beside the text by `centered` and `split`; behind it by `full-bleed` when there is no `background`.' }),
    background: pageMediaSchema.optional().meta({ description: 'Drawn behind the text by `full-bleed` only.' }),
  }).meta({ id: 'HeroSection', description: 'The opening section of a page: a title, an optional text, up to two links, a badge, a media and a background.' }),
)

const featureBadgeSchema = responseSchema<FeatureBadge>()(
  z.strictObject({
    label: z.string(),
    icon: z.string().optional().meta({ description: 'A name of the icon catalogue (ADR 0021), decorative.' }),
    customIcon: pageMediaSchema.optional().meta({ description: 'A brand\'s own mark, an uploaded image, decorative; drawn before `icon`.' }),
    url: z.string().optional().meta({ description: 'An http(s) or `mailto:` URL, or a path on the site: the badge is a link.' }),
  }).meta({ id: 'FeatureBadge', description: 'A badge of a feature: a short label with an optional icon and an optional address.' }),
)

const featureItemSchema = responseSchema<FeatureItem>()(
  z.strictObject({
    itemId: z.string().optional(),
    icon: z.string().optional().meta({ description: 'A name of the icon catalogue (ADR 0021), decorative.' }),
    title: z.string(),
    text: z.string().optional(),
    link: pageLinkSchema.optional().meta({ description: 'The link around the title, which is its text: the `label` is not drawn.' }),
    badges: z.array(featureBadgeSchema).optional(),
  }).meta({ id: 'FeatureItem', description: 'One feature of a feature grid.' }),
)

const featureGridSchema = responseSchema<FeatureGridSection>()(
  z.strictObject({
    __component: z.literal('section.feature-grid'),
    ...optionResponseShape('section.feature-grid'),
    ...groupShape,
    ...sectionHeadShape,
    blockId: z.string().optional(),
    variant: z.enum(['grid', 'list', 'bento', 'numbered']),
    title: z.string().optional(),
    text: z.string().optional(),
    items: z.array(featureItemSchema),
  }).meta({ id: 'FeatureGridSection', description: 'A grid, a list, a bento layout or a numbered list of features.' }),
)

const mediaBulletSchema = responseSchema<MediaBullet>()(
  z.strictObject({
    itemId: z.string().optional(),
    text: z.string(),
    icon: z.string().optional().meta({ description: 'A name of the icon catalogue (ADR 0021), decorative.' }),
  }).meta({ id: 'MediaBullet', description: 'One point of a media showcase.' }),
)

const mediaShowcaseSchema = responseSchema<MediaShowcaseSection>()(
  z.strictObject({
    __component: z.literal('section.media-showcase'),
    ...optionResponseShape('section.media-showcase'),
    ...groupShape,
    blockId: z.string().optional(),
    variant: z.enum(['left', 'right', 'stacked']),
    eyebrow: z.string().optional(),
    title: z.string().optional(),
    html: z.string().optional().meta({ description: 'Sanitized HTML of the Markdown text.' }),
    bullets: z.array(mediaBulletSchema).optional(),
    media: pageMediaSchema,
    link: pageLinkSchema.optional(),
  }).meta({ id: 'MediaShowcaseSection', description: 'A media file with a text and an optional list of points beside it.' }),
)

const statItemSchema = responseSchema<StatItem>()(
  z.strictObject({ itemId: z.string().optional(), value: z.string().meta({ description: 'Shown as written, so `12k` or `99%` need no conversion.' }), label: z.string() }).meta({ id: 'StatItem', description: 'One figure of a stats section.' }),
)

const statsSchema = responseSchema<StatsSection>()(
  z.strictObject({
    __component: z.literal('section.stats'),
    ...optionResponseShape('section.stats'),
    ...groupShape,
    ...sectionHeadShape,
    blockId: z.string().optional(),
    variant: z.enum(['row', 'cards']),
    title: z.string().optional(),
    items: z.array(statItemSchema),
  }).meta({ id: 'StatsSection', description: 'A row or a set of cards of figures.' }),
)

const logoItemSchema = responseSchema<LogoItem>()(
  z.strictObject({ itemId: z.string().optional(), image: pageMediaSchema, name: z.string(), url: z.string().optional().meta({ description: 'http(s) only.' }) }).meta({ id: 'LogoItem', description: 'One logo of a logo cloud.' }),
)

const logoCloudSchema = responseSchema<LogoCloudSection>()(
  z.strictObject({
    __component: z.literal('section.logo-cloud'),
    ...optionResponseShape('section.logo-cloud'),
    ...groupShape,
    ...sectionHeadShape,
    blockId: z.string().optional(),
    variant: z.enum(['row', 'marquee']),
    title: z.string().optional(),
    logos: z.array(logoItemSchema),
  }).meta({ id: 'LogoCloudSection', description: 'A row or a moving strip of logos.' }),
)

const testimonialItemSchema = responseSchema<TestimonialItem>()(
  z.strictObject({ itemId: z.string().optional(), quote: z.string().meta({ description: 'Plain text, not Markdown.' }), author: z.string(), role: z.string().optional(), avatar: pageMediaSchema.optional(), sourceUrl: z.string().optional().meta({ description: 'http(s) only.' }), logo: pageMediaSchema.optional(), rating: z.number().int().min(1).max(5).optional() }).meta({ id: 'TestimonialItem', description: 'One quote of a testimonials section.' }),
)

const testimonialsSchema = responseSchema<TestimonialsSection>()(
  z.strictObject({
    __component: z.literal('section.testimonials'),
    ...optionResponseShape('section.testimonials'),
    ...groupShape,
    ...sectionHeadShape,
    blockId: z.string().optional(),
    variant: z.enum(['single', 'grid']),
    title: z.string().optional(),
    items: z.array(testimonialItemSchema),
  }).meta({ id: 'TestimonialsSection', description: 'One quote or a grid of quotes.' }),
)

const planFeatureSchema = responseSchema<PlanFeature>()(
  z.strictObject({
    itemId: z.string().optional(),
    text: z.string(),
    included: z.boolean(),
    icon: z.string().meta({ description: 'The name of the marker to draw: the icon of the feature or `check` when the plan has it, `x` when it does not.' }),
  }).meta({ id: 'PlanFeature', description: 'One feature of a plan, which the plan has or lacks.' }),
)

const planPriceSchema = responseSchema<PlanPrice>()(
  z.strictObject({
    period: z.enum(['month', 'year', 'once']),
    amount: z.string().meta({ description: 'As the editor wrote it.' }),
  }).meta({ id: 'PlanPrice', description: 'The price of a plan for one billing period.' }),
)

const pricingPlanSchema = responseSchema<PricingPlan>()(
  z.strictObject({
    itemId: z.string().optional(),
    name: z.string(),
    price: z.string().optional().meta({ description: 'The single price of the old shape; `prices` replaces it.' }),
    period: z.string().optional(),
    features: z.array(z.string()).meta({ description: 'One feature per line of the CMS text; empty when it has none. `featureItems` replaces it.' }),
    featureItems: z.array(planFeatureSchema).optional(),
    prices: z.array(planPriceSchema).optional(),
    currency: z.string().optional().meta({ description: 'ISO 4217 code; absent when none is set.' }),
    priceNote: z.string().optional(),
    highlightLabel: z.string().optional(),
    link: pageLinkSchema.optional(),
    recommended: z.boolean(),
  }).meta({ id: 'PricingPlan', description: 'One plan of a pricing section.' }),
)

const pricingSchema = responseSchema<PricingSection>()(
  z.strictObject({
    __component: z.literal('section.pricing'),
    ...optionResponseShape('section.pricing'),
    ...groupShape,
    ...sectionHeadShape,
    blockId: z.string().optional(),
    variant: z.enum(['cards', 'table']),
    title: z.string().optional(),
    text: z.string().optional(),
    plans: z.array(pricingPlanSchema),
  }).meta({ id: 'PricingSection', description: 'Plans as cards or as a comparison table.' }),
)

const faqItemSchema = responseSchema<FaqItem>()(
  z.strictObject({ itemId: z.string().optional(), question: z.string(), html: z.string().meta({ description: 'Sanitized HTML of the Markdown answer.' }), defaultOpen: z.boolean().optional().meta({ description: 'The item is open when the page loads. An item the CMS stored before the field existed answers false.' }) }).meta({ id: 'FaqItem', description: 'One question of a FAQ section.' }),
)

const faqSchema = responseSchema<FaqSection>()(
  z.strictObject({
    __component: z.literal('section.faq'),
    ...optionResponseShape('section.faq'),
    ...groupShape,
    ...sectionHeadShape,
    blockId: z.string().optional(),
    variant: z.enum(['list', 'two-columns']),
    title: z.string().optional(),
    items: z.array(faqItemSchema),
  }).meta({ id: 'FaqSection', description: 'A list of questions and answers.' }),
)

const ctaSchema = responseSchema<CtaSection>()(
  z.strictObject({
    __component: z.literal('section.cta'),
    ...optionResponseShape('section.cta'),
    ...groupShape,
    ...sectionHeadShape,
    blockId: z.string().optional(),
    variant: z.enum(['banner', 'card']),
    title: z.string(),
    text: z.string().optional(),
    primaryLink: pageLinkSchema.optional(),
    secondaryLink: pageLinkSchema.optional(),
    media: pageMediaSchema.optional().meta({ description: 'An illustration, drawn between the text and the links or, in the card and in a banner with the split layout, beside them.' }),
  }).meta({ id: 'CtaSection', description: 'A call to action with up to two links and an optional illustration.' }),
)

const postListSchema = responseSchema<PostListSection>()(
  z.strictObject({
    __component: z.literal('section.post-list'),
    ...optionResponseShape('section.post-list'),
    ...groupShape,
    ...sectionHeadShape,
    blockId: z.string().optional(),
    variant: z.enum(['cards', 'list', 'featured']),
    title: z.string().optional(),
    showExcerpt: z.boolean().optional().meta({ description: 'Show the description of each post; `false` hides it. Absent for a list stored before the field existed, which shows it.' }),
    sort: z.enum(['newest', 'oldest', 'alphabetical']).optional().meta({ description: 'The order of the posts; absent means `newest`.' }),
    category: z.string().optional().meta({ description: 'Category slug the list is filtered by; never sent together with `tag`.' }),
    tag: z.string().optional(),
    count: z.int().min(1).max(12),
    posts: z.array(postListItemSchema).optional().meta({ description: 'The published posts in the order of `sort`, resolved on the server for the first four post lists of a page. Empty when the CMS has no article for the list; absent for the other lists (past the fourth, or the block of a reference) and for one whose fetch failed (they render nothing).' }),
  }).meta({ id: 'PostListSection', description: 'A list of published posts, optionally filtered by a category or a tag, newest first unless `sort` says otherwise.' }),
)

const newsletterSchema = responseSchema<NewsletterSection>()(
  z.strictObject({
    __component: z.literal('section.newsletter'),
    ...optionResponseShape('section.newsletter'),
    ...groupShape,
    ...sectionHeadShape,
    blockId: z.string().optional(),
    variant: z.enum(['inline', 'card']),
    title: z.string().optional(),
    text: z.string().optional(),
    buttonLabel: z.string().optional(),
    consentText: z.string().optional().meta({ description: 'The legal text beside a required checkbox; with none, the form has no consent line and no checkbox.' }),
    successMessage: z.string().optional().meta({ description: 'The sentence after a subscription; with none, the core\'s own string.' }),
    placeholder: z.string().optional().meta({ description: 'The hint of the address field; with none, the core\'s own string.' }),
  }).meta({ id: 'NewsletterSection', description: 'The newsletter sign-up form.' }),
)

const richTextSchema = responseSchema<RichTextSection>()(
  z.strictObject({
    __component: z.literal('section.rich-text'),
    ...optionResponseShape('section.rich-text'),
    blockId: z.string().optional(),
    html: z.string().meta({ description: 'Sanitized HTML of the Markdown body.' }),
  }).meta({ id: 'RichTextSection', description: 'A text block written in Markdown.' }),
)

const proseSchema = responseSchema<ProseSection>()(
  z.strictObject({
    __component: z.literal('shared.rich-text'),
    blockId: z.string().optional(),
    html: z.string().meta({ description: 'Sanitized HTML of the Markdown body, with an `id` on every heading.' }),
  }).meta({ id: 'ProseSection', description: 'The `prose` block in a page: Markdown, the same as in an article.' }),
)

const codeSchema = responseSchema<CodeSection>()(
  z.strictObject({
    __component: z.literal('shared.code'),
    ...optionResponseShape('shared.code'),
    blockId: z.string().optional(),
    code: z.string(),
    language: z.enum(CODE_LANGUAGES).optional(),
    filename: z.string().optional(),
    highlight: z.array(z.int().min(1)).optional().meta({ description: 'The numbers of the lines to mark, from 1.' }),
    caption: z.string().optional(),
    lines: z.array(z.string()).meta({ description: 'The sanitized HTML of each line of `code`, highlighted as `language`.' }),
  }).meta({ id: 'CodeSection', description: 'The `code` block in a page: code with a file name, highlighted lines and a caption, as in an article.' }),
)

const tableColumnSchema = responseSchema<TableColumn>()(
  z.strictObject({ itemId: z.string().optional(), label: z.string().optional(), align: z.enum(['start', 'center']).optional() }).meta({ id: 'TableColumn', description: 'A column of a table: its header label and how its cells align.' }),
)

const tableRowSchema = responseSchema<TableRow>()(
  z.strictObject({ itemId: z.string().optional(), cells: z.array(z.string()) }).meta({ id: 'TableRow', description: 'A row of a table: one string for each column.' }),
)

const tableSchema = responseSchema<TableSection>()(
  z.strictObject({
    __component: z.literal('shared.table'),
    ...optionResponseShape('shared.table'),
    blockId: z.string().optional(),
    caption: z.string().optional(),
    columns: z.array(tableColumnSchema).min(1),
    rows: z.array(tableRowSchema),
    headerColumn: z.boolean().optional(),
  }).meta({ id: 'TableSection', description: 'The `table` block in a page: a table of data with a caption and header cells, as in an article.' }),
)

const tabItemSchema = responseSchema<TabItem>()(
  z.strictObject({
    itemId: z.string().optional(),
    label: z.string(),
    html: z.string().meta({ description: 'Sanitized HTML of the Markdown body.' }),
    icon: z.string().optional().meta({ description: 'The name of an icon of the catalogue, drawn before the label as decoration.' }),
  }).meta({ id: 'TabItem', description: 'A tab: its label, its panel and the name of its icon.' }),
)

const tabsSchema = responseSchema<TabsSection>()(
  z.strictObject({
    __component: z.literal('shared.tabs'),
    ...optionResponseShape('shared.tabs'),
    blockId: z.string().optional(),
    variant: z.enum(['tabs', 'pills']),
    items: z.array(tabItemSchema).min(1),
  }).meta({ id: 'TabsSection', description: 'The `tabs` block in a page: panels of text behind a row of tabs, as in an article.' }),
)

const galleryItemSchema = responseSchema<GalleryItem>()(
  z.strictObject({
    itemId: z.string().optional(),
    file: pageMediaSchema,
    caption: z.string().optional(),
    credit: imageCreditSchema.optional(),
  }).meta({ id: 'GalleryItem', description: 'A picture of a gallery with its caption and its credit.' }),
)

const gallerySchema = responseSchema<GallerySection>()(
  z.strictObject({
    __component: z.literal('section.gallery'),
    ...optionResponseShape('section.gallery'),
    ...groupShape,
    ...sectionHeadShape,
    blockId: z.string().optional(),
    variant: z.enum(['grid', 'masonry', 'slider']),
    title: z.string().optional(),
    items: z.array(galleryItemSchema).optional().meta({ description: 'The pictures, each with its own caption and credit. The section draws them and, when there are none, `images`.' }),
    images: z.array(pageMediaSchema).optional().meta({ description: 'The plain files stored before `items`.' }),
  }).meta({ id: 'GallerySection', description: 'A grid, a masonry or a slider of pictures, each linked to its file.' }),
)

const sceneSchema = responseSchema<SceneSection>()(
  z.strictObject({
    __component: z.literal('section.scene'),
    ...optionResponseShape('section.scene'),
    ...groupShape,
    ...sectionHeadShape,
    blockId: z.string().optional(),
    variant: z.enum(['background', 'inline']),
    model: pageMediaSchema.meta({ description: 'A binary glTF file (`.glb`); with any other file the server drops the section.' }),
    poster: pageMediaSchema,
    alt: z.string(),
    title: z.string().optional(),
    text: z.string().optional(),
  }).meta({ id: 'SceneSection', description: 'A 3D model with a poster image, shown as a background or inline.' }),
)

/** The block of a reusable block, as a reference carries it: any section but a reference, with no `group` key (the reference holds it). */
const reusableTargetSchema = responseSchema<ReusableTarget>()(
  z.discriminatedUnion('__component', [
    heroSchema.omit({ group: true }).meta({ id: 'HeroTarget' }),
    featureGridSchema.omit({ group: true }).meta({ id: 'FeatureGridTarget' }),
    mediaShowcaseSchema.omit({ group: true }).meta({ id: 'MediaShowcaseTarget' }),
    statsSchema.omit({ group: true }).meta({ id: 'StatsTarget' }),
    logoCloudSchema.omit({ group: true }).meta({ id: 'LogoCloudTarget' }),
    testimonialsSchema.omit({ group: true }).meta({ id: 'TestimonialsTarget' }),
    pricingSchema.omit({ group: true }).meta({ id: 'PricingTarget' }),
    faqSchema.omit({ group: true }).meta({ id: 'FaqTarget' }),
    ctaSchema.omit({ group: true }).meta({ id: 'CtaTarget' }),
    postListSchema.omit({ group: true }).meta({ id: 'PostListTarget' }),
    newsletterSchema.omit({ group: true }).meta({ id: 'NewsletterTarget' }),
    richTextSchema,
    proseSchema,
    codeSchema,
    tableSchema,
    tabsSchema,
    calloutSectionSchema,
    gallerySchema.omit({ group: true }).meta({ id: 'GalleryTarget' }),
    sceneSchema.omit({ group: true }).meta({ id: 'SceneTarget' }),
  ]).meta({ id: 'ReusableTarget', description: 'The block of a reusable block: any section but a reference, with no `group` key.' }),
)

const reusableSchema = responseSchema<ReusableSection>()(
  z.strictObject({
    __component: z.literal('section.reusable'),
    ...groupShape,
    blockId: z.string().optional(),
    reusableBlock: z.strictObject({ documentId: z.string() }).optional().meta({ description: 'The reusable block it references, by its document id; absent when the relation is empty.' }),
    block: reusableTargetSchema.optional().meta({ description: 'The published block of the target in the page\'s locale, drawn in the reference\'s place; absent when the target is not resolved, and then nothing is drawn.' }),
  }).meta({ id: 'ReusableSection', description: 'A reference to a reusable block of the page\'s site; the block it points to is what renders.' }),
)

/** Any section of a page, by `__component`; one schema per member of `PAGE_SECTION_COMPONENTS`, and one each for `shared.rich-text` (`prose`), `shared.code` (`code`), `shared.table` (`table`), `shared.tabs` (`tabs`) and `shared.callout` (`callout`). */
export const pageSectionSchema = responseSchema<PageSection>()(
  z.discriminatedUnion('__component', [
    heroSchema,
    featureGridSchema,
    mediaShowcaseSchema,
    statsSchema,
    logoCloudSchema,
    testimonialsSchema,
    pricingSchema,
    faqSchema,
    ctaSchema,
    postListSchema,
    newsletterSchema,
    richTextSchema,
    proseSchema,
    codeSchema,
    tableSchema,
    tabsSchema,
    calloutSectionSchema,
    reusableSchema,
    gallerySchema,
    sceneSchema,
  ]).meta({ id: 'PageSection', description: 'Any section of a page, discriminated by `__component`.' }),
)

/** A page built from sections (`GET /api/pages/{slug}`). */
export const pageSchema = responseSchema<Page>()(
  z.strictObject({
    documentId: z.string().meta({ description: 'Strapi\'s document id.' }),
    title: z.string(),
    slug: z.string(),
    locale: localeSchema.optional(),
    seo: pageSeoSchema.optional(),
    sections: z.array(pageSectionSchema).meta({ description: 'The sections that passed validation, in order; an invalid or unknown one is left out.' }),
    translations: z.array(pageTranslationSchema),
  }).meta({ id: 'Page', description: 'A page as the server returns it after validation.' }),
)

/** A page as `GET /api/pages/{slug}` sends it: the page, with the symbols of its icons when its sections use some. */
export const pageResponseSchema = responseSchema<PageResponse>()(
  z.strictObject({
    ...pageSchema.shape,
    iconSymbols: iconSymbolsSchema.optional(),
  }).meta({ id: 'PageResponse', description: 'A page as the route sends it, with `iconSymbols` when its sections use icons.' }),
)
