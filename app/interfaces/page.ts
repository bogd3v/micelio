import type { IconSymbolCarrier } from './icons'
import type { BlockOptions, BlockOptionValue } from './block-options'
import type { CalloutKind } from './design'
import type { Locale } from './locale'
import type { StrapiImageCredit } from './strapi-blocks/media'
import type { PostListItem, PostTranslation } from './strapi-post'

/**
 * The section components a page can render, by their name without the `section.` prefix.
 *
 * @remarks
 * The `prose`, `code`, `table`, `tabs` and `callout` blocks of the catalogue, `shared.rich-text`, `shared.code`, `shared.table`, `shared.tabs` and `shared.callout`, are rendered by a page too (`ProseSection`, `CodeSection`, `TableSection`, `TabsSection`, `CalloutSection`) and are not in this list, since their CMS components are not `section.*` ones. Sections of any other component are left out by the server. A page draft also keeps its Playground blocks, which no page renders (`DraftPlaygroundSection`).
 *
 * @public
 */
export const PAGE_SECTION_COMPONENTS = [
  'hero', 'feature-grid', 'media-showcase', 'stats', 'logo-cloud', 'testimonials', 'pricing',
  'faq', 'cta', 'post-list', 'newsletter', 'rich-text', 'gallery', 'scene',
] as const

/**
 * The name of a section component, one of `PAGE_SECTION_COMPONENTS`, without the `section.` prefix.
 *
 * @public
 */
export type PageSectionKind = typeof PAGE_SECTION_COMPONENTS[number]

/**
 * An image, a video or a 3D model file of a page section, validated by the server.
 *
 * @public
 */
export interface PageMedia {
  /** A `/uploads/` path, or an http(s) URL on the CMS or a configured media origin. */
  url: string
  /** Alternative text, trimmed; absent when the editor left it empty. */
  alternativeText?: string
  /** Intrinsic width in pixels, when Strapi knows it. */
  width?: number
  /** Intrinsic height in pixels, when Strapi knows it. */
  height?: number
  /** MIME type of the file, when Strapi knows it. */
  mime?: string
}

/**
 * A link of a page section, to another page or to an external address.
 *
 * @public
 */
export interface PageLink {
  label: string
  /** An http(s) or `mailto:` URL, or a path on the site. */
  url: string
  /** A name of the icon catalogue (ADR 0021), decorative beside the label. */
  icon?: string
  /** Where the icon sits; `start` when absent. With `only` it stands alone and the label is its accessible name. */
  iconPosition?: BlockOptionValue<'iconPosition'>
  /** The link leaves the site: the core writes `rel="noopener noreferrer"`. */
  external?: boolean
  /** The link downloads a file: the core writes the `download` attribute. */
  download?: boolean
}

/**
 * The search and share metadata of a page, validated by the server.
 *
 * @public
 */
export interface PageSeo {
  metaTitle: string
  metaDescription: string
  /** The image of the share preview. */
  metaImage?: PageMedia
  /** Comma-separated robots directives; only the directives Google documents pass. */
  metaRobots?: string
  keywords?: string
  /** An absolute http(s) URL on the site's own origin; any other value is dropped. */
  canonicalURL?: string
}

interface SectionBase<K extends PageSectionKind> {
  __component: `section.${K}`
  /** The stable id of this block instance, opaque and unique in its page; absent in content stored before the CMS generated ids. Renderers key by it and fall back to the position. */
  blockId?: string
}

/**
 * The group key of a page section (ADR 0022, section 2): consecutive blocks that share a `groupId` form one band on the surface of its `tone`.
 *
 * @remarks
 * One level: a member is never a group. The CMS refuses a save where a `groupId` is in two runs or its members differ in `tone`; stored content is not re-checked, so a renderer must not assume it. A member's own `tone` option is ignored while it is in the group. The server drops a key with no `groupId` or an unknown `tone`, and the block stays, outside any group.
 *
 * @public
 */
export interface SectionGroup {
  /** An opaque string, unique in the page; blocks that share it form one group. */
  groupId: string
  /** The group's surface, a value of the `tone` option (`BLOCK_OPTIONS.tone`). */
  tone: BlockOptionValue<'tone'>
}

