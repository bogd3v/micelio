import { describe, expect, it } from 'vitest'
import { PAGE_SECTION_COMPONENTS } from '../app/interfaces'
import { pageSectionSchema } from '../app/schemas/pages'
import { pageParamsSchema, parsePage, parseSection } from '../server/schemas/page'

const render = (markdown: string): string => `<p>${markdown}</p>`
const context = { render, siteUrl: 'https://bogdev.test/', mediaOrigins: ['https://media.test', 'http://127.0.0.1:1337', ''] }
const image = { id: 1, url: '/uploads/a.png', alternativeText: null, width: 800, height: 600, mime: 'image/png', formats: { thumbnail: {} } }
const link = { id: 2, label: 'Read', url: '/blog' }

// One valid section per component of the catalog, as Strapi sends them (nulls included)
const valid: Record<string, Record<string, unknown>> = {
  'section.hero': { variant: 'split', title: 'Hi', text: null, primaryLink: link, secondaryLink: null, media: image },
  'section.feature-grid': { variant: 'bento', title: null, items: [{ icon: image, title: 'One', text: 'x' }] },
  'section.media-showcase': { variant: 'stacked', text: 'Some **text**', media: image, link },
  'section.stats': { variant: 'cards', items: [{ value: '4 h', label: 'sun' }] },
  'section.logo-cloud': { variant: 'marquee', logos: [{ image, name: 'Seeds', url: 'https://seeds.test' }] },
  'section.testimonials': { variant: 'grid', items: [{ quote: 'Nice', author: 'Sam', role: null, avatar: null }] },
  'section.pricing': { variant: 'table', plans: [{ name: 'Starter', price: '$5', features: 'A\n\n B ', recommended: null, link }] },
  'section.faq': { variant: 'two-columns', items: [{ question: 'Q?', answer: 'A.' }] },
  'section.cta': { variant: 'card', title: 'Go', primaryLink: link },
  'section.post-list': { variant: 'list', category: { slug: 'linux' }, tag: null, count: 5 },
  'section.newsletter': { variant: 'card', buttonLabel: 'Subscribe' },
  'section.rich-text': { body: '## About' },
  'section.gallery': { variant: 'masonry', images: [image, image] },
  'section.scene': { variant: 'inline', model: { ...image, url: '/uploads/model.glb', mime: 'model/gltf-binary' }, poster: image, alt: 'A triangle' },
}

// For each component, a change that makes the section invalid
const invalid: Record<string, Record<string, unknown>> = {
  'section.hero': { title: '' },
  'section.feature-grid': { items: [{ icon: image }] },
  'section.media-showcase': { media: null },
  'section.stats': { items: [] },
  'section.logo-cloud': { logos: [{ name: 'No image' }] },
  'section.testimonials': { items: [{ quote: 'No author' }] },
  'section.pricing': { plans: null },
  'section.faq': { items: [{ question: 'No answer' }] },
  'section.cta': { title: null },
  'section.post-list': { variant: 'carousel' },
  'section.newsletter': { variant: 'popup' },
  'section.rich-text': { body: '   ' },
  'section.gallery': { images: [] },
  'section.scene': { model: { ...image, url: '/uploads/model.png' } },
}

function section(component: string, overrides: Record<string, unknown> = {}): unknown {
  return { id: 9, __component: component, ...valid[component], ...overrides }
}

