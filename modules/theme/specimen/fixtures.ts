import type {
  CtaSection, FaqItem, FaqSection, FeatureGridSection, FeatureItem, GallerySection, HeroSection, LogoCloudSection, LogoItem,
  MediaShowcaseSection, NewsletterSection, PageLink, PageMedia, PageSection, PageSectionKind, PostListItem, PostListSection,
  PricingPlan, PricingSection, RichTextSection, SceneSection, StatItem, StatsSection, StrapiBlock, StrapiImageCredit, StrapiPost,
  CategoryEntry, TestimonialItem, TestimonialsSection,
} from '~/interfaces'
import { withoutUndefined } from '../../../app/helpers/site'
import { renderCalloutHtml } from '~/helpers/callout'
import { renderCodeBlockHtml } from '~/helpers/code'
import { renderMermaidBlockHtml } from '~/helpers/mermaid'

// Static content for /_theme: the page needs no Strapi. Sample prose, not UI text.

/** Shell session of the specimen's code block: a dev server command and its answer. Sample text, not UI text. */
export const SHELL_SAMPLE = '$ npm run dev\n$ curl -sI http://localhost:3000/_theme\nHTTP/1.1 200 OK'

/** TypeScript snippet shown in the specimen's code blocks. */
export const TS_SAMPLE = `export function slugify(text: string): string {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-')
}`

/** The code of the specimen's `code` block: a comment that spans lines, a function and a marked line. Sample text, not UI text. */
export const CODE_BLOCK_SAMPLE = `/**
 * A slug.
 */
export function slugify(text: string): string {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-')
}`

/**
 * The lines of `CODE_BLOCK_SAMPLE` as the server's highlighter writes them (`test/codeBlock.test.ts` compares them): the specimen is built for the browser, which never loads the highlighter.
 */
export const CODE_BLOCK_LINES: string[] = [
  '<span class="myc-code-muted">/**</span>',
  '<span class="myc-code-muted"> * A slug.</span>',
  '<span class="myc-code-muted"> */</span>',
  '<span class="myc-code-keyword">export</span> <span class="myc-code-keyword">function</span> <span class="myc-code-function">slugify</span>(<span class="myc-code-function">text</span>: <span class="myc-code-keyword">string</span>): <span class="myc-code-keyword">string</span> {',
  '  <span class="myc-code-keyword">return</span> text.<span class="myc-code-function">toLowerCase</span>().<span class="myc-code-function">trim</span>().<span class="myc-code-function">replace</span>(<span class="myc-code-string">/[^a-z0-9]+/g</span>, <span class="myc-code-string">\'-\'</span>)',
  '}',
]

const MERMAID_SAMPLE = `flowchart LR
  accTitle: Request flow
  Visitor --> Nitro
  Nitro --> Strapi
  Nitro --> Cache[(ISR cache)]`

const SEQUENCE_SAMPLE = `sequenceDiagram
  Browser->>Server: GET /_theme
  Server-->>Browser: 200 OK`

const PROSE_HTML = `
<h2 id="headings">A second-level heading</h2>
<p>Body text with <a href="#headings">a link</a>, <strong>strong text</strong>, <em>emphasis</em>, <code>inline code</code> and a citation<sup><a href="#headings">[1]</a></sup>. The paragraph runs long enough to show the measure and the line height of the theme.</p>
<h3 id="lists">A third-level heading</h3>
<ul><li>An unordered item</li><li>Another item with <code>code</code></li><li>A last item</li></ul>
<ol><li>First step</li><li>Second step</li><li>Third step</li></ol>
<blockquote><p>A plain blockquote, for the text that is not a callout.</p></blockquote>
<hr>
<table><thead><tr><th>Role</th><th>Use</th></tr></thead><tbody><tr><td><code>ink</code></td><td>Main text</td></tr><tr><td><code>accent</code></td><td>Brand accent</td></tr></tbody></table>
<h4 id="deep">A fourth-level heading</h4>
<p>Closing paragraph.</p>`

const CALLOUTS_HTML = [
  renderCalloutHtml('note', 'Note', '<p>A note for context the reader may want.</p>'),
  renderCalloutHtml('warning', 'Warning', '<p>A warning about something that can go wrong.</p>'),
  renderCalloutHtml('danger', 'Danger', '<p>A danger: data loss or a security problem.</p>'),
].join('\n')