/**
 * The optional `group` key of a page section. `rich-text`, `prose` and the article blocks take none.
 *
 * @public
 */
export interface SectionGroupFields {
  group?: SectionGroup
}

/**
 * The two optional fields of a section that renders a heading: a short label above the title and an explicit anchor.
 *
 * @remarks
 * The anchor is a kebab-case slug the CMS keeps unique in the page, never derived from the title. With one, the heading carries `id="<anchor>"` and a self-link; without one the section renders as before.
 *
 * @public
 */
export interface SectionHeadFields {
  /** A short label above the title. */
  eyebrow?: string
  /** The id of the heading and the target of its self-link. */
  anchor?: string
}

/**
 * The badge of a hero, `section.hero-badge`: a short label above its title, with an optional icon.
 *
 * @public
 */
export interface HeroBadge {
  /** The label. A badge stored without one never reaches the page. */
  text: string
  /** A name of the core's icon catalogue (ADR 0021), drawn beside the text as decoration. */
  icon?: string
}

/**
 * The opening section of a page, `section.hero`: a title, an optional text, up to two links, a badge, a media and a background.
 *
 * @public
 */
export interface HeroSection extends SectionBase<'hero'>, SectionGroupFields, SectionHeadFields, BlockOptions<'section.hero'> {
  variant: 'centered' | 'split' | 'full-bleed'
  title: string
  text?: string
  badge?: HeroBadge
  primaryLink?: PageLink
  secondaryLink?: PageLink
  /** The picture or video beside the text of `centered` and `split`; the background of `full-bleed` when it has no `background`, the shape stored before the field. */
  media?: PageMedia
  /** The picture behind the text of `full-bleed`; the other variants do not draw it. */
  background?: PageMedia
}

/**
 * A badge of a feature, `shared.badge`: a short label, with an icon of the catalogue or a brand's own mark, that is a link when it has an address.
 *
 * @public
 */
export interface FeatureBadge {
  /** The text of the badge. A badge stored without one never reaches the page. */
  label: string
  /** A name of the core's icon catalogue (ADR 0021), decorative beside the label. */
  icon?: string
  /** A brand's own mark, an uploaded image, decorative beside the label. The CMS stores it or `icon`, never both; the core draws it first. */
  customIcon?: PageMedia
  /** An http(s) or `mailto:` URL, or a path on the site: the badge is a link. */
  url?: string
}

/**
 * One feature of a `FeatureGridSection`, `section.feature-item`.
 *
 * @public
 */
export interface FeatureItem {
  /** The stable id of this item, opaque and unique in its block; absent in content stored before the CMS generated ids. */
  itemId?: string
  /** A name of the core's icon catalogue (ADR 0021), drawn above the title as decoration. */
  icon?: string
  title: string
  text?: string
  /** The link around the title: the title is its text, so its `label` is not drawn. */
  link?: PageLink
  badges?: FeatureBadge[]
}

/**
 * A grid, a list, a bento layout or a numbered list of features, `section.feature-grid`.
 *
 * @public
 */
export interface FeatureGridSection extends SectionBase<'feature-grid'>, SectionGroupFields, SectionHeadFields, BlockOptions<'section.feature-grid'> {
  variant: 'grid' | 'list' | 'bento' | 'numbered'
  title?: string
  text?: string
  items: FeatureItem[]
}

/**
 * One point of a `MediaShowcaseSection`, `section.media-bullet`.
 *
 * @public
 */
export interface MediaBullet {
  /** The stable id of this item, opaque and unique in its block; absent in content stored before the CMS generated ids. */
  itemId?: string
  text: string
  /** A name of the core's icon catalogue (ADR 0021), drawn before the text as decoration. */
  icon?: string
}

/**
 * A media file with a text beside it, `section.media-showcase`.
 *
 * @public
 */