describe('parseSection', () => {
  it('has a case for every component of the catalog', () => {
    expect(Object.keys(valid)).toEqual(PAGE_SECTION_COMPONENTS.map(name => `section.${name}`))
    expect(Object.keys(invalid)).toEqual(Object.keys(valid))
  })

  it.each(Object.keys(valid))('accepts a valid %s', (component) => {
    expect(parseSection(section(component), context)?.__component).toBe(component)
  })

  it.each(Object.keys(invalid))('rejects an invalid %s', (component) => {
    expect(parseSection(section(component, invalid[component]), context)).toBeNull()
  })

  it('keeps the eyebrow and a kebab-case anchor of the twelve sections that render a heading, and drops an anchor that is not a slug', () => {
    const withHead = ['hero', 'feature-grid', 'stats', 'logo-cloud', 'testimonials', 'pricing', 'faq', 'cta', 'post-list', 'newsletter', 'gallery', 'scene'].map(name => `section.${name}`)
    for (const component of withHead) {
      const parsed = parseSection(section(component, { eyebrow: 'The basics', anchor: 'what-you-need-2' }), context)
      expect(parsed, component).toMatchObject({ eyebrow: 'The basics', anchor: 'what-you-need-2' })
      for (const anchor of ['What you need', 'a_b', '-a', 'a--b', 'a b', '#a']) {
        const dropped = parseSection(section(component, { eyebrow: 'x', anchor }), context)
        expect(dropped, `${component} ${anchor}`).not.toBeNull()
        expect((dropped as { anchor?: string }).anchor, `${component} ${anchor}`).toBeUndefined()
      }
      const unset = parseSection(section(component, { eyebrow: null, anchor: null }), context)
      expect((unset as { eyebrow?: string }).eyebrow).toBeUndefined()
      expect((unset as { anchor?: string }).anchor).toBeUndefined()
    }
  })

  it('accepts a .glb model with a query and refuses .gltf, whose buffers live in other files', () => {
    const scene = (url: string): unknown => parseSection(section('section.scene', { model: { ...image, url } }), context)
    expect(scene('/uploads/model.glb?v=2')).not.toBeNull()
    expect(scene('/uploads/model.gltf')).toBeNull()
    expect(scene('https://media.test/m/model.glb')).not.toBeNull()
    expect(scene('https://evil.test/model.glb')).toBeNull()
    expect(scene('https://media.test/api/x?.glb')).toBeNull()
    expect(scene('/uploads/x?a=.glb')).toBeNull()
  })

  it('drops unknown components, prototype keys and non-objects', () => {
    for (const raw of [{ __component: 'section.carousel' }, { __component: 'shared.rich-text' }, { __component: 'constructor' }, { __component: 'toString' }, {}, null, 'hero', 7]) {
      expect(parseSection(raw, context)).toBeNull()
    }
  })

  it('defaults a missing variant and rejects an unknown one', () => {
    expect(parseSection(section('section.hero', { variant: undefined }), context)).toMatchObject({ variant: 'centered' })
    expect(parseSection(section('section.hero', { variant: null }), context)).toMatchObject({ variant: 'centered' })
    expect(parseSection(section('section.hero', { variant: 'wide' }), context)).toBeNull()
  })

  it('normalizes media and drops what Strapi adds', () => {
    expect(parseSection(section('section.hero'), context)).toMatchObject({
      media: { url: '/uploads/a.png', width: 800, height: 600, mime: 'image/png' },
    })
    const hero = parseSection(section('section.hero'), context) as unknown as { media: Record<string, unknown>, id?: number, text?: string }
    expect(hero.media).not.toHaveProperty('formats')
    expect(hero.media.alternativeText).toBeUndefined()
    expect(hero).not.toHaveProperty('id')
    expect(hero.text).toBeUndefined()
  })

  it('drops an invalid optional field alone, not the section', () => {
    const hero = parseSection(section('section.hero', {
      primaryLink: { label: 'Bad', url: 'javascript:alert(1)' },
      secondaryLink: { label: 'Protocol relative', url: '//evil.test' },
      media: { url: 'data:image/png;base64,AA' },
    }), context)
    expect(hero).toMatchObject({ title: 'Hi' })
    expect(JSON.parse(JSON.stringify(hero))).toEqual({ __component: 'section.hero', variant: 'split', title: 'Hi' })
  })

  it('accepts http(s), mailto and site-path links', () => {
    for (const url of ['https://a.test/x', 'http://a.test', 'mailto:hi@a.test', '/', '/es/blog']) {
      expect(parseSection(section('section.cta', { primaryLink: { label: 'L', url } }), context)).toMatchObject({ primaryLink: { url } })
    }
  })

  it('rejects links that leave the site through a path', () => {
    for (const url of ['//evil.test', '/\\evil.test', '/\\\\evil.test', '/a\\b', '\\evil.test', '/ x', 'javascript:alert(1)', 'ftp://a.test']) {
      const cta = parseSection(section('section.cta', { primaryLink: { label: 'L', url } }), context) as { primaryLink?: unknown }
      expect(cta.primaryLink, url).toBeUndefined()
    }
    // A percent-encoded backslash stays a path on the site in browsers
    expect(parseSection(section('section.cta', { primaryLink: { label: 'L', url: '/%5Cevil.test' } }), context)).toMatchObject({ primaryLink: { url: '/%5Cevil.test' } })
  })

  it('keeps the icon, the link and the badges of a feature, and drops an invalid one alone', () => {
    const parse = (item: Record<string, unknown>): unknown => {
      const parsed = parseSection({ __component: 'section.feature-grid', variant: 'numbered', iconStyle: 'filled', items: [{ title: 'One', ...item }] }, context) as { variant: string, iconStyle: string, items: unknown[] }
      expect(parsed).toMatchObject({ variant: 'numbered', iconStyle: 'filled' })
      expect(pageSectionSchema.safeParse(parsed).success).toBe(true)
      return parsed.items[0]
    }
    const mark = { url: '/uploads/a.png', width: 800, height: 600, mime: 'image/png' }
    const badges = [{ id: 1, label: 'Vue', icon: null, customIcon: image, url: 'https://vuejs.org' }, { id: 2, label: 'Leaf', icon: 'leaf', customIcon: null, url: null }]
    expect(parse({ icon: 'map-pin', link, badges })).toEqual({ title: 'One', icon: 'map-pin', link: { label: 'Read', url: '/blog' }, badges: [{ label: 'Vue', customIcon: mark, url: 'https://vuejs.org' }, { label: 'Leaf', icon: 'leaf' }] })
    expect(parse({ icon: null, link: null, badges: [] })).toEqual({ title: 'One' })
    expect(parse({ icon: '../../etc/passwd', link: { label: 'Read', url: 'javascript:alert(1)' }, badges: [{ label: ' ' }, { label: 'Kept', icon: 'Not a name', customIcon: { url: 'https://evil.test/a.png' }, url: '//evil.test' }] })).toEqual({ title: 'One', badges: [{ label: 'Kept' }] })
  })

  it('keeps the icon, its position, external and download of a link, and drops an invalid one alone', () => {
    const parse = (extra: Record<string, unknown>): unknown =>
      JSON.parse(JSON.stringify((parseSection(section('section.cta', { primaryLink: { ...link, ...extra } }), context) as { primaryLink?: unknown }).primaryLink))
    const fields = { icon: 'map-pin', iconPosition: 'only', external: true, download: true }
    expect(parse({ ...fields, target: '_blank' })).toEqual({ label: 'Read', url: '/blog', ...fields })
    // As Strapi sends a link saved without them
    expect(parse({ icon: null, iconPosition: null, external: null, download: null })).toEqual({ label: 'Read', url: '/blog' })
    expect(parse({ icon: '../../etc/passwd', iconPosition: 'above', external: 'yes', download: 1 })).toEqual({ label: 'Read', url: '/blog' })
    const sent = parseSection(section('section.cta', { primaryLink: { ...link, ...fields } }), context)
    expect(pageSectionSchema.safeParse(JSON.parse(JSON.stringify(sent))).success).toBe(true)
  })

  it('accepts media from site paths and trusted origins only', () => {
    function heroMedia(url: string): unknown {
      return (parseSection(section('section.hero', { media: { ...image, url } }), context) as { media?: unknown }).media
    }
    for (const url of ['/uploads/a.png', 'https://media.test/a.png', 'http://127.0.0.1:1337/uploads/a.png']) expect(heroMedia(url), url).toBeDefined()
    for (const url of ['https://evil.test/a.png', 'https://media.test.evil.test/a.png', 'http://media.test/a.png', '//media.test/a.png', '/\\evil.test/a.png', '/theme/images/a.png', '/_theme/media/a.svg', '/uploads/../x.png', '/other.png', 'data:image/png;base64,AA', 'javascript:alert(1)']) {
      expect(heroMedia(url), url).toBeUndefined()
    }
  })

  it('keeps only http(s) logo links', () => {
    const logos = [{ image, name: 'A', url: '/internal' }]
    const cloud = parseSection(section('section.logo-cloud', { logos }), context) as { logos: Array<{ name: string, url?: string }> }
    expect(cloud.logos[0]).toMatchObject({ name: 'A' })
    expect(cloud.logos[0]!.url).toBeUndefined()
  })

  it('drops invalid items one by one', () => {
    const stats = parseSection(section('section.stats', { items: [{ value: '1' }, { value: '2', label: 'two' }] }), context)
    expect(stats).toMatchObject({ items: [{ value: '2', label: 'two' }] })
  })

  it('renders Markdown to HTML on the server', () => {
    expect(parseSection(section('section.rich-text'), context)).toEqual({ __component: 'section.rich-text', html: '<p>## About</p>' })
    expect(parseSection(section('section.media-showcase'), context)).toMatchObject({ html: '<p>Some **text**</p>' })
    expect(parseSection(section('section.faq'), context)).toMatchObject({ items: [{ question: 'Q?', html: '<p>A.</p>' }] })
  })

  it('keeps the eyebrow and the bullets of a media showcase, and drops an invalid bullet or icon alone', () => {
    const bullets = [
      { id: 1, itemId: 'b-1', text: ' Sun ', icon: 'sun' },
      { id: 2, itemId: null, text: 'Water', icon: null },
      { id: 3, text: ' ', icon: 'leaf' },
      { id: 4, text: 'Bad icon', icon: '../x' },
    ]
    const parsed = parseSection(section('section.media-showcase', { eyebrow: 'Spring', anchor: 'spring', bullets }), context)
    expect(parsed).toMatchObject({ eyebrow: 'Spring', bullets: [{ itemId: 'b-1', text: 'Sun', icon: 'sun' }, { text: 'Water' }, { text: 'Bad icon' }] })
    expect(parsed).not.toHaveProperty('anchor')
    expect(pageSectionSchema.safeParse(parsed).success).toBe(true)
    // A list with no bullet left is no list, and the block stays
    expect(parseSection(section('section.media-showcase', { bullets: [{ text: null }] }), context)).toHaveProperty('bullets', undefined)
  })

  it('keeps the media of a cta, and drops an invalid one alone', () => {
    const parsed = parseSection(section('section.cta', { media: { ...image, alternativeText: 'Pots' } }), context)
    expect(parsed).toMatchObject({ title: 'Go', media: { url: '/uploads/a.png', alternativeText: 'Pots', width: 800, height: 600, mime: 'image/png' } })
    expect(parsed).not.toHaveProperty('media.formats')
    expect(pageSectionSchema.safeParse(parsed).success).toBe(true)
    // None stored, and a file on an origin the site does not trust: the call to action stays
    for (const media of [null, { ...image, url: 'https://evil.test/a.png' }]) {
      const without = parseSection(section('section.cta', { media }), context)
      expect(without).toMatchObject({ title: 'Go', primaryLink: { url: '/blog' }, media: undefined })
      expect(pageSectionSchema.safeParse(without).success).toBe(true)
    }
  })

  it('keeps defaultOpen of a faq item and reads a stored item with none as closed', () => {
    const items = [
      { question: 'Open?', answer: 'Yes.', defaultOpen: true },
      { question: 'Closed?', answer: 'No.', defaultOpen: false },
      { question: 'Stored before the field?', answer: 'Null.', defaultOpen: null },
      { question: 'Missing?', answer: 'Absent.' },
    ]
    const parsed = parseSection(section('section.faq', { items }), context)
    expect(parsed).toMatchObject({ items: [{ defaultOpen: true }, { defaultOpen: false }, { defaultOpen: false }, { defaultOpen: false }] })
  })

  it('splits plan features by line', () => {
    expect(parseSection(section('section.pricing'), context)).toMatchObject({ plans: [{ features: ['A', 'B'], recommended: false }] })
  })

  it('keeps the features, prices and currency of a plan, names the marker of each feature, and drops an invalid one alone', () => {
    const plan = {
      name: 'Gardener',
      price: null,
      features: null,
      featureItems: [
        { id: 1, itemId: null, text: '8 seed packs', included: true, icon: null },
        { id: 2, text: 'A guide', included: null, icon: 'leaf' },
        { id: 3, text: 'Support', included: false, icon: 'mail' },
        { id: 4, text: ' ', included: true },
        { id: 5, text: 'Bad icon', included: true, icon: '../x' },
      ],
      prices: [{ id: 1, period: 'month', amount: ' 12 ' }, { id: 2, period: 'week', amount: '3' }, { id: 3, period: 'year', amount: null }],
      currency: 'EUR',
      priceNote: 'from',
      highlightLabel: 'Most chosen',
    }
    expect(parseSection(section('section.pricing', { plans: [plan, { name: 'Free', currency: 'eur', prices: [], featureItems: [], priceNote: '' }] }), context)).toHaveProperty('plans', [
      {
        name: 'Gardener',
        features: [],
        featureItems: [
          { text: '8 seed packs', included: true, icon: 'check' },
          { text: 'A guide', included: true, icon: 'leaf' },
          { text: 'Support', included: false, icon: 'x' },
          { text: 'Bad icon', included: true, icon: 'check' },
        ],
        prices: [{ period: 'month', amount: '12' }],
        currency: 'EUR',
        priceNote: 'from',
        highlightLabel: 'Most chosen',
        recommended: false,
      },
      { name: 'Free', features: [], recommended: false },
    ])
  })

  it('clamps the post list count and keeps one filter', () => {
    expect(parseSection(section('section.post-list', { count: 99 }), context)).toMatchObject({ count: 12, category: 'linux', posts: [] })
    expect(parseSection(section('section.post-list', { count: 0 }), context)).toMatchObject({ count: 1 })
    expect(parseSection(section('section.post-list', { count: null }), context)).toMatchObject({ count: 3 })
    const both = parseSection(section('section.post-list', { tag: { slug: 'vue' } }), context)
    expect(both).toMatchObject({ category: 'linux' })
    expect(both).not.toHaveProperty('tag')
    expect(parseSection(section('section.post-list', { category: null, tag: { slug: 'vue' } }), context)).toMatchObject({ tag: 'vue' })
  })
})