const CODE_HTML = [
  renderCodeBlockHtml(SHELL_SAMPLE, 'bash'),
  renderCodeBlockHtml(TS_SAMPLE, 'ts'),
].join('\n')

/** Rich text with every element the prose styles, callouts, code and Mermaid diagrams. */
export const PROSE_BLOCKS: StrapiBlock[] = [
  { id: 1, __component: 'shared.rich-text', body: '', html: PROSE_HTML },
  { id: 2, __component: 'shared.rich-text', body: '', html: CALLOUTS_HTML },
  { id: 3, __component: 'shared.rich-text', body: '', html: CODE_HTML },
  { id: 4, __component: 'shared.rich-text', body: '', html: `${renderMermaidBlockHtml(MERMAID_SAMPLE)}${renderMermaidBlockHtml(SEQUENCE_SAMPLE)}` },
  { id: 5, __component: 'shared.quote', body: 'A pull quote.', html: 'A pull quote, set apart from the prose.', title: 'Someone Wise' },
  {
    id: 6,
    __component: 'shared.playground',
    runtime: 'sql',
    setup: 'CREATE TABLE articles (name TEXT);\nINSERT INTO articles VALUES (\'mycelia\'), (\'mycelia\'), (\'mycelia\');',
    code: 'SELECT name, COUNT(*) AS posts\nFROM articles\nGROUP BY name;',
    expectedOutput: 'name   | posts\n-------+------\nmycelia |     3',
    caption: 'Counting posts per author.',
  },
  {
    id: 7,
    __component: 'shared.code',
    code: CODE_BLOCK_SAMPLE,
    language: 'typescript',
    filename: 'slugify.ts',
    highlight: [4, 5],
    caption: 'A function that makes a slug.',
    lines: CODE_BLOCK_LINES,
  },
  {
    id: 8,
    __component: 'shared.table',
    caption: 'When to sow, by crop.',
    columns: [{ label: 'Crop' }, { label: 'Sow' }, { label: 'Days to harvest', align: 'center' }],
    rows: [{ cells: ['Lettuce', 'Spring', '60'] }, { cells: ['Tomato', 'Late spring', '80'] }, { cells: ['Garlic', 'Autumn', '240'] }],
    headerColumn: true,
  },
  // Both variants, the first with icons that the icons group (`SpecimenIcons.vue`) draws too
  {
    id: 9,
    __component: 'shared.tabs',
    variant: 'tabs',
    items: [
      { label: 'In a pot', icon: 'leaf', html: '<p>Water <strong>every day</strong> in summer: a pot dries fast.</p>' },
      { label: 'In the ground', icon: 'star', html: '<p>Water twice a week, and deeply.</p>' },
      { label: 'In water', html: '<p>Change the water every week.</p>' },
    ],
  },
  {
    id: 10,
    __component: 'shared.tabs',
    variant: 'pills',
    items: [{ label: 'Spring', html: '<p>Sow after the last frost.</p>' }, { label: 'Autumn', html: '<p>Sow a month before the first frost.</p>' }],
  },
  // Every kind with its default icon, then one with an icon of its own, filled
  { id: 11, __component: 'shared.callout', kind: 'note', html: '<p>A note, with <strong>no title</strong>.</p>' },
  { id: 12, __component: 'shared.callout', kind: 'tip', title: 'Before you sow', html: '<p>Water the soil the day before.</p>' },
  { id: 13, __component: 'shared.callout', kind: 'warning', title: 'Mind the frost', html: '<p>Cover the seedlings at night.</p>' },
  { id: 14, __component: 'shared.callout', kind: 'danger', title: 'Do not eat the leaves', html: '<p>They are toxic, raw or cooked.</p>' },
  { id: 15, __component: 'shared.callout', kind: 'tip', icon: 'leaf', iconStyle: 'filled', html: '<p>Compost feeds the soil.</p>' },
]

/** Photo credit of the specimen's article cover, in the shape a Strapi image credit has. */
export const CREDIT: StrapiImageCredit = {
  kind: 'photo',
  author: 'Ada Lovelace',
  authorUrl: 'https://example.com/ada',
  source: 'Example Archive',
  sourceUrl: 'https://example.com/archive',
  license: 'cc-by-4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
}