export interface MediaShowcaseSection extends SectionBase<'media-showcase'>, SectionGroupFields, BlockOptions<'section.media-showcase'> {
  variant: 'left' | 'right' | 'stacked'
  /** A short label above the title; the section takes no anchor. */
  eyebrow?: string
  title?: string
  /** Sanitized HTML of the Markdown text */
  html?: string
  /** The points listed under the text. */
  bullets?: MediaBullet[]
  media: PageMedia
  link?: PageLink
}

/**
 * One figure of a `StatsSection`, `section.stat`.
 *
 * @public
 */
export interface StatItem {
  /** The stable id of this item, opaque and unique in its block; absent in content stored before the CMS generated ids. */
  itemId?: string
  /** Shown as written; a string, so `12k` or `99%` need no conversion. */
  value: string
  label: string
}

/**
 * A row or a set of cards of figures, `section.stats`.
 *
 * @public
 */
export interface StatsSection extends SectionBase<'stats'>, SectionGroupFields, SectionHeadFields, BlockOptions<'section.stats'> {
  variant: 'row' | 'cards'
  title?: string
  items: StatItem[]
}

/**
 * One logo of a `LogoCloudSection`, `section.logo`.
 *
 * @public
 */
export interface LogoItem {
  /** The stable id of this item, opaque and unique in its block; absent in content stored before the CMS generated ids. */
  itemId?: string
  image: PageMedia
  name: string
  /** http(s) only */
  url?: string
}

/**
 * A row or a moving strip of logos, `section.logo-cloud`.
 *
 * @public
 */
export interface LogoCloudSection extends SectionBase<'logo-cloud'>, SectionGroupFields, SectionHeadFields, BlockOptions<'section.logo-cloud'> {
  variant: 'row' | 'marquee'
  title?: string
  logos: LogoItem[]
}

/**
 * One quote of a `TestimonialsSection`, `section.testimonial`.
 *
 * @public
 */
export interface TestimonialItem {
  /** The stable id of this item, opaque and unique in its block; absent in content stored before the CMS generated ids. */
  itemId?: string
  /** Plain text, not Markdown. */
  quote: string
  author: string
  role?: string
  avatar?: PageMedia
  /** Where the quotation was said or published: an `http(s)` URL, the `cite` attribute of its `<blockquote>`. */
  sourceUrl?: string
  /** The logo of the author's company. */
  logo?: PageMedia
  /** A whole number from 1 to 5, shown as text ("4 of 5"). A value outside the range never reaches the page. */
  rating?: number
}

/**
 * One quote or a grid of quotes, `section.testimonials`.
 *
 * @public
 */
export interface TestimonialsSection extends SectionBase<'testimonials'>, SectionGroupFields, SectionHeadFields, BlockOptions<'section.testimonials'> {
  variant: 'single' | 'grid'
  title?: string
  items: TestimonialItem[]
}

/**
 * One feature of a `PricingPlan`, `section.plan-feature`.
 *
 * @public
 */
export interface PlanFeature {
  /** The stable id of this item; the CMS does not fill the ids of a list inside an item yet, so it is often absent. */
  itemId?: string
  text: string
  /** The plan has the feature; `false` is one it lacks. */
  included: boolean
  /** The name of the marker to draw: the icon the editor picked or `check` for an included feature, `x` for one the plan lacks. */
  icon: string
}

/**
 * One price of a `PricingPlan`, `section.plan-price`.
 *
 * @public
 */
export interface PlanPrice {
  period: 'month' | 'year' | 'once'
  /** As the editor wrote it: never parsed or formatted */
  amount: string
}

/**
 * One plan of a `PricingSection`, `section.plan`.
 *
 * @public
 */
export interface PricingPlan {
  /** The stable id of this item, opaque and unique in its block; absent in content stored before the CMS generated ids. */
  itemId?: string
  name: string
  /** The single price of the old shape, shown when `prices` is absent */
  price?: string
  /** The billing period of `price`, as free text */
  period?: string
  /** The old shape, one feature per line in the CMS; shown when `featureItems` is absent */
  features: string[]
  featureItems?: PlanFeature[]
  /** One price per billing period */
  prices?: PlanPrice[]
  /** ISO 4217 code, written after each amount; absent when the editor set none, and never assumed */
  currency?: string
  /** A short text written before each amount, such as `from` */
  priceNote?: string
  /** The label of the plan, in place of the one of `recommended` */
  highlightLabel?: string
  link?: PageLink
  recommended: boolean
}