describe('parsePage', () => {
  const raw = {
    id: 1,
    documentId: 'page-1',
    title: 'Showcase',
    slug: 'showcase',
    locale: 'en',
    seo: { id: 3, metaTitle: 'T', metaDescription: 'D', metaImage: image, metaSocial: [] },
    sections: [section('section.hero'), { __component: 'section.carousel' }, section('section.cta', { title: '' }), section('section.rich-text')],
    localizations: [{ slug: 'muestra', locale: 'es' }, { slug: 'x', locale: 'fr' }, { slug: 'BAD SLUG', locale: 'es' }],
  }

  it('drops invalid and unknown sections alone, keeping order', () => {
    const page = parsePage(raw, context)
    expect(page?.sections.map(item => item.__component)).toEqual(['section.hero', 'section.rich-text'])
  })

  it('returns the SEO, the locale and the translations for hreflang', () => {
    expect(parsePage(raw, context)).toMatchObject({
      documentId: 'page-1',
      title: 'Showcase',
      slug: 'showcase',
      locale: 'en',
      seo: { metaTitle: 'T', metaDescription: 'D', metaImage: { url: '/uploads/a.png' } },
      translations: [{ slug: 'muestra', locale: 'es' }],
    })
  })

  it('accepts a page without sections, SEO or localizations', () => {
    expect(parsePage({ documentId: 'p', title: 'T', slug: 't', sections: null, seo: null }, context)).toEqual({
      documentId: 'p',
      title: 'T',
      slug: 't',
      sections: [],
      translations: [],
    })
  })

  it('keeps a canonical URL only on the site origin', () => {
    function canonical(url: string): unknown {
      return parsePage({ ...raw, seo: { ...raw.seo, canonicalURL: url } }, context)?.seo?.canonicalURL
    }
    expect(canonical('https://bogdev.test/showcase')).toBe('https://bogdev.test/showcase')
    for (const url of ['https://evil.test/showcase', 'http://bogdev.test/x', 'https://bogdev.test.evil.test/', '/showcase', 'javascript:alert(1)']) {
      expect(canonical(url), url).toBeUndefined()
    }
    expect(parsePage({ ...raw, seo: { ...raw.seo, canonicalURL: 'https://bogdev.test/x' } }, { ...context, siteUrl: undefined! })?.seo?.canonicalURL).toBeUndefined()
  })

  it('keeps the robots meta only when every token is a known directive', () => {
    function robots(value: string): unknown {
      return parsePage({ ...raw, seo: { ...raw.seo, metaRobots: value } }, context)?.seo?.metaRobots
    }
    for (const value of ['noindex', 'noindex, nofollow', 'index,follow,max-image-preview:large', 'NOARCHIVE', 'max-snippet:-1']) expect(robots(value), value).toBe(value)
    for (const value of ['noindex, <script>', 'unavailable_after: 1 Jan 2030', 'index;follow', 'max-image-preview:huge', 'noindex,']) expect(robots(value), value).toBeUndefined()
  })

  it('drops an invalid SEO alone', () => {
    expect(parsePage({ ...raw, seo: { metaTitle: '' } }, context)).not.toHaveProperty('seo')
  })

  it('is null without a title or a valid slug', () => {
    expect(parsePage({ ...raw, title: '' }, context)).toBeNull()
    expect(parsePage({ ...raw, slug: 'Bad Slug' }, context)).toBeNull()
    expect(parsePage(null, context)).toBeNull()
  })
})