/** The author of every specimen post and article, and of the author badge samples. */
export const AUTHOR = { id: 1, documentId: 'specimen-author', name: 'Specimen Author', avatar: null }

function category(id: number, slug: string, name: string, featured: boolean): CategoryEntry {
  return { id, slug, name, count: id, description: `${name}, a sample category`, order: id, featured }
}

/**
 * The categories of the specimen: neutral slugs, two featured, six in all so the sixth wraps to the first color role (ADR 0016, section 3).
 *
 * @remarks
 * The specimen page supplies them to `useCategories()`, so its sections need no CMS and show the same on any site (the header, tab bar and footer around them still read the CMS list).
 */
export const CATEGORIES_SAMPLE: CategoryEntry[] = [
  category(1, 'garden', 'Garden', true),
  category(2, 'kitchen', 'Kitchen', true),
  category(3, 'travel', 'Travel', false),
  category(4, 'music', 'Music', false),
  category(5, 'books', 'Books', false),
  category(6, 'workshop', 'Workshop', false),
]

function post(id: number, category: string, title: string): PostListItem {
  return {
    id,
    documentId: `specimen-post-${id}`,
    title,
    slug: `specimen-${id}`,
    description: 'A short description that shows how an excerpt wraps inside a card.',
    publishedAt: '2026-03-14T10:00:00.000Z',
    readTime: 6,
    category: { slug: category },
    author: AUTHOR,
  }
}

/** One post for each of the first five categories, enough to fill a grid. */
export const POSTS: PostListItem[] = [
  post(1, 'garden', 'Keeping a garden through winter'),
  post(2, 'kitchen', 'A pantry on a shelf'),
  post(3, 'travel', 'Two days by train'),
  post(4, 'music', 'Learning a song by ear'),
  post(5, 'books', 'Notes on a slow read'),
]

/** The featured post of the home region and of the featured card sample: the first of `POSTS`. */
export const FEATURED_POST: PostListItem = POSTS[0]!

// Own ids and no Mermaid: the Prose group already holds the full set, and ids must stay unique on the page
const ARTICLE_HTML = `
<h2 id="article-intro">An article heading</h2>
<p>A paragraph with <a href="#article-intro">a link</a> and <code>inline code</code>, to see the article region around its body.</p>
<h3 id="article-detail">A smaller heading</h3>
<ul><li>First point</li><li>Second point</li></ul>
${renderCodeBlockHtml(TS_SAMPLE, 'ts')}`

const ARTICLE_BLOCKS: StrapiBlock[] = [{ id: 11, __component: 'shared.rich-text', body: '', html: ARTICLE_HTML }]

/** An article for the article region: draft mode skips comments, related posts and the reading path. */
export const ARTICLE: StrapiPost = withoutUndefined({
  ...post(100, 'workshop', 'A specimen article'),
  documentId: 'specimen-post-100',
  content: null,
  tags: [{ name: 'specimen', slug: 'specimen' }, { name: 'theme', slug: 'theme' }],
  coverCredit: CREDIT,
  blocks: ARTICLE_BLOCKS,
  references: [],
  translations: [],
  seo: undefined,
})

// Page sections (#244): every section x variant, rendered by the real components. Media are generated SVGs served by the specimen itself (modules/theme/specimen/media, /_theme/media/).

function media(name: string, extra: Partial<PageMedia> = {}): PageMedia {
  return { url: `/_theme/media/${name}`, alternativeText: `Specimen ${name}`, width: 1200, height: 630, mime: 'image/svg+xml', ...extra }
}

const logo = (name: string): PageMedia => media(name, { width: 120, height: 40 })
const avatar = (name: string): PageMedia => media(name, { width: 96, height: 96 })
const link = (label: string, url: string, extra: Partial<PageLink> = {}): PageLink => ({ label, url, ...extra })

const SECTION_LEAD = 'A short introduction that shows how the text of a section wraps and which measure it takes.'

const FEATURES: FeatureItem[] = [
  { icon: 'star', title: 'Light', text: 'Four hours of sun a day.' },
  { icon: 'home', title: 'Pots', text: 'Any container with a hole.' },
  { icon: 'map-pin', title: 'Water', text: 'A little, often.' },
  { title: 'Patience', text: 'A season or two.' },
]