/**
 * Plans as cards or as a comparison table, `section.pricing`.
 *
 * @public
 */
export interface PricingSection extends SectionBase<'pricing'>, SectionGroupFields, SectionHeadFields, BlockOptions<'section.pricing'> {
  variant: 'cards' | 'table'
  title?: string
  text?: string
  plans: PricingPlan[]
}

/**
 * One question of a `FaqSection`, `section.faq-item`.
 *
 * @public
 */
export interface FaqItem {
  /** The stable id of this item, opaque and unique in its block; absent in content stored before the CMS generated ids. */
  itemId?: string
  question: string
  /** Sanitized HTML of the Markdown answer */
  html: string
  /** The item is open when the page loads (`<details open>`); the server always sends it, a block built by hand may leave it out. */
  defaultOpen?: boolean
}

/**
 * A list of questions and answers, `section.faq`.
 *
 * @public
 */
export interface FaqSection extends SectionBase<'faq'>, SectionGroupFields, SectionHeadFields, BlockOptions<'section.faq'> {
  variant: 'list' | 'two-columns'
  title?: string
  items: FaqItem[]
}

/**
 * A call to action with up to two links and an optional illustration, `section.cta`.
 *
 * @public
 */
export interface CtaSection extends SectionBase<'cta'>, SectionGroupFields, SectionHeadFields, BlockOptions<'section.cta'> {
  variant: 'banner' | 'card'
  title: string
  text?: string
  primaryLink?: PageLink
  secondaryLink?: PageLink
  /** An illustration, drawn between the text and the links or, in the card and in a banner with the split layout, beside them. */
  media?: PageMedia
}

/**
 * A list of published posts, optionally filtered by a category or a tag, `section.post-list`.
 *
 * @remarks
 * The server fills `posts` for the first four post lists of a page. `posts` is `[]` when the CMS answered with no article (the
 * list renders a sentence of the core) and absent for a list the server did not resolve or whose fetch failed (it renders nothing).
 *
 * @public
 */
export interface PostListSection extends SectionBase<'post-list'>, SectionGroupFields, SectionHeadFields, BlockOptions<'section.post-list'> {
  /** `featured` draws the first entry larger than the rest. */
  variant: 'cards' | 'list' | 'featured'
  title?: string
  /** Show each post's description; `false` hides it. An absent value shows it, as lists stored before the field did. */
  showExcerpt?: boolean
  /** The order of the posts: `newest` (the default when absent), `oldest`, or `alphabetical` by title. */
  sort?: 'newest' | 'oldest' | 'alphabetical'
  /** Category or tag slug the list is filtered by; never both */
  category?: string
  tag?: string
  /** Number of posts to show, from 1 to 12; the CMS default is 3. */
  count: number
  /** Resolved on the server in the order of `sort`; empty when the CMS has none, absent when the list was not resolved */
  posts?: PostListItem[]
}

/**
 * The newsletter sign-up form, `section.newsletter`.
 *
 * @public
 */
export interface NewsletterSection extends SectionBase<'newsletter'>, SectionGroupFields, SectionHeadFields, BlockOptions<'section.newsletter'> {
  variant: 'inline' | 'card'
  title?: string
  text?: string
  buttonLabel?: string
  /** The legal text a visitor accepts beside a required checkbox; empty renders neither the line nor the checkbox. There is no default: it is a node's own wording. */
  consentText?: string
  /** The sentence shown after a subscription; empty renders the core's own string. */
  successMessage?: string
  /** The hint of the address field; empty renders the core's own string. */
  placeholder?: string
}

/**
 * A text block written in Markdown, `section.rich-text`.
 *
 * @public
 */
export interface RichTextSection extends SectionBase<'rich-text'>, BlockOptions<'section.rich-text'> {
  /** Sanitized HTML of the Markdown body */
  html: string
}