describe('the instance ids of a page', () => {
  const page = (sections: unknown[]): unknown => ({ documentId: 'd', title: 'T', slug: 't', sections })

  it('keeps the blockId of every block and the itemId of every repeatable item, and drops an empty or null one', () => {
    const parsed = parsePage(page([
      { __component: 'section.feature-grid', blockId: 'b-1', variant: 'grid', items: [{ itemId: 'i-1', title: 'One' }, { itemId: null, title: 'Two' }] },
      { __component: 'section.stats', blockId: 'b-2', items: [{ itemId: 'i-2', value: '4', label: 'x' }] },
      { __component: 'section.logo-cloud', blockId: 'b-3', logos: [{ itemId: 'i-3', image, name: 'Seeds' }] },
      { __component: 'section.testimonials', blockId: 'b-4', items: [{ itemId: 'i-4', quote: 'q', author: 'Sam' }] },
      { __component: 'section.pricing', blockId: 'b-5', plans: [{ itemId: 'i-5', name: 'A', price: '$1' }] },
      { __component: 'section.faq', blockId: 'b-6', items: [{ itemId: 'i-6', question: 'Q?', answer: 'A.' }] },
      { __component: 'section.cta', blockId: '', title: 'Go' },
      { __component: 'section.newsletter', blockId: null },
    ]), context)
    const sections = parsed?.sections as unknown as Array<{ blockId?: string, items?: Array<{ itemId?: string }>, logos?: Array<{ itemId?: string }>, plans?: Array<{ itemId?: string }> }>
    expect(sections.map(section => section.blockId)).toEqual(['b-1', 'b-2', 'b-3', 'b-4', 'b-5', 'b-6', undefined, undefined])
    expect(sections[0]!.items!.map(item => item.itemId)).toEqual(['i-1', undefined])
    expect([sections[1]!.items![0]!.itemId, sections[2]!.logos![0]!.itemId, sections[3]!.items![0]!.itemId, sections[4]!.plans![0]!.itemId, sections[5]!.items![0]!.itemId]).toEqual(['i-2', 'i-3', 'i-4', 'i-5', 'i-6'])
  })
})