// The numbered grid alone carries a link and badges: each link is one more Tab stop of the specimen, which has a limit (e2e/theme-specimen-tab-stops.spec.ts)
const LINKED_FEATURES: FeatureItem[] = [
  { ...FEATURES[0]!, link: link('Read about light', '/blog') },
  { ...FEATURES[1]!, badges: [{ label: 'Balcony', icon: 'leaf' }, { label: 'Circle Seeds', customIcon: media('logo-circle.svg', { width: 120, height: 40 }), url: 'https://circle.example.com' }] },
  ...FEATURES.slice(2),
]

const LOGOS: LogoItem[] = [
  { image: logo('logo-circle.svg'), name: 'Circle Seeds', url: 'https://circle.example.com' },
  { image: logo('logo-square.svg'), name: 'Square Soil' },
  { image: logo('logo-triangle.svg'), name: 'Triangle Tools' },
  { image: logo('logo-diamond.svg'), name: 'Diamond Dew' },
]

const TESTIMONIALS: TestimonialItem[] = [
  { quote: 'The basil smells all the way to the street.', author: 'Sam', role: 'Neighbor', avatar: avatar('sam.svg'), sourceUrl: 'https://garden.example.com/letters/1', logo: logo('logo-circle.svg'), rating: 5 },
  { quote: 'I started my own pots.', author: 'Robin' },
  { quote: 'Four hours of sun were enough.', author: 'Alex', role: 'Gardener', avatar: avatar('alex.svg'), rating: 4 },
]

const PLANS: PricingPlan[] = [
  { name: 'Starter', price: '$5', period: 'per season', features: ['3 seed packs', 'A planting guide'], recommended: false },
  { name: 'Gardener', price: '$12', period: 'per season', features: ['8 seed packs', 'A planting guide', 'Email support'], recommended: true, link: link('Choose', '/') },
  { name: 'Co-op', price: '$30', features: ['20 seed packs', 'A shared plot'], recommended: false, link: link('Choose', '/') },
]

// The shape that replaces the one above: two prices per plan bring the billing toggle, and a cross says what a plan lacks
const BILLED_PLANS: PricingPlan[] = [
  {
    name: 'Starter',
    features: [],
    featureItems: [{ text: '3 seed packs', included: true, icon: 'check' }, { text: 'A planting guide', included: true, icon: 'leaf' }, { text: 'Email support', included: false, icon: 'x' }],
    prices: [{ period: 'month', amount: '5' }, { period: 'year', amount: '50' }],
    currency: 'EUR',
    recommended: false,
  },
  {
    name: 'Gardener',
    features: [],
    featureItems: [{ text: '8 seed packs', included: true, icon: 'check' }, { text: 'A planting guide', included: true, icon: 'leaf' }, { text: 'Email support', included: true, icon: 'check' }],
    prices: [{ period: 'month', amount: '12' }, { period: 'year', amount: '120' }],
    currency: 'EUR',
    priceNote: 'from',
    highlightLabel: 'Most chosen',
    recommended: true,
    link: link('Choose', '/'),
  },
  { name: 'Co-op', features: [], featureItems: [{ text: 'A shared plot', included: true, icon: 'check' }], prices: [{ period: 'once', amount: '300' }], currency: 'EUR', recommended: false, link: link('Choose', '/') },
]

const ANSWERS: FaqItem[] = [
  { question: 'Do I need a garden?', html: '<p>No: a balcony is enough.</p>' },
  { question: 'Is this site real?', html: '<p>It is a demo of <a href="https://github.com/bogd3v/micelio">Micelio</a>.</p>' },
  { question: 'When do I plant?', html: '<p>After the last frost, with <strong>warm soil</strong>.</p>' },
]

const STATS: StatItem[] = [
  { value: '4 h', label: 'of sun a day' },
  { value: '12', label: 'pots' },
  { value: '3', label: 'months to compost' },
]