/**
 * The `prose` block in a page, `shared.rich-text`: the same Markdown as an article's, rendered by the same component.
 *
 * @remarks
 * It exposes no presentation option, so it has no `width`, `align` or `tone` (`BLOCK_EXPOSES`).
 *
 * @public
 */
export interface ProseSection {
  __component: 'shared.rich-text'
  /** The stable id of this block instance, as on any section. */
  blockId?: string
  /** Sanitized HTML of the Markdown body, with an `id` on every heading */
  html: string
}

/**
 * The `code` block in a page, `shared.code`: code with a file name, highlighted lines and a caption, drawn by the same component as an article's.
 *
 * @public
 */
export interface CodeSection extends BlockOptions<'shared.code'> {
  __component: 'shared.code'
  /** The stable id of this block instance, as on any section. */
  blockId?: string
  /** Plain text, as the CMS stores it. */
  code: string
  /** One of the languages the server's highlighter registers; absent when none is stored. */
  language?: string
  filename?: string
  /** The numbers of the lines to mark, from 1. */
  highlight?: number[]
  caption?: string
  /** The sanitized HTML of each line of `code`, highlighted as `language`. */
  lines: string[]
}

/**
 * A column of a `table` block in a page.
 *
 * @public
 */
export interface TableColumn {
  /** The stable id of this item, opaque and unique in its block. */
  itemId?: string
  /** The text of the column's header cell; a column with none has an empty cell there. */
  label?: string
  /** How the cells of the column align; `start` when absent. */
  align?: 'start' | 'center'
}

/**
 * A row of a `table` block in a page.
 *
 * @public
 */
export interface TableRow {
  /** The stable id of this item, opaque and unique in its block. */
  itemId?: string
  /** Plain text, one string for each column, in the order of the columns. */
  cells: string[]
}

/**
 * The `table` block in a page, `shared.table`: a table of data with a caption and header cells, drawn by the same component as an article's.
 *
 * @public
 */
export interface TableSection extends BlockOptions<'shared.table'> {
  __component: 'shared.table'
  /** The stable id of this block instance, as on any section. */
  blockId?: string
  caption?: string
  /** At least one: a table with no column is left out. */
  columns: TableColumn[]
  rows: TableRow[]
  /** The first column is a header: the first cell of each row names its row. */
  headerColumn?: boolean
}

/**
 * One tab of a `tabs` block in a page.
 *
 * @public
 */
export interface TabItem {
  /** The stable id of this item, opaque and unique in its block. */
  itemId?: string
  /** The name of the tab, and the heading of its panel without JavaScript. */
  label: string
  /** The sanitized HTML of the panel. */
  html: string
  /** The name of an icon of the catalogue, drawn before the label as decoration. */
  icon?: string
}

/**
 * The `tabs` block in a page, `shared.tabs`: panels of text behind a row of tabs, drawn by the same component as an article's.
 *
 * @public
 */
export interface TabsSection extends BlockOptions<'shared.tabs'> {
  __component: 'shared.tabs'
  /** The stable id of this block instance, as on any section. */
  blockId?: string
  variant: 'tabs' | 'pills'
  /** At least one, in the order the page shows them. */
  items: TabItem[]
}

/**
 * The `callout` block in a page, `shared.callout`: a note, a tip or a warning that stands out from the text, drawn by the same component as an article's.
 *
 * @public
 */
export interface CalloutSection extends BlockOptions<'shared.callout'> {
  __component: 'shared.callout'
  /** The stable id of this block instance, as on any section. */
  blockId?: string
  kind: CalloutKind
  title?: string
  /** The sanitized HTML of the body. */
  html: string
  /** The name of an icon of the catalogue, drawn before the kind as decoration: the core's for the kind when the editor chose none. */
  icon: string
}

/**
 * One picture of a gallery's `items`: the file with its own caption and credit.
 *
 * @public
 */
export interface GalleryItem {
  /** The stable id of the item, which the renderers key by (ADR-0018). */
  itemId?: string
  file: PageMedia
  /** The caption under the picture; absent when the editor left it empty. */
  caption?: string
  /** Who made the picture and under which licence; absent when there is none. */
  credit?: StrapiImageCredit
}