describe('pageParamsSchema', () => {
  it('accepts uid-shaped slugs only', () => {
    for (const slug of ['showcase', 'muestra', 'a', 'my-page_2', 'v1.0']) expect(pageParamsSchema.safeParse({ slug }).success).toBe(true)
    for (const slug of ['', 'Showcase', 'a b', '../x', '-x', 'a/b', 'x'.repeat(65), undefined]) expect(pageParamsSchema.safeParse({ slug }).success).toBe(false)
  })
})

describe('parseSection of a newsletter', () => {
  const fields = ['consentText', 'successMessage', 'placeholder'] as const

  it('keeps a filled consentText, successMessage and placeholder', () => {
    const parsed = parseSection(section('section.newsletter', { consentText: 'I agree (Ley 1581).', successMessage: 'Done.', placeholder: 'your address' }), context)
    expect(parsed).toMatchObject({ consentText: 'I agree (Ley 1581).', successMessage: 'Done.', placeholder: 'your address' })
  })

  it('reads a stored null, empty or blank value as unset', () => {
    for (const value of [null, '', '   ']) {
      const parsed = parseSection(section('section.newsletter', Object.fromEntries(fields.map(name => [name, value]))), context) as unknown as Record<string, unknown>
      expect(parsed, String(value)).not.toBeNull()
      for (const name of fields) expect(parsed[name], `${name} ${JSON.stringify(value)}`).toBeUndefined()
    }
  })
})