// The centered hero carries the badge with its icon; the full-bleed one paints its picture from `background`, the field it reads first
const hero = (variant: HeroSection['variant']): HeroSection => ({
  __component: 'section.hero',
  variant,
  ...(variant === 'centered' ? { badge: { text: 'Spring notes', icon: 'leaf' } } : {}),
  title: 'Grow food where you live',
  text: SECTION_LEAD,
  primaryLink: link('Read the notes', '/blog'),
  secondaryLink: link('Micelio', 'https://github.com/bogd3v/micelio'),
  ...(variant === 'full-bleed' ? { background: media('hero.svg', { width: 1600, height: 900 }) } : { media: media('hero.svg', { width: 1600, height: 900 }) }),
})
const featureGrid = (variant: FeatureGridSection['variant']): FeatureGridSection => ({
  __component: 'section.feature-grid',
  variant,
  // The only section of the specimen with an eyebrow and an anchor: an id is unique in a page, so one variant carries it
  ...(variant === 'grid' ? { eyebrow: 'The basics', anchor: 'what-you-need' } : {}),
  title: 'What you need',
  text: SECTION_LEAD,
  items: variant === 'numbered' ? LINKED_FEATURES : FEATURES,
})
const mediaShowcase = (variant: MediaShowcaseSection['variant']): MediaShowcaseSection => ({
  __component: 'section.media-showcase',
  variant,
  // One variant carries the eyebrow and the bullets, so the others keep showing the block without them; the icons are names the specimen draws elsewhere
  ...(variant === 'stacked' ? { eyebrow: 'On the balcony' } : {}),
  title: 'A balcony in spring',
  html: '<p>Lettuce, basil and <strong>cherry tomatoes</strong>, a few steps from the kitchen.</p>',
  ...(variant === 'stacked' ? { bullets: [{ text: 'Four hours of sun a day', icon: 'star' }, { text: 'Any container with a hole', icon: 'leaf' }, { text: 'A little water, often' }] } : {}),
  media: media('balcony.svg'),
  link: link('How to start', '/blog'),
})
const stats = (variant: StatsSection['variant']): StatsSection => ({ __component: 'section.stats', variant, title: 'One small garden', items: STATS })
const logoCloud = (variant: LogoCloudSection['variant']): LogoCloudSection => ({
  __component: 'section.logo-cloud',
  variant,
  title: 'Friends of the garden',
  // The row adds no filter to the logos and the marquee draws them in gray: both values of the treatment option
  treatment: variant === 'marquee' ? 'monochrome' : 'original',
  logos: LOGOS,
})
const testimonials = (variant: TestimonialsSection['variant']): TestimonialsSection => ({
  __component: 'section.testimonials',
  variant,
  title: 'What neighbors say',
  items: variant === 'single' ? TESTIMONIALS.slice(0, 1) : TESTIMONIALS,
})
const pricing = (variant: PricingSection['variant']): PricingSection => ({ __component: 'section.pricing', variant, title: 'Seed boxes', text: SECTION_LEAD, plans: variant === 'cards' ? BILLED_PLANS : PLANS })
const faq = (variant: FaqSection['variant']): FaqSection => ({ __component: 'section.faq', variant, title: 'Questions', items: ANSWERS })
const cta = (variant: CtaSection['variant']): CtaSection => ({
  __component: 'section.cta',
  variant,
  title: 'Start this weekend',
  text: 'One pot, one plant.',
  // Names the icons group (`SpecimenIcons.vue`) draws too. The banner has an icon before the label and one after it, the card an icon alone and a download
  ...(variant === 'banner'
    ? {
        primaryLink: link('Read the guide', '/blog', { icon: 'leaf' }),
        secondaryLink: link('Micelio', 'https://github.com/bogd3v/micelio', { icon: 'heart', iconPosition: 'end', external: true }),
      }
    : {
        primaryLink: link('Write to us', 'mailto:garden@example.com', { icon: 'mail', iconPosition: 'only' }),
        secondaryLink: link('Download robots.txt', '/robots.txt', { download: true }),
        // One variant carries the illustration, so the other keeps showing the block without it. Flat enough to leave the card as tall as its text, so the groups below do not move
        media: media('spring.svg', { width: 1210, height: 550 }),
      }),
})
const postList = (variant: PostListSection['variant']): PostListSection => ({ __component: 'section.post-list', variant, title: 'From the garden', count: 3, posts: POSTS.slice(0, 3) })
const newsletter = (variant: NewsletterSection['variant']): NewsletterSection => ({
  __component: 'section.newsletter',
  variant,
  title: 'Notes by email',
  text: 'One email per season.',
  buttonLabel: 'Subscribe',
  consentText: 'I agree to receive one email per season and know I can unsubscribe at any time.',
})
const gallery = (variant: GallerySection['variant']): GallerySection => ({
  __component: 'section.gallery',
  variant,
  title: 'Through the year',
  // A caption with a credit, a caption alone and neither; the slider and the lightbox show them. Three pictures at most: in the grid and
  // the masonry each is a Tab stop of /_theme; in the slider only the one on show is, and each other adds a press through its dot.
  // e2e/theme/focus-order.spec.ts stops after 400 presses; the specimen may have 300 stops (SPECIMEN_MAX_STOPS in e2e/fixtures/focus.ts,
  // test/specimenSections.test.ts)
  items: [
    { file: media('spring.svg'), caption: 'The first buds.', credit: { kind: 'illustration', author: 'Micelio', license: 'own-work' } },
    { file: media('summer.svg', { width: 800, height: 1000 }), caption: 'Long light on the beds.' },
    { file: media('winter.svg', { width: 800, height: 800 }) },
  ],
})
const scene = (variant: SceneSection['variant']): SceneSection => ({
  __component: 'section.scene',
  variant,
  // A one-triangle model ships next to the posters (generated by e2e/fixtures/glb.mjs); the island draws it unless motion is reduced
  model: { url: '/_theme/media/triangle.glb', alternativeText: 'Specimen triangle.glb', mime: 'model/gltf-binary' },
  poster: media('triangle-poster.svg'),
  alt: 'A green triangle',
  title: 'A scene',
  text: SECTION_LEAD,
})
const richText: RichTextSection = {
  __component: 'section.rich-text',
  html: '<h2>About this page</h2><p>Rich text has no variant: it sets <strong>Markdown</strong> prose between the other sections, with <a href="/blog">a link</a>.</p><ul><li>A list item</li><li>Another item</li></ul>',
}