/**
 * A grid, a masonry or a slider of pictures, `section.gallery`.
 *
 * @remarks
 * It draws `items` and, when it has none, `images`, the shape stored before the CMS moved its content. Every picture links to its file, and with JavaScript a lightbox opens it.
 *
 * @public
 */
export interface GallerySection extends SectionBase<'gallery'>, SectionGroupFields, SectionHeadFields, BlockOptions<'section.gallery'> {
  variant: 'grid' | 'masonry' | 'slider'
  title?: string
  /** The pictures with their captions and credits. */
  items?: GalleryItem[]
  /** The plain files of the shape before `items`. */
  images?: PageMedia[]
}

/**
 * A 3D model with a poster image, `section.scene`, shown as a background or inline.
 *
 * @public
 */
export interface SceneSection extends SectionBase<'scene'>, SectionGroupFields, SectionHeadFields, BlockOptions<'section.scene'> {
  variant: 'background' | 'inline'
  /** A binary glTF file (`.glb`); with any other file the server drops the section. */
  model: PageMedia
  /** The image the server renders, and the static fallback when the model does not load. */
  poster: PageMedia
  /** Alternative text of the poster and of the model. */
  alt: string
  title?: string
  text?: string
}

// Distributes over the union, so each member keeps its own `__component`
type WithoutGroup<S> = S extends unknown ? Omit<S, 'group'> : never

/**
 * The block a reusable block holds, as a reference carries it (ADR 0022, section 1): any page section but a reference, with no `group` key.
 *
 * @remarks
 * The key of the band belongs to the reference, which is the member of the page; the target's own `tone` and other options are its own.
 *
 * @public
 */
export type ReusableTarget = WithoutGroup<Exclude<PageSection, ReusableSection>>

/**
 * A reference to a reusable block of the page's site, `section.reusable` (ADR 0022, section 1).
 *
 * @remarks
 * It has no presentation options and no content of its own: `SectionRenderer` draws its `block`, with that block's own options, under the block's own `data-section` and with no root of its own. Without a `block` the page draws nothing in its place, and the draft route keeps an empty element there that carries the markers of its position. It is not in `PAGE_SECTION_COMPONENTS`, since it has no `data-section` of its own. The page request reduces the relation to the target's document id, and the server reads the target apart, published and in the page's locale (`server/utils/reusableTargets.ts`). It may carry a `group` key and is then a member like any other: the group's `tone` wins over the block's.
 *
 * @public
 */
export interface ReusableSection extends SectionGroupFields {
  __component: 'section.reusable'
  /** The stable id of this block instance, as on any section. */
  blockId?: string
  /** The reusable block it references, by its document id; absent when the relation is empty or not populated. */
  reusableBlock?: { documentId: string }
  /** The published block of the target, in the page's locale; absent when the target is not resolved: unpublished, missing in that locale, of another site, without a valid block, or not read because the read failed. */
  block?: ReusableTarget
}

/**
 * Any section of a page, discriminated by `__component`: the ones the renderer draws and the reference to a reusable block.
 *
 * @public
 */
export type PageSection
  = | ReusableSection | HeroSection | FeatureGridSection | MediaShowcaseSection | StatsSection | LogoCloudSection
    | TestimonialsSection | PricingSection | FaqSection | CtaSection | PostListSection
    | NewsletterSection | RichTextSection | ProseSection | CodeSection | TableSection | TabsSection | CalloutSection | GallerySection | SceneSection

/**
 * A page built from sections, as the server returns it after validation.
 *
 * @public
 */
export interface Page {
  /** Strapi's document id (the v5 identifier, not the numeric `id`). */
  documentId: string
  title: string
  slug: string
  /** `en` or `es`. */
  locale?: Locale
  seo?: PageSeo
  /** Sections that failed validation are left out */
  sections: PageSection[]
  /** The page in the other locales, for hreflang */
  translations: PostTranslation[]
}

/** A page as `GET /api/pages/{slug}` sends it: the page, with the symbols of its icons when its sections use some (ADR 0021). */
export interface PageResponse extends Page, IconSymbolCarrier {}