describe('parseSection of a testimonial', () => {
  const testimonials = (item: Record<string, unknown>): unknown => parseSection({ __component: 'section.testimonials', variant: 'grid', items: [{ quote: 'Nice', author: 'Sam', ...item }] }, context)
  const itemOf = (parsed: unknown): Record<string, unknown> => (parsed as { items: Array<Record<string, unknown>> }).items[0]!

  it('keeps the source URL, the logo and the rating', () => {
    const item = itemOf(testimonials({ sourceUrl: 'https://garden.example.com/letters/1', logo: image, rating: 4 }))
    expect(item).toMatchObject({ sourceUrl: 'https://garden.example.com/letters/1', logo: { url: '/uploads/a.png', width: 800, height: 600 }, rating: 4 })
    expect(item.logo).not.toHaveProperty('formats')
  })

  it('leaves out the three fields of a testimonial stored before them, null or absent', () => {
    for (const stored of [{}, { sourceUrl: null, logo: null, rating: null }, { sourceUrl: '', rating: 0 }]) {
      const item = itemOf(testimonials(stored))
      expect(item, JSON.stringify(stored)).toEqual({ quote: 'Nice', author: 'Sam' })
    }
  })

  it('drops a rating outside 1 to 5 or not a whole number, and keeps the quotation', () => {
    for (const rating of [6, 0, -1, 4.5, '4', 5.0001, Number.NaN]) {
      const item = itemOf(testimonials({ rating }))
      expect(item, String(rating)).toEqual({ quote: 'Nice', author: 'Sam' })
    }
    expect(itemOf(testimonials({ rating: 1 })).rating).toBe(1)
    expect(itemOf(testimonials({ rating: 5 })).rating).toBe(5)
  })

  it('drops a source URL that is not http or https, and a logo that is not on the site\'s media origins', () => {
    for (const sourceUrl of ['javascript:alert(1)', 'mailto:a@b.test', '/letters/1', 'ftp://a.test/x', 'https://a.test/x y', 'data:text/html,x']) {
      expect(itemOf(testimonials({ sourceUrl })).sourceUrl, sourceUrl).toBeUndefined()
    }
    expect(itemOf(testimonials({ logo: { ...image, url: 'https://evil.test/logo.png' } })).logo).toBeUndefined()
  })
})

describe('the post list fields of #444', () => {
  const list = (fields: Record<string, unknown>) => parseSection({ __component: 'section.post-list', variant: 'cards', count: 3, ...fields }, context)

  it('keeps the featured variant, showExcerpt and sort, and drops what the CMS cannot have stored', () => {
    expect(list({ variant: 'featured', showExcerpt: false, sort: 'alphabetical' })).toMatchObject({ variant: 'featured', showExcerpt: false, sort: 'alphabetical', posts: [] })
    expect(list({ sort: 'oldest', showExcerpt: true })).toMatchObject({ sort: 'oldest', showExcerpt: true })
    // A list stored before the fields existed returns null for both: it has neither
    expect(list({ showExcerpt: null, sort: null })).toMatchObject({ showExcerpt: undefined, sort: undefined })
    expect(list({ sort: 'random', showExcerpt: 'no' })).toMatchObject({ sort: undefined, showExcerpt: undefined })
  })
})