interface SpecimenPageSection {
  /** Section kind, as in `data-section` */
  kind: PageSectionKind
  /** `data-variant`; empty for rich-text */
  variant: string
  section: PageSection
}

function entries<V extends string>(kind: PageSectionKind, variants: V[], build: (variant: V) => PageSection): SpecimenPageSection[] {
  return variants.map(variant => ({ kind, variant, section: build(variant) }))
}

/** Every section and variant of the catalog (test/specimenSections.test.ts checks it against app/theme/hooks.json). */
export const PAGE_SECTIONS: SpecimenPageSection[] = [
  ...entries('hero', ['centered', 'split', 'full-bleed'], hero),
  ...entries('feature-grid', ['grid', 'list', 'bento', 'numbered'], featureGrid),
  ...entries('media-showcase', ['left', 'right', 'stacked'], mediaShowcase),
  ...entries('stats', ['row', 'cards'], stats),
  ...entries('logo-cloud', ['row', 'marquee'], logoCloud),
  ...entries('testimonials', ['single', 'grid'], testimonials),
  ...entries('pricing', ['cards', 'table'], pricing),
  ...entries('faq', ['list', 'two-columns'], faq),
  ...entries('cta', ['banner', 'card'], cta),
  ...entries('post-list', ['cards', 'list', 'featured'], postList),
  ...entries('newsletter', ['inline', 'card'], newsletter),
  { kind: 'rich-text', variant: '', section: richText },
  ...entries('gallery', ['grid', 'masonry', 'slider'], gallery),
  ...entries('scene', ['background', 'inline'], scene),
]

/**
 * A band of each tone of a group and a reference drawn as its target (ADR 0022): the `myc-group` hook and its `data-tone` values.
 *
 * @remarks
 * The raised band holds a reference whose target is a call to action: it renders as that block, with no root of its own.
 */
export const COMPOSITION_SECTIONS: PageSection[] = [
  { ...stats('row'), blockId: 'band-default-stats', group: { groupId: 'band-default', tone: 'default' } },
  { ...cta('banner'), blockId: 'band-raised-cta', title: 'A band of two', group: { groupId: 'band-raised', tone: 'raised' } },
  {
    __component: 'section.reusable',
    blockId: 'band-raised-reference',
    reusableBlock: { documentId: 'specimen-reusable-cta' },
    group: { groupId: 'band-raised', tone: 'raised' },
    block: { ...cta('card'), title: 'A reusable call to action' },
  },
  { ...stats('cards'), blockId: 'band-accent-stats', tone: 'raised', group: { groupId: 'band-accent', tone: 'accent' } },
]
