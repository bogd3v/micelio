import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createSSRApp, defineComponent, h, provide } from 'vue'
import { renderToString } from 'vue/server-renderer'
import SectionHead from '~/components/section/SectionHead.vue'
import { TRUSTED_MEDIA_PREFIX } from '~/constants/media'
import SectionRenderer from '~/components/section/SectionRenderer.vue'
import BlocksRenderer from '~/components/strapi/BlocksRenderer.vue'
import RichTextBlock from '~/components/strapi/RichTextBlock.vue'
import { knownSections } from '~/helpers/pages'
import { parseSection } from '../../server/schemas/page'
import { blockMarkers } from '~/helpers/previewBlocks'
import { withoutUndefined } from '~/helpers/site'
import { PAGE_SECTION_COMPONENTS } from '~/interfaces'
import type { FeatureGridSection, HeroSection, PageLink, PageMedia, PageSection, PostListItem } from '~/interfaces'

function image(name: string, extra: Partial<PageMedia> = {}): PageMedia {
  return { url: `/uploads/${name}`, alternativeText: name, width: 1200, height: 630, mime: 'image/png', ...extra }
}

function link(label: string, url: string): PageLink {
  return { label, url }
}

const svg = (name: string): PageMedia => image(name, { mime: 'image/svg+xml', width: 64, height: 64 })

const post: PostListItem = {
  id: 1,
  documentId: 'post-1',
  title: 'Starting a balcony garden',
  slug: 'starting-a-balcony-garden',
  description: 'Four hours of sun are enough.',
  publishedAt: '2026-09-24T15:00:00.000Z',
  category: { slug: 'software', name: 'Software' },
}

const sections = {
  hero: (variant: 'centered' | 'split' | 'full-bleed'): HeroSection => ({
    __component: 'section.hero',
    variant,
    title: 'Grow food where you live',
    text: 'A demo of every section.',
    primaryLink: link('Read the notes', '/blog'),
    secondaryLink: link('Micelio', 'https://github.com/bogd3v/micelio'),
    media: image('hero.png'),
  }),
  featureGrid: (variant: FeatureGridSection['variant']): PageSection => ({
    __component: 'section.feature-grid',
    variant,
    title: 'What you need',
    items: [
      { icon: 'sun', title: 'Light', text: 'Four hours of sun.' },
      { title: 'Patience' },
    ],
  }),
  mediaShowcase: (variant: 'left' | 'right' | 'stacked'): PageSection => ({
    __component: 'section.media-showcase',
    variant,
    title: 'A balcony in spring',
    html: '<p>Lettuce, basil and <strong>cherry tomatoes</strong>.</p>',
    media: image('balcony.png'),
    link: link('How to start', '/blog/starting-a-balcony-garden'),
  }),
  stats: (variant: 'row' | 'cards'): PageSection => ({
    __component: 'section.stats',
    variant,
    title: 'One small garden',
    items: [{ value: '4 h', label: 'of sun a day' }, { value: '12', label: 'pots' }],
  }),
  logoCloud: (variant: 'row' | 'marquee'): PageSection => ({
    __component: 'section.logo-cloud',
    variant,
    title: 'Friends of the garden',
    logos: [
      { image: svg('logo-circle.svg'), name: 'Circle Seeds', url: 'https://circle.example.com' },
      { image: svg('logo-square.svg'), name: 'Square Soil' },
    ],
  }),
  testimonials: (variant: 'single' | 'grid'): PageSection => ({
    __component: 'section.testimonials',
    variant,
    title: 'What neighbors say',
    items: [
      { quote: 'The basil smells all the way to the street.', author: 'Sam', role: 'Neighbor', avatar: image('sam.png', { width: 96, height: 96 }) },
      { quote: 'I started my own pots.', author: 'Robin' },
    ],
  }),
  pricing: (variant: 'cards' | 'table'): PageSection => ({
    __component: 'section.pricing',
    variant,
    title: 'Seed boxes',
    plans: [
      { name: 'Starter', price: '$5', period: 'per season', features: ['3 seed packs', 'A planting guide'], recommended: false },
      { name: 'Gardener', price: '$12', features: ['8 seed packs'], recommended: true, link: link('Choose', '/') },
    ],
  }),
  faq: (variant: 'list' | 'two-columns'): PageSection => ({
    __component: 'section.faq',
    variant,
    title: 'Questions',
    items: [
      { question: 'Do I need a garden?', html: '<p>No: a balcony is enough.</p>' },
      { question: 'Is this site real?', html: '<p>It is a demo of <a href="https://github.com/bogd3v/micelio">Micelio</a>.</p>' },
    ],
  }),
  cta: (variant: 'banner' | 'card'): PageSection => ({
    __component: 'section.cta',
    variant,
    title: 'Start this weekend',
    text: 'One pot, one plant.',
    primaryLink: link('Read the guide', '/blog'),
  }),
  postList: (variant: 'cards' | 'list', posts: PostListItem[] = [post]): PageSection => ({
    __component: 'section.post-list',
    variant,
    title: 'From the garden',
    count: 3,
    posts,
  }),
  newsletter: (variant: 'inline' | 'card'): PageSection => ({
    __component: 'section.newsletter',
    variant,
    title: 'Notes by email',
    text: 'One email per season.',
    buttonLabel: 'Subscribe me',
  }),
  richText: (): PageSection => ({
    __component: 'section.rich-text',
    html: '<h2>About this page</h2><p>Every section appears once.</p>',
  }),
  gallery: (variant: 'grid' | 'masonry'): PageSection => ({
    __component: 'section.gallery',
    variant,
    title: 'Through the year',
    images: [image('balcony.png'), image('summer.png'), image('autumn.png')],
  }),
  scene: (variant: 'background' | 'inline'): PageSection => ({
    __component: 'section.scene',
    variant,
    model: image('triangle.glb', { mime: 'model/gltf-binary', width: undefined!, height: undefined! }),
    poster: image('triangle-poster.png'),
    alt: 'A green triangle',
    title: 'A scene',
    text: 'Static preview.',
  }),
}

async function render(section: PageSection, route?: string) {
  const wrapper = await mountSuspended(SectionRenderer, { props: { sections: [section] }, ...withoutUndefined({ route }) })
  return wrapper
}

function root(wrapper: Awaited<ReturnType<typeof render>>) {
  return wrapper.get('section.myc-section')
}

describe('SectionRenderer', () => {
  it('renders nothing for no sections, an unknown component or a missing list', async () => {
    for (const value of [[], null, undefined, [{ __component: 'section.carousel' } as unknown as PageSection]]) {
      const wrapper = await mountSuspended(SectionRenderer, { props: { sections: value } })
      expect(wrapper.find('section').exists()).toBe(false)
    }
  })

  it('renders known sections in order and skips unknown ones', async () => {
    const wrapper = await mountSuspended(SectionRenderer, {
      props: { sections: [sections.cta('banner'), { __component: 'section.carousel' } as unknown as PageSection, sections.richText()] },
    })
    const rendered = wrapper.findAll('section.myc-section')
    expect(rendered.map(node => node.attributes('data-section'))).toEqual(['cta', 'rich-text'])
  })

  it('names a page with its title as the h1 unless a hero opens it', async () => {
    const titled = await mountSuspended(SectionRenderer, { props: { sections: [sections.cta('banner')], pageTitle: 'Many lists' } })
    expect(titled.findAll('h1').map(node => node.text())).toEqual(['Many lists'])
    const heroed = await mountSuspended(SectionRenderer, { props: { sections: [sections.hero('centered'), sections.cta('banner')], pageTitle: 'Many lists' } })
    expect(heroed.findAll('h1')).toHaveLength(1)
    expect(heroed.find('[data-section="title"]').exists()).toBe(false)
    const plain = await mountSuspended(SectionRenderer, { props: { sections: [sections.cta('banner')] } })
    expect(plain.find('h1').exists()).toBe(false)
  })

  it('marks the root of each rendered section by position only when asked, and a section that renders nothing shifts none', async () => {
    // A list the server did not resolve has no `posts` at all, which renders nothing
    const empty = { ...sections.postList('cards'), posts: undefined } as unknown as PageSection
    const list = [empty, sections.postList('cards'), { __component: 'section.carousel' } as unknown as PageSection, sections.cta('banner')]
    const markers = knownSections(list).map((section, index) => blockMarkers(section.__component, index))
    const marked = await mountSuspended(SectionRenderer, { props: { sections: list, markers } })
    // The empty list has no root; the filled one is block 1 and the call to action block 2, as the admin's addresses count them
    expect(marked.findAll('section.myc-section').map(node => [node.attributes('data-myc-block'), node.attributes('data-myc-index')])).toEqual([['post-list', '1'], ['cta', '2']])
    // The public pages never carry the markers (ADR 0019, section 5)
    const plain = await mountSuspended(SectionRenderer, { props: { sections: list } })
    expect(plain.html()).not.toContain('data-myc-')
  })

  it('keys blocks by blockId and items by itemId, and keeps the order after a reorder', async () => {
    const cta = (blockId: string | undefined, title: string): PageSection => ({ ...sections.cta('banner'), title, blockId } as PageSection)
    const grid = (blockId: string | undefined, ids: Array<string | undefined>): PageSection => ({
      __component: 'section.feature-grid',
      variant: 'grid',
      blockId: blockId!,
      items: ids.map((itemId, at) => withoutUndefined({ itemId, title: `Item ${at}${itemId ?? ''}` })),
    })
    const [one, two, three] = [cta('b-one', 'First'), cta('b-two', 'Second'), cta('b-three', 'Third')]
    const wrapper = await mountSuspended(SectionRenderer, { props: { sections: [one, two, three] } })
    const rootOf = (title: string) => wrapper.findAll('section.myc-section').find(node => node.text().includes(title))!.element
    const [first, second] = [rootOf('First'), rootOf('Second')]
    await wrapper.setProps({ sections: [three, two, one] })
    // The nodes of a block follow its blockId: they moved, none was rebuilt in place with another block's text
    expect(wrapper.findAll('section.myc-section').map(node => node.get('h2').text())).toEqual(['Third', 'Second', 'First'])
    expect(rootOf('First')).toBe(first)
    expect(rootOf('Second')).toBe(second)

    const items = await mountSuspended(SectionRenderer, { props: { sections: [grid('g', ['i-a', 'i-b', 'i-c'])] } })
    const [a, b] = items.findAll('li.myc-section-item').map(node => node.element)
    await items.setProps({ sections: [grid('g', ['i-c', 'i-b', 'i-a'])] })
    const reordered = items.findAll('li.myc-section-item')
    expect(reordered.map(node => node.text())).toEqual(['Item 0i-c', 'Item 1i-b', 'Item 2i-a'])
    expect(reordered[2]!.element).toBe(a)
    expect(reordered[1]!.element).toBe(b)

    // A block with no id keeps the position: the second node stays the second, whatever it holds now
    const plain = await mountSuspended(SectionRenderer, { props: { sections: [cta(undefined, 'First'), cta(undefined, 'Second')] } })
    const [before] = plain.findAll('section.myc-section').map(node => node.element)
    await plain.setProps({ sections: [cta(undefined, 'Second'), cta(undefined, 'First')] })
    expect(plain.findAll('section.myc-section')[0]!.element).toBe(before)
    expect(plain.findAll('section.myc-section').map(node => node.get('h2').text())).toEqual(['Second', 'First'])
  })

  it('labels each section with its heading', async () => {
    const wrapper = await render(sections.cta('banner'))
    const heading = wrapper.get('h2.myc-section-title')
    expect(root(wrapper).attributes('aria-labelledby')).toBe(heading.attributes('id'))
  })
})

describe('SectionHead', () => {
  const featureGrid = (extra: Record<string, unknown> = {}): PageSection => ({ ...sections.featureGrid('grid'), text: 'A lead.', ...extra }) as PageSection

  it('SectionHead renders the eyebrow and an anchored heading with a self-link', async () => {
    const wrapper = await render(featureGrid({ eyebrow: 'The basics', anchor: 'what-you-need' }))
    const head = wrapper.get('.myc-section-head')
    expect(head.element.firstElementChild?.outerHTML).toBe('<p class="myc-eyebrow">The basics</p>')
    const heading = head.get('h2.myc-section-title')
    expect(heading.attributes('id')).toBe('what-you-need')
    expect(heading.findAll('a')).toHaveLength(1)
    expect(heading.get('a').attributes('href')).toBe('#what-you-need')
    expect(heading.get('a').text()).toBe('What you need')
    expect(root(wrapper).attributes('aria-labelledby')).toBe('what-you-need')
    // The eyebrow comes before the title
    expect(head.element.children[0]!.tagName).toBe('P')
    expect(head.element.children[1]!.tagName).toBe('H2')
  })

  it('SectionHead without eyebrow or anchor renders as before', async () => {
    const wrapper = await render(featureGrid())
    const head = wrapper.get('.myc-section-head')
    const heading = head.get('h2.myc-section-title')
    expect(heading.html()).toBe(`<h2 id="${heading.attributes('id')}" class="myc-section-title">What you need</h2>`)
    expect(heading.find('a').exists()).toBe(false)
    expect(head.find('.myc-eyebrow').exists()).toBe(false)
    expect(head.findAll(':scope > *').map(node => node.element.tagName)).toEqual(['H2', 'P'])
    expect(root(wrapper).attributes('aria-labelledby')).toBe(heading.attributes('id'))
  })

  it('server-renders a head without eyebrow or anchor byte for byte as before: no placeholder, no wrapper around the title', async () => {
    const html = (props: Record<string, unknown>): Promise<string> => renderToString(createSSRApp({ render: () => h(SectionHead, { titleId: 't', ...props }) }))
    // The exact HTML of SectionHead.vue on origin/main
    expect(await html({ title: 'What you need', text: 'A lead.' })).toBe('<div class="myc-section-head"><h2 id="t" class="myc-section-title">What you need</h2><p class="myc-section-text">A lead.</p></div>')
    expect(await html({ title: 'What you need' })).toBe('<div class="myc-section-head"><h2 id="t" class="myc-section-title">What you need</h2><!--v-if--></div>')
    expect(await html({ text: 'A lead.' })).toBe('<div class="myc-section-head"><!--v-if--><p class="myc-section-text">A lead.</p></div>')
    expect(await html({ title: 'T', level: 1, eyebrow: null, anchor: null })).toBe('<div class="myc-section-head"><h1 id="t" class="myc-section-title">T</h1><!--v-if--></div>')
    expect(await html({})).toBe('<!--v-if-->')
    // With the fields: the eyebrow first, the anchor on the heading with its self-link
    expect(await html({ title: 'T', eyebrow: 'E', anchor: 'a' })).toBe('<div class="myc-section-head"><p class="myc-eyebrow">E</p><h2 id="a" class="myc-section-title"><a href="#a">T</a></h2><!--v-if--></div>')
  })

  it('renders an eyebrow alone, and an anchor without a title adds no id or link', async () => {
    const eyebrowOnly = await render({ __component: 'section.faq', variant: 'list', eyebrow: 'Help', anchor: 'help', items: [{ question: 'Q?', html: '<p>A.</p>' }] })
    expect(eyebrowOnly.get('.myc-section-head').html()).toContain('<p class="myc-eyebrow">Help</p>')
    expect(eyebrowOnly.find('.myc-section-head h2').exists()).toBe(false)
    expect(eyebrowOnly.find('#help').exists()).toBe(false)
    expect(root(eyebrowOnly).attributes('aria-labelledby')).toBeUndefined()
  })

  it('anchors a hero heading', async () => {
    const wrapper = await render({ ...sections.hero('centered'), anchor: 'top' })
    expect(wrapper.get('h2#top.myc-section-title > a[href="#top"]').text()).toBe('Grow food where you live')
  })
})

describe('hero', () => {
  it.each(['centered', 'split', 'full-bleed'] as const)('renders the %s variant', async (variant) => {
    const wrapper = await render(sections.hero(variant))
    expect(root(wrapper).attributes('data-section')).toBe('hero')
    expect(root(wrapper).attributes('data-variant')).toBe(variant)
    expect(wrapper.get('h2.myc-section-title').text()).toBe('Grow food where you live')
    expect(wrapper.findAll('h1')).toHaveLength(0)
    expect(wrapper.get('.myc-section-text').text()).toBe('A demo of every section.')
    expect(wrapper.findAll('.myc-section-actions a')).toHaveLength(2)
  })

  it('loads its image first, with dimensions, AVIF and WebP', async () => {
    const wrapper = await render(sections.hero('split'))
    const img = wrapper.get('.myc-section-media img')
    expect(img.attributes('loading')).toBe('eager')
    expect(img.attributes('fetchpriority')).toBe('high')
    expect(img.attributes('alt')).toBe('hero.png')
    expect(img.attributes('width')).toBe('1200')
    expect(img.attributes('height')).toBe('630')
    expect(wrapper.get('.myc-section-media').attributes('style')).toContain('aspect-ratio: var(--myc-ratio, 1200 / 630)')
    const types = wrapper.findAll('picture source').map(source => source.attributes('type'))
    expect(types).toContain('image/avif')
    expect(types).toContain('image/webp')
    expect(img.attributes('srcset')).toBeTruthy()
  })

  it('keeps a video playable except as a full-bleed background, where it is left out', async () => {
    const video = (variant: 'centered' | 'full-bleed'): PageSection => ({ ...sections.hero(variant), media: image('clip.mp4', { mime: 'video/mp4' }) })
    expect((await render(video('centered'))).find('video[controls]').exists()).toBe(true)
    const background = await render(video('full-bleed'))
    expect(background.find('video').exists()).toBe(false)
    expect(background.find('.myc-section-media').exists()).toBe(false)
    expect(background.get('h2').text()).toBe('Grow food where you live')
  })

  it('puts the full-bleed image behind the text', async () => {
    const wrapper = await render(sections.hero('full-bleed'))
    expect(root(wrapper).element.firstElementChild?.classList.contains('myc-section-media')).toBe(true)
  })

  it('localizes site paths and opens other sites with rel noopener and no target', async () => {
    const wrapper = await render(sections.hero('centered'))
    const [primary, secondary] = wrapper.findAll('.myc-section-actions a')
    expect(primary!.attributes('href')).toBe('/blog')
    expect(secondary!.attributes('href')).toBe('https://github.com/bogd3v/micelio')
    expect(secondary!.attributes('rel')).toBe('noopener')
    expect(secondary!.attributes('target')).toBeUndefined()
    expect(primary!.attributes('rel')).toBeUndefined()
  })

  it('prefixes site paths with the locale, once', async () => {
    const section = sections.hero('centered')
    section.primaryLink = link('Leer', '/blog')
    section.secondaryLink = link('Ya con prefijo', '/es/blog')
    const wrapper = await render(section, '/es')
    const [primary, secondary] = wrapper.findAll('.myc-section-actions a')
    expect(primary!.attributes('href')).toBe('/es/blog')
    expect(secondary!.attributes('href')).toBe('/es/blog')
  })

  it('keeps mailto links as they are and drops unsafe ones', async () => {
    const section = sections.hero('centered')
    section.primaryLink = link('Write', 'mailto:hola@example.com')
    section.secondaryLink = link('Evil', '//evil.example.com')
    const wrapper = await render(section)
    const links = wrapper.findAll('.myc-section-actions a')
    expect(links).toHaveLength(1)
    expect(links[0]!.attributes('href')).toBe('mailto:hola@example.com')
  })

  it('renders without media and without links', async () => {
    const section = { __component: 'section.hero', variant: 'centered', title: 'Only a title' } as PageSection
    const wrapper = await render(section)
    expect(wrapper.find('.myc-section-media').exists()).toBe(false)
    expect(wrapper.find('.myc-section-actions').exists()).toBe(false)
  })

  // bogd3v/micelio-cms#460: a full-bleed hero reads `background`, and `media` in the shape stored before the field; the other variants read `media` only
  it('a full-bleed hero paints background, and media when it has no background', async () => {
    const hero = (variant: 'centered' | 'split' | 'full-bleed', fields: Record<string, unknown>): PageSection => {
      const { media: _media, ...bare } = sections.hero(variant)
      return { ...bare, ...fields }
    }
    const painted = (wrapper: Awaited<ReturnType<typeof render>>): Array<string | undefined> => wrapper.findAll('.myc-section-media img').map(img => img.attributes('alt'))
    const both = { media: image('beside.png'), background: image('behind.png') }

    const fullBleed = await render(hero('full-bleed', both))
    expect(painted(fullBleed)).toEqual(['behind.png'])
    // Behind the text: the first child of the section, outside its inner box
    expect(root(fullBleed).element.firstElementChild?.querySelector('img')?.getAttribute('alt')).toBe('behind.png')
    expect(painted(await render(hero('full-bleed', { media: image('beside.png') })))).toEqual(['beside.png'])
    expect(painted(await render(hero('full-bleed', { background: image('behind.png') })))).toEqual(['behind.png'])
    for (const variant of ['centered', 'split'] as const) {
      expect(painted(await render(hero(variant, both))), variant).toEqual(['beside.png'])
      expect(painted(await render(hero(variant, { background: image('behind.png') }))), variant).toEqual([])
    }
    // A video background has no place behind the text: it is left out, and the media is not drawn in its stead
    const video = await render(hero('full-bleed', { ...both, background: image('clip.mp4', { mime: 'video/mp4' }) }))
    expect(video.find('video').exists()).toBe(false)
    expect(video.find('.myc-section-media').exists()).toBe(false)

    // As the page route builds it: the stored hero keeps both fields
    const context = { render: (markdown: string): string => `<p>${markdown}</p>`, siteUrl: 'https://site.test/', mediaOrigins: [] }
    const file = (name: string): Record<string, unknown> => ({ url: `/uploads/${name}`, alternativeText: name, width: 800, height: 600, mime: 'image/png' })
    const parsed = parseSection({ __component: 'section.hero', variant: 'full-bleed', title: 'T', media: file('beside.png'), background: file('behind.png') }, context)
    expect(painted(await render(parsed!))).toEqual(['behind.png'])
    // The shape stored before the field: Strapi answers `null`, which drops itself, and the media paints the background
    const old = parseSection({ __component: 'section.hero', variant: 'full-bleed', title: 'T', media: file('beside.png'), background: null }, context)
    expect((old as Extract<PageSection, { __component: 'section.hero' }>).background).toBeUndefined()
    expect(painted(await render(old!))).toEqual(['beside.png'])
  })

  it('the hero badge renders only with a text', async () => {
    const hero = (badge: unknown): PageSection => ({ ...sections.hero('centered'), eyebrow: 'New', badge } as PageSection)
    const wrapper = await render(hero({ text: 'v0.7 released', icon: 'leaf' }))
    const head = wrapper.get('.myc-section-head')
    // Above the eyebrow and the title, inside the head
    expect(head.findAll(':scope > *').map(node => node.classes()[0])).toEqual(['myc-section-badge', 'myc-eyebrow', 'myc-section-title', 'myc-section-text'])
    const badge = head.get('.myc-section-badge')
    expect(badge.text()).toBe('v0.7 released')
    // The icon is decoration beside the text: hidden from assistive technology, with no name of its own
    const icon = badge.get('svg.myc-icon')
    expect(icon.attributes('aria-hidden')).toBe('true')
    expect(icon.attributes('aria-label')).toBeUndefined()
    expect(icon.get('use').attributes('href')).toBe('#myc-i-leaf')
    // In the hero's iconStyle
    const filled = await render({ ...hero({ text: 'v0.7 released', icon: 'leaf' }), iconStyle: 'filled' } as PageSection)
    expect(filled.get('.myc-section-badge use').attributes('href')).toBe('#myc-i-leaf-filled')
    // Without an icon, the text alone
    const plain = await render(hero({ text: 'v0.7 released' }))
    expect(plain.get('.myc-section-badge').text()).toBe('v0.7 released')
    expect(plain.find('.myc-section-badge svg').exists()).toBe(false)

    // Without a text there is no badge, and the head renders as a head without one
    const before = (await render(hero(undefined))).get('.myc-section-head').html()
    for (const badgeWithoutText of [{ icon: 'leaf' }, { text: '', icon: 'leaf' }, null]) {
      const none = await render(hero(badgeWithoutText))
      expect(none.find('.myc-section-badge').exists(), JSON.stringify(badgeWithoutText)).toBe(false)
      expect(none.find('svg.myc-icon').exists(), JSON.stringify(badgeWithoutText)).toBe(false)
      expect(none.get('.myc-section-head').html(), JSON.stringify(badgeWithoutText)).toBe(before)
    }

    // As the page route builds it: a stored badge without a text is dropped whole, and an icon the catalogue cannot name drops itself alone
    const context = { render: (markdown: string): string => `<p>${markdown}</p>`, siteUrl: 'https://site.test/', mediaOrigins: [] }
    const stored = (badge: unknown): Extract<PageSection, { __component: 'section.hero' }> => parseSection({ __component: 'section.hero', variant: 'centered', title: 'T', badge }, context) as Extract<PageSection, { __component: 'section.hero' }>
    for (const badge of [{ id: 1, text: null, icon: 'leaf' }, { id: 1, text: '  ', icon: 'leaf' }, null]) expect(stored(badge).badge, JSON.stringify(badge)).toBeUndefined()
    expect(stored({ id: 1, text: 'v0.7 released', icon: 'leaf' }).badge).toEqual({ text: 'v0.7 released', icon: 'leaf' })
    expect(stored({ id: 1, text: 'v0.7 released', icon: 'Not a name' }).badge).toEqual({ text: 'v0.7 released' })
    expect(stored({ id: 1, text: 'v0.7 released', icon: null }).badge).toEqual({ text: 'v0.7 released' })
  })
})

describe('media paths', () => {
  it('renders media from Strapi uploads and absolute URLs only', async () => {
    const hero = (url: string): PageSection => ({ ...sections.hero('split'), media: image('x.png', { url }) })
    for (const url of ['/uploads/x.png', 'https://api.bogdev.com.co/uploads/x.png']) {
      expect((await render(hero(url))).find('.myc-section-media img').exists(), url).toBe(true)
    }
    for (const url of ['/theme/images/x.png', '/uploads/../x.png', '//evil.example.com/x.png', 'javascript:alert(1)', 'data:image/png;base64,AA']) {
      expect((await render(hero(url))).find('.myc-section-media').exists(), url).toBe(false)
    }
  })
})

describe('item headings', () => {
  it('uses h3 under a section title and h2 without one', async () => {
    const without = <T extends PageSection>(section: T): T => ({ ...section, title: undefined })
    for (const make of [sections.featureGrid('grid'), sections.pricing('cards'), sections.postList('list'), sections.postList('cards')]) {
      const titled = await render(make)
      expect(titled.findAll('h2'), make.__component).toHaveLength(1)
      expect(titled.findAll('h3').length, make.__component).toBeGreaterThan(0)
      const untitled = await render(without(make))
      expect(untitled.findAll('h3'), make.__component).toHaveLength(0)
      expect(untitled.findAll('h2').length, make.__component).toBeGreaterThan(0)
    }
  })
})

describe('feature grid', () => {
  it.each(['grid', 'list', 'bento'] as const)('renders the %s variant', async (variant) => {
    const wrapper = await render(sections.featureGrid(variant))
    expect(root(wrapper).attributes('data-variant')).toBe(variant)
    expect(wrapper.get('h2').text()).toBe('What you need')
    const items = wrapper.findAll('ul.myc-section-items > li.myc-section-item')
    expect(items).toHaveLength(2)
    expect(items[0]!.get('h3.myc-section-item-title').text()).toBe('Light')
    expect(items[0]!.get('.myc-section-item-text').text()).toBe('Four hours of sun.')
    expect(items[1]!.find('.myc-section-item-text').exists()).toBe(false)
  })

  const gridOf = (variant: FeatureGridSection['variant']): FeatureGridSection => sections.featureGrid(variant) as FeatureGridSection

  it('a feature item renders its icon from the sprite, its link around the title and its badges', async () => {
    const grid: FeatureGridSection = {
      ...gridOf('grid'),
      items: [
        {
          icon: 'sun',
          title: 'Light',
          text: 'Four hours of sun.',
          link: { ...link('Read about light', '/blog/light'), icon: 'arrow-right', iconPosition: 'end' },
          badges: [
            { label: 'Balcony', icon: 'leaf' },
            { label: 'Vue', customIcon: svg('vue.svg'), url: 'https://vuejs.org' },
            { label: 'Guide', url: '/blog/guide' },
          ],
        },
        { title: 'Patience' },
      ],
    }
    const wrapper = await render(grid)
    const [first, second] = wrapper.findAll('ul.myc-section-items > li.myc-section-item')
    // The icon is a decorative glyph of the sprite: no file is asked for
    const icon = first!.get('svg.myc-section-icon')
    expect(icon.attributes('aria-hidden')).toBe('true')
    expect(icon.get('use').attributes('href')).toBe('#myc-i-sun')
    // The title is the text of the link; the link's own label is not drawn, and its icon is
    const title = first!.get('h3.myc-section-item-title > a')
    expect(title.text()).toBe('Light')
    expect(title.attributes('href')).toBe('/blog/light')
    expect(title.get('use').attributes('href')).toBe('#myc-i-arrow-right')
    expect(first!.text()).not.toContain('Read about light')
    const badges = first!.findAll('ul.myc-section-badges > li.myc-section-badge')
    expect(badges.map(badge => badge.text())).toEqual(['Balcony', 'Vue', 'Guide'])
    expect(badges[0]!.get('svg.myc-icon').attributes('aria-hidden')).toBe('true')
    expect(badges[0]!.get('use').attributes('href')).toBe('#myc-i-leaf')
    expect(badges[0]!.find('a').exists()).toBe(false)
    // A brand's own mark is an image, decorative beside the label, loaded when it comes near
    const mark = badges[1]!.get('.myc-section-badge-mark img')
    expect(mark.attributes('src')).toMatch(/\/uploads\/vue\.svg$/)
    expect(mark.attributes('alt')).toBe('')
    expect(mark.attributes('loading')).toBe('lazy')
    expect(badges[1]!.get('a').attributes()).toMatchObject({ href: 'https://vuejs.org', rel: 'noopener' })
    expect(badges[2]!.get('a').attributes('href')).toBe('/blog/guide')
    // An item with none of them is the title alone
    expect(second!.html()).toBe('<li class="myc-section-item">\n  <!--v-if-->\n  <h3 class="myc-section-item-title">Patience</h3>\n  <!--v-if-->\n  <!--v-if-->\n</li>')

    // The section's `iconStyle` draws them all
    const filled = await render({ ...grid, iconStyle: 'filled' })
    expect(filled.findAll('use').map(use => use.attributes('href'))).toEqual(['#myc-i-sun-filled', '#myc-i-arrow-right-filled', '#myc-i-leaf-filled'])
  })

  it('keeps the title and the label of an item whose address the site refuses, and never hides a title behind an icon', async () => {
    const wrapper = await render({
      ...gridOf('grid'),
      items: [
        { title: 'Light', link: link('Go', 'javascript:alert(1)'), badges: [{ label: 'Sun', url: 'javascript:alert(1)' }] },
        { title: 'Pots', link: { ...link('Go', '/blog'), icon: 'plant', iconPosition: 'only' } },
      ],
    })
    const [first, second] = wrapper.findAll('li.myc-section-item')
    expect(first!.find('a').exists()).toBe(false)
    expect(first!.get('h3').text()).toBe('Light')
    expect(first!.get('.myc-section-badge').text()).toBe('Sun')
    expect(second!.get('h3 > a').text()).toBe('Pots')
    expect(second!.get('h3 > a svg').attributes('aria-hidden')).toBe('true')
  })

  it('the numbered variant numbers its items with a CSS counter', async () => {
    const wrapper = await render(sections.featureGrid('numbered'))
    expect(root(wrapper).attributes('data-variant')).toBe('numbered')
    // An ordered list, and the numbers are not in the markup: the counter of the core's CSS writes them
    const items = wrapper.findAll('ol.myc-section-items > li.myc-section-item')
    expect(items.map(item => item.text())).toEqual(['LightFour hours of sun.', 'Patience'])
    const css = readFileSync('app/assets/css/components/section.css', 'utf8')
    const rule = (selector: string): string | undefined => css.split(`\n[data-section="feature-grid"][data-variant="numbered"] ${selector} {`)[1]?.split('}')[0]
    expect(rule('.myc-section-items')).toContain('counter-reset: myc-feature;')
    expect(rule('.myc-section-item')).toContain('counter-increment: myc-feature;')
    expect(rule('.myc-section-item::before')).toContain('content: counter(myc-feature);')
  })

  it('a feature item whose icon is an upload renders no icon', async () => {
    const upload = { id: 1, ...svg('icon-light.svg') }
    // As the page route builds it from what a CMS stored before the icon was a name, and the same shape given to the component
    const stored = parseSection({ __component: 'section.feature-grid', variant: 'grid', title: 'T', items: [{ icon: upload, title: 'Light' }, { icon: null, title: 'Pots' }] }, { render: (markdown: string) => markdown, mediaOrigins: [] }) as FeatureGridSection
    expect(stored.items.map(item => item.icon)).toEqual([undefined, undefined])
    const raw = { ...gridOf('grid'), items: [{ icon: upload, title: 'Light' }, { icon: null, title: 'Pots' }] } as unknown as FeatureGridSection
    for (const section of [stored, raw]) {
      const wrapper = await render(section)
      expect(wrapper.findAll('h3').map(title => title.text())).toEqual(['Light', 'Pots'])
      expect(wrapper.find('.myc-section-icon').exists()).toBe(false)
      expect(wrapper.find('img, svg').exists()).toBe(false)
    }
  })
})

describe('media showcase', () => {
  it.each(['left', 'right', 'stacked'] as const)('renders the %s variant', async (variant) => {
    const wrapper = await render(sections.mediaShowcase(variant))
    expect(root(wrapper).attributes('data-variant')).toBe(variant)
    expect(wrapper.get('.myc-section-media img').attributes('alt')).toBe('balcony.png')
    expect(wrapper.get('.myc-section-media img').attributes('loading')).toBe('lazy')
    expect(wrapper.get('h2').text()).toBe('A balcony in spring')
    expect(wrapper.get('.myc-section-text strong').text()).toBe('cherry tomatoes')
    expect(wrapper.get('.myc-section-actions a').attributes('href')).toBe('/blog/starting-a-balcony-garden')
  })

  it('plays a video only when asked: controls, muted, no autoplay', async () => {
    const section = sections.mediaShowcase('left') as Extract<PageSection, { __component: 'section.media-showcase' }>
    section.media = image('clip.mp4', { mime: 'video/mp4' })
    const wrapper = await render(section)
    const video = wrapper.get('video')
    expect(video.attributes('controls')).toBeDefined()
    expect(video.attributes('playsinline')).toBeDefined()
    expect(video.attributes('preload')).toBe('metadata')
    expect(video.attributes('autoplay')).toBeUndefined()
    expect(video.attributes('loop')).toBeUndefined()
    expect(video.element.muted || video.attributes('muted') !== undefined).toBe(true)
    expect(video.get('source').attributes('type')).toBe('video/mp4')
    expect(wrapper.find('picture').exists()).toBe(false)
  })

  // As the page route builds it: the stored section goes through `parseSection`, then is rendered
  const context = { render: (markdown: string): string => `<p>${markdown}</p>`, siteUrl: 'https://site.test/', mediaOrigins: [] }
  const stored = (fields: Record<string, unknown>): PageSection => parseSection({
    __component: 'section.media-showcase', variant: 'left', title: 'A balcony in spring', text: 'Lettuce.', media: image('balcony.png'), link: link('How to start', '/blog'), ...fields,
  }, context) as unknown as PageSection

  it('a media showcase renders its eyebrow and its bullets with decorative icons', async () => {
    const bullets = [{ id: 1, itemId: 'b-1', text: 'Four hours of sun', icon: 'sun' }, { id: 2, itemId: null, text: 'A little water', icon: null }]
    const wrapper = await render(stored({ eyebrow: 'On the balcony', bullets, iconStyle: 'filled', media: image('clip.mp4', { mime: 'video/mp4' }) }))
    // In reading order: the eyebrow, the title, the text, the list and the link
    expect([...wrapper.get('.myc-section-head').element.children].map(node => [node.tagName, node.className])).toEqual([
      ['P', 'myc-eyebrow'], ['H2', 'myc-section-title'], ['DIV', 'myc-section-text'], ['UL', 'myc-section-items'], ['DIV', 'myc-section-actions'],
    ])
    expect(wrapper.get('.myc-eyebrow').text()).toBe('On the balcony')
    const items = wrapper.findAll('ul.myc-section-items > li.myc-section-item')
    expect(items.map(item => item.text())).toEqual(['Four hours of sun', 'A little water'])
    const icon = items[0]!.get('svg.myc-icon')
    expect(icon.attributes('aria-hidden')).toBe('true')
    expect(icon.attributes('role')).toBeUndefined()
    expect(icon.get('use').attributes('href')).toBe('#myc-i-sun-filled')
    expect(items[1]!.find('svg').exists()).toBe(false)
    // The bullets change nothing of a video: its native controls stay
    expect(wrapper.get('video').attributes('controls')).toBeDefined()
    expect(wrapper.get('video').attributes('autoplay')).toBeUndefined()
  })

  it('a media showcase without the new fields renders as before', async () => {
    // A block stored before them answers null and an empty list; an older one has neither key
    for (const fields of [{}, { eyebrow: null, bullets: [] }, { eyebrow: '', bullets: null }]) {
      const head = (await render(stored(fields))).get('.myc-section-head')
      expect([...head.element.children].map(node => node.className)).toEqual(['myc-section-title', 'myc-section-text', 'myc-section-actions'])
      expect(head.find('.myc-eyebrow, ul, li').exists()).toBe(false)
    }
  })
})

describe('stats', () => {
  it.each(['row', 'cards'] as const)('renders the %s variant as a description list', async (variant) => {
    const wrapper = await render(sections.stats(variant))
    expect(root(wrapper).attributes('data-variant')).toBe(variant)
    const list = wrapper.get('dl.myc-section-items')
    expect(list.findAll('.myc-section-item')).toHaveLength(2)
    expect(list.findAll('dt.myc-section-stat-value').map(node => node.text())).toEqual(['4 h', '12'])
    expect(list.findAll('dd.myc-section-stat-label').map(node => node.text())).toEqual(['of sun a day', 'pots'])
  })
})

describe('logo cloud', () => {
  it('renders the row variant with one list and names the logos', async () => {
    const wrapper = await render(sections.logoCloud('row'))
    expect(root(wrapper).attributes('data-variant')).toBe('row')
    expect(wrapper.get('.myc-section-logo-track').attributes('data-variant')).toBe('row')
    expect(wrapper.findAll('.myc-section-items')).toHaveLength(1)
    const linked = wrapper.get('a[href="https://circle.example.com"]')
    expect(linked.attributes('rel')).toBe('noopener')
    expect(linked.get('img').attributes('alt')).toBe('logo-circle.svg')
    expect(wrapper.findAll('.myc-section-item')[1]!.find('a').exists()).toBe(false)
  })

  it('links logos to http(s) URLs only', async () => {
    const section = sections.logoCloud('row') as Extract<PageSection, { __component: 'section.logo-cloud' }>
    section.logos[0]!.url = 'javascript:alert(1)'
    section.logos[1]!.url = '/blog'
    const wrapper = await render(section)
    expect(wrapper.find('a').exists()).toBe(false)
  })

  it('falls back to the logo name as alt text', async () => {
    const section = sections.logoCloud('row') as Extract<PageSection, { __component: 'section.logo-cloud' }>
    section.logos[1]!.image = { ...svg('x.svg'), alternativeText: undefined! }
    const wrapper = await render(section)
    expect(wrapper.findAll('.myc-section-item')[1]!.get('img').attributes('alt')).toBe('Square Soil')
  })

  it('a logo renders its image as an img and monochrome sets data-treatment', async () => {
    const section = (treatment?: 'original' | 'monochrome'): PageSection => ({ ...sections.logoCloud('row'), ...(treatment && { treatment }) })
    const monochrome = await render(section('monochrome'))
    expect(root(monochrome).attributes('data-treatment')).toBe('monochrome')
    // The mark stays an image: nothing of the SVG is inlined
    const items = monochrome.findAll('.myc-section-item')
    expect(items.map(item => item.get('img').attributes('src')?.split('/').at(-1))).toEqual(['logo-circle.svg', 'logo-square.svg'])
    expect(items.some(item => item.find('svg').exists())).toBe(false)
    expect(root(await render(section('original'))).attributes('data-treatment')).toBe('original')
    expect(root(await render(section())).attributes()).not.toHaveProperty('data-treatment')
  })

  it('duplicates the marquee track out of the accessibility tree and the focus order', async () => {
    const wrapper = await render(sections.logoCloud('marquee'))
    expect(wrapper.get('.myc-section-logo-track').attributes('data-variant')).toBe('marquee')
    const lists = wrapper.findAll('.myc-section-logo-track > .myc-section-items')
    expect(lists).toHaveLength(2)
    expect(lists[0]!.attributes('aria-hidden')).toBeUndefined()
    expect(lists[1]!.attributes('aria-hidden')).toBe('true')
    expect(lists[1]!.attributes('inert')).toBeDefined()
    expect(lists[1]!.find('a').exists()).toBe(false)
    expect(lists[1]!.findAll('img').every(img => img.attributes('alt') === '')).toBe(true)
  })
})

describe('testimonials', () => {
  it.each(['single', 'grid'] as const)('renders the %s variant as figures with a quotation', async (variant) => {
    const wrapper = await render(sections.testimonials(variant))
    expect(root(wrapper).attributes('data-variant')).toBe(variant)
    const figures = wrapper.findAll('li.myc-section-item > figure')
    expect(figures).toHaveLength(variant === 'single' ? 1 : 2)
    expect(figures[0]!.get('blockquote.myc-section-quote').text()).toBe('The basil smells all the way to the street.')
    expect(figures[0]!.get('figcaption.myc-section-author').text()).toContain('Sam · Neighbor')
    expect(figures[0]!.get('figcaption img').attributes('alt')).toBe('')
    if (variant === 'grid') expect(figures[1]!.get('figcaption').text()).toBe('Robin')
  })

  const sourced = (): PageSection => ({
    __component: 'section.testimonials',
    variant: 'grid',
    title: 'What neighbors say',
    items: [
      {
        quote: 'The basil smells all the way to the street.',
        author: 'Sam',
        role: 'Neighbor',
        sourceUrl: 'https://garden.example.com/letters/1',
        logo: image('garden.svg', { mime: 'image/svg+xml', width: 120, height: 40, alternativeText: 'Garden Co-op' }),
        rating: 4,
      },
    ],
  })

  it('a testimonial renders blockquote cite, its logo and its rating as text', async () => {
    const wrapper = await render(sourced())
    const figure = wrapper.get('li.myc-section-item > figure')
    expect(figure.get('blockquote').attributes('cite')).toBe('https://garden.example.com/letters/1')
    expect(figure.get('blockquote').text()).toBe('The basil smells all the way to the street.')
    const caption = figure.get('figcaption.myc-section-author')
    expect(caption.text()).toContain('Sam · Neighbor · 4 of 5')
    expect(caption.get('img').attributes('alt')).toBe('Garden Co-op')
    // Nothing structured and nothing from a third party: the source is an attribute, the rating text
    expect(wrapper.html()).not.toContain('application/ld+json')
    expect(wrapper.find('[itemtype]').exists()).toBe(false)
  })

  it('a testimonial without the new fields renders as before', async () => {
    const wrapper = await render(sections.testimonials('grid'))
    const figures = wrapper.findAll('li.myc-section-item > figure')
    expect(figures[0]!.get('blockquote').attributes('cite')).toBeUndefined()
    expect(figures[0]!.get('figcaption').text()).toBe('Sam · Neighbor')
    expect(figures[0]!.findAll('figcaption img')).toHaveLength(1)
    expect(figures[1]!.get('blockquote').attributes('cite')).toBeUndefined()
    expect(figures[1]!.get('figcaption').text()).toBe('Robin')
    expect(figures[1]!.find('figcaption img').exists()).toBe(false)
    expect(wrapper.find('.myc-section-quote-rating').exists()).toBe(false)
    expect(wrapper.find('.myc-section-quote-logo').exists()).toBe(false)
  })

  it('a rating is text in Spanish too', async () => {
    const wrapper = await render(sourced(), '/es')
    expect(wrapper.get('figcaption').text()).toContain('4 de 5')
  })
})

describe('pricing', () => {
  it('renders the cards variant and marks the recommended plan with text', async () => {
    const wrapper = await render(sections.pricing('cards'))
    expect(root(wrapper).attributes('data-variant')).toBe('cards')
    const plans = wrapper.findAll('li.myc-section-plan')
    expect(plans).toHaveLength(2)
    expect(plans[0]!.classes()).not.toContain('myc-section-plan-recommended')
    expect(plans[0]!.get('h3').text()).toBe('Starter')
    expect(plans[0]!.get('.myc-section-plan-price strong').text()).toBe('$5')
    expect(plans[0]!.findAll('.myc-section-plan-features li').map(node => node.text())).toEqual(['3 seed packs', 'A planting guide'])
    expect(plans[1]!.classes()).toContain('myc-section-plan-recommended')
    expect(plans[1]!.text()).toContain('Recommended')
    expect(plans[1]!.get('a').attributes('href')).toBe('/')
  })

  it('renders the table variant as a real table', async () => {
    const wrapper = await render(sections.pricing('table'))
    expect(root(wrapper).attributes('data-variant')).toBe('table')
    const table = wrapper.get('table')
    expect(table.get('caption').text()).toBe('Seed boxes')
    expect(table.findAll('thead th[scope="col"]').length).toBeGreaterThanOrEqual(3)
    const rows = table.findAll('tbody tr.myc-section-plan')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.get('th[scope="row"]').text()).toBe('Starter')
    expect(rows[1]!.classes()).toContain('myc-section-plan-recommended')
    expect(rows[1]!.text()).toContain('Recommended')
    expect(rows[1]!.get('a').text()).toBe('Choose')
  })

  it('captions an untitled table', async () => {
    const section = sections.pricing('table') as Extract<PageSection, { __component: 'section.pricing' }>
    Object.assign(section, { title: undefined })
    const wrapper = await render(section)
    expect(wrapper.get('caption').text()).toBe('Plans and prices')
  })
})

describe('faq', () => {
  it.each(['list', 'two-columns'] as const)('renders the %s variant with native details', async (variant) => {
    const wrapper = await render(sections.faq(variant))
    expect(root(wrapper).attributes('data-variant')).toBe(variant)
    const items = wrapper.findAll('details.myc-section-item')
    expect(items).toHaveLength(2)
    expect(items[0]!.get('summary.myc-section-question').text()).toBe('Do I need a garden?')
    expect(items[0]!.attributes('open')).toBeUndefined()
    expect(items[0]!.get('.myc-section-answer').text()).toBe('No: a balcony is enough.')
    expect(items[1]!.get('.myc-section-answer a').attributes('href')).toBe('https://github.com/bogd3v/micelio')
  })

  it('a faq item with defaultOpen renders details open', async () => {
    const section = sections.faq('list')
    if (section.__component !== 'section.faq') throw new Error('not a faq block')
    section.items[1]!.defaultOpen = true
    section.items[0]!.defaultOpen = false
    const items = (await render(section)).findAll('details.myc-section-item')
    expect(items[0]!.attributes('open')).toBeUndefined()
    expect(items[1]!.attributes('open')).toBeDefined()
  })
})

describe('cta', () => {
  it.each(['banner', 'card'] as const)('renders the %s variant', async (variant) => {
    const wrapper = await render(sections.cta(variant))
    expect(root(wrapper).attributes('data-variant')).toBe(variant)
    expect(wrapper.get('h2').text()).toBe('Start this weekend')
    expect(wrapper.get('.myc-section-text').text()).toBe('One pot, one plant.')
    expect(wrapper.get('.myc-section-actions a.myc-btn-primary').attributes('href')).toBe('/blog')
  })

  // As the page route builds it: the stored section goes through `parseSection`, then is rendered
  const stored = (fields: Record<string, unknown>): PageSection => parseSection({
    __component: 'section.cta', variant: 'card', title: 'Start this weekend', text: 'One pot, one plant.',
    primaryLink: { ...link('Read the guide', '/blog'), icon: 'leaf' }, secondaryLink: { ...link('Write to us', 'mailto:garden@example.com'), icon: 'mail', iconPosition: 'end' }, ...fields,
  }, { render: (markdown: string): string => markdown, siteUrl: 'https://site.test/', mediaOrigins: [] }) as unknown as PageSection
  const parts = (wrapper: Awaited<ReturnType<typeof render>>): string[] => [...wrapper.get('.myc-section-inner').element.children].map(node => node.className)

  it('a cta renders its media with its alt and both links with their icons', async () => {
    for (const variant of ['banner', 'card']) {
      const wrapper = await render(stored({ variant, media: image('balcony.png', { alternativeText: 'A balcony with pots' }) }))
      // In reading order: the text, the media and the links
      expect(parts(wrapper)).toEqual(['myc-section-head', 'myc-section-media', 'myc-section-actions'])
      const img = wrapper.get('.myc-section-media img')
      expect(img.attributes('alt')).toBe('A balcony with pots')
      expect(img.attributes('src')).toContain('/uploads/balcony.png')
      expect(img.attributes('loading')).toBe('lazy')
      expect(wrapper.findAll('.myc-section-actions a').map(item => [item.text(), item.attributes('href'), item.get('use').attributes('href')])).toEqual([
        ['Read the guide→', '/blog', '#myc-i-leaf'], ['Write to us', 'mailto:garden@example.com', '#myc-i-mail'],
      ])
    }
  })

  it('a cta without media renders as before', async () => {
    // A block stored before the field answers null; an older CMS has no key
    for (const fields of [{}, { media: null }]) {
      const wrapper = await render(stored(fields))
      expect(parts(wrapper)).toEqual(['myc-section-head', 'myc-section-actions'])
      expect(wrapper.find('.myc-section-media, img, picture').exists()).toBe(false)
      expect(wrapper.findAll('.myc-section-actions a').map(item => item.text())).toEqual(['Read the guide→', 'Write to us'])
    }
  })
})

describe('post list', () => {
  it('renders the cards variant with post cards', async () => {
    const wrapper = await render(sections.postList('cards'))
    expect(root(wrapper).attributes('data-variant')).toBe('cards')
    const card = wrapper.get('li.myc-section-item article.myc-card')
    expect(card.get('a').attributes('href')).toBe('/blog/starting-a-balcony-garden')
    expect(card.get('h3').text()).toBe('Starting a balcony garden')
  })

  it('renders the list variant with a title link and a date', async () => {
    const wrapper = await render(sections.postList('list'))
    expect(root(wrapper).attributes('data-variant')).toBe('list')
    const item = wrapper.get('li.myc-section-item')
    expect(item.get('h3 a').attributes('href')).toBe('/blog/starting-a-balcony-garden')
    expect(item.get('time').attributes('datetime')).toBe('2026-09-24T15:00:00.000Z')
    expect(item.get('.myc-section-item-text').text()).toBe('Four hours of sun are enough.')
  })
})

describe('post list, #444', () => {
  const second: PostListItem = { ...post, id: 2, documentId: 'post-2', title: 'Water the pots', slug: 'water-the-pots', description: 'Twice a week.' }
  const list = (fields: Record<string, unknown>): PageSection => ({ ...sections.postList('cards', [post, second]), ...fields })

  afterEach(async () => {
    await useNuxtApp().$i18n.setLocale('en')
  })

  it('a post list with no article renders the empty sentence in en and es', async () => {
    const sentences: Record<string, string> = {}
    for (const locale of ['en', 'es'] as const) {
      await useNuxtApp().$i18n.setLocale(locale)
      for (const variant of ['cards', 'list', 'featured'] as const) {
        const wrapper = await render(list({ variant, posts: [] }), locale === 'es' ? '/es' : undefined)
        expect(wrapper.get('h2').text(), variant).toBe('From the garden')
        expect(wrapper.find('li').exists(), variant).toBe(false)
        const sentence = wrapper.get('.myc-section-empty').text()
        expect(sentence.length, variant).toBeGreaterThan(0)
        sentences[locale] = sentence
      }
    }
    expect(sentences.en).toBe('No articles to show yet.')
    expect(sentences.es).toBe('Aún no hay artículos que mostrar.')
  })

  it('a post list the server did not resolve renders nothing, not the empty sentence', async () => {
    const wrapper = await render(list({ posts: undefined }))
    expect(wrapper.find('section').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('No articles')
  })

  it('a post list with no article renders nothing in a build with no blog (a landing with no articles)', async () => {
    const config = useRuntimeConfig().public
    const original = config.blogEnabled
    config.blogEnabled = false
    try {
      expect((await render(list({ posts: [] }))).find('section').exists()).toBe(false)
      expect((await render(list({}))).find('section').exists()).toBe(true)
    } finally {
      config.blogEnabled = original!
    }
  })

  it('the featured variant renders the first entry larger and showExcerpt off hides the excerpts', async () => {
    const featured = await render(list({ variant: 'featured' }))
    expect(root(featured).attributes('data-variant')).toBe('featured')
    const cards = featured.findAll('li.myc-section-item article.myc-card')
    expect(cards.map(card => card.classes('myc-card-featured'))).toEqual([true, false])
    // The cards keep the section's item level and carry no featured eyebrow
    expect(featured.findAll('.myc-card-title').map(title => title.element.tagName)).toEqual(['H3', 'H3'])
    expect(featured.find('.myc-card-eyebrow').exists()).toBe(false)
    expect(featured.findAll('.myc-card-excerpt').map(excerpt => excerpt.text())).toEqual(['Four hours of sun are enough.', 'Twice a week.'])

    for (const variant of ['cards', 'featured', 'list'] as const) {
      const hidden = await render(list({ variant, showExcerpt: false }))
      expect(hidden.findAll('li'), variant).toHaveLength(2)
      expect(hidden.find('.myc-card-excerpt').exists(), variant).toBe(false)
      expect(hidden.find('.myc-section-item-text').exists(), variant).toBe(false)
    }
    // A list stored before the field existed has none, and keeps its description
    const stored = await render(list({ variant: 'list' }))
    expect(stored.findAll('.myc-section-item-text')).toHaveLength(2)
  })
})

describe('newsletter', () => {
  let unregister: (() => void) | undefined

  afterEach(() => {
    unregister?.()
    unregister = undefined
    clearNuxtData()
  })

  it.each(['inline', 'card'] as const)('renders the %s variant with the newsletter form', async (variant) => {
    const wrapper = await render(sections.newsletter(variant))
    expect(root(wrapper).attributes('data-variant')).toBe(variant)
    expect(wrapper.get('h2').text()).toBe('Notes by email')
    expect(wrapper.find('form.myc-news').exists()).toBe(true)
    expect(wrapper.find('input[type="email"]').exists()).toBe(true)
    expect(wrapper.get('form button[type="submit"]').text()).toContain('Subscribe me')
    expect(wrapper.get('form p').text()).toBe('One email per season.')
    // One heading: the section's h2, not the form's own eyebrow and h3
    expect(wrapper.findAll('h2, h3')).toHaveLength(1)
    expect(wrapper.find('.myc-news-eyebrow').exists()).toBe(false)
  })

  describe('consent, placeholder and success message', () => {
    const staticDefaults = { siteMode: 'dynamic', newsletterProvider: { action: '', field: 'email', host: '', hidden: [] } }
    const consent = 'I accept that you write to me once a season (Ley 1581).'
    let subscribed = 0

    registerEndpoint('/api/newsletter/subscribe', {
      method: 'POST',
      handler: () => {
        subscribed += 1
        return { success: true, message: 'ok' }
      },
    })

    afterEach(async () => {
      Object.assign(useRuntimeConfig().public, staticDefaults)
      subscribed = 0
    })

    function asStatic(): void {
      Object.assign(useRuntimeConfig().public, { siteMode: 'static', newsletterProvider: { action: 'https://lists.example.org/subscribe', field: 'email', host: 'lists.example.org', hidden: [] } })
    }

    it('a newsletter with consentText renders it beside a required checkbox, dynamic and static', async () => {
      const dynamic = await render({ ...sections.newsletter('card'), consentText: consent } as PageSection)
      const line = dynamic.get('label.myc-news-consent')
      expect(line.text()).toBe(consent)
      expect(line.get('input[type="checkbox"]').attributes('required')).toBeDefined()
      // The checkbox gates the subscription: unchecked, nothing is posted
      const report = vi.spyOn(line.get('input').element as HTMLInputElement, 'reportValidity')
      await dynamic.get('input[type="email"]').setValue('lector@bogdev.com.co')
      await dynamic.get('form').trigger('submit')
      await flushPromises()
      // The browser says what is missing, on the checkbox
      expect(report).toHaveBeenCalledTimes(1)
      expect(subscribed).toBe(0)
      await line.get('input').setValue(true)
      await dynamic.get('form').trigger('submit')
      await vi.waitFor(() => expect(subscribed).toBe(1))

      asStatic()
      const plain = await render({ ...sections.newsletter('inline'), consentText: consent } as PageSection)
      const staticLine = plain.get('form[method="post"] label.myc-news-consent')
      expect(staticLine.text()).toBe(consent)
      const box = staticLine.get('input[type="checkbox"]')
      expect(box.attributes('required')).toBeDefined()
      // Not sent to the provider
      expect(box.attributes('name')).toBeUndefined()
    })

    it('empty placeholder and successMessage render the core\'s strings in en and es', async () => {
      const empty = { ...sections.newsletter('card'), placeholder: '', successMessage: '' } as PageSection
      const subscribe = async (wrapper: Awaited<ReturnType<typeof render>>) => {
        await wrapper.get('input[type="email"]').setValue('lector@bogdev.com.co')
        await wrapper.get('form').trigger('submit')
        await vi.waitFor(() => expect(wrapper.get('[role="status"]').text()).not.toBe(''))
      }
      const en = await render(empty)
      expect(en.get('input[type="email"]').attributes('placeholder')).toBe('you@email.com')
      await subscribe(en)
      expect(en.get('[role="status"]').text()).toBe('✓ Check your email to confirm the subscription.')

      const es = await render(empty, '/es')
      expect(es.get('input[type="email"]').attributes('placeholder')).toBe('tu@correo.com')
      await subscribe(es)
      expect(es.get('[role="status"]').text()).toBe('✓ Revisa tu correo para confirmar la suscripción.')

      // A filled field replaces the core's string, in the dynamic and the static form
      const own = { ...sections.newsletter('card'), placeholder: 'your address', successMessage: 'Done, thank you.' } as PageSection
      const custom = await render(own)
      expect(custom.get('input[type="email"]').attributes('placeholder')).toBe('your address')
      await subscribe(custom)
      expect(custom.get('[role="status"]').text()).toBe('Done, thank you.')
      asStatic()
      expect((await render(own)).get('input[type="email"]').attributes('placeholder')).toBe('your address')
      expect((await render(empty, '/es')).get('input[type="email"]').attributes('placeholder')).toBe('tu@correo.com')
    })

    it('an empty consentText renders no consent line and no checkbox', async () => {
      for (const consentText of [undefined, '']) {
        const dynamic = await render({ ...sections.newsletter('card'), consentText } as PageSection)
        expect(dynamic.find('.myc-news-consent').exists()).toBe(false)
        expect(dynamic.find('input[type="checkbox"]').exists()).toBe(false)
      }
      // With no consent line, a valid address subscribes as before
      const bare = await render(sections.newsletter('card'))
      await bare.get('input[type="email"]').setValue('lector@bogdev.com.co')
      await bare.get('form').trigger('submit')
      await vi.waitFor(() => expect(subscribed).toBe(1))
      asStatic()
      for (const consentText of [undefined, '']) {
        const plain = await render({ ...sections.newsletter('inline'), consentText } as PageSection)
        expect(plain.find('form[method="post"]').exists()).toBe(true)
        expect(plain.find('.myc-news-consent').exists()).toBe(false)
        expect(plain.find('input[type="checkbox"]').exists()).toBe(false)
      }
    })
  })

  it('renders nothing when the newsletter module is off', async () => {
    unregister = registerEndpoint('/api/site', () => ({ name: 'Micelio', modules: { newsletter: false } }))
    const wrapper = await render(sections.newsletter('card'))
    await vi.waitFor(() => expect(wrapper.find('form').exists()).toBe(false))
    expect(wrapper.find('section').exists()).toBe(false)
  })
})

describe('rich text', () => {
  it('renders the sanitized html without a variant', async () => {
    const wrapper = await render(sections.richText())
    expect(root(wrapper).attributes('data-section')).toBe('rich-text')
    expect(root(wrapper).attributes('data-variant')).toBeUndefined()
    expect(wrapper.get('.myc-section-text h2').text()).toBe('About this page')
    expect(wrapper.get('.myc-section-text p').text()).toBe('Every section appears once.')
  })
})

describe('prose', () => {
  const html = '<h2 id="intro">Intro</h2><p>One <strong>text</strong>.</p><pre class="myc-code" tabindex="0"><code>a</code></pre>'

  it('prose renders the same in a page and in an article', async () => {
    const page = await render({ __component: 'shared.rich-text', blockId: 'b-1', html })
    const article = await mountSuspended(RichTextBlock, { props: { block: { id: 1, __component: 'shared.rich-text', body: '', html } } })
    expect(page.get('.myc-section-text').element.innerHTML).toBe(html)
    expect(article.get('div').element.innerHTML).toBe(html)
    // A page wraps it in the section root of the rich-text hook, with no option, and the old component renders the same text
    expect(root(page).attributes('data-section')).toBe('rich-text')
    expect(root(page).attributes('data-variant')).toBeUndefined()
    expect(Object.keys(root(page).attributes()).filter(name => /^data-(layout|width|align|tone)$/.test(name))).toEqual([])
    const old = await render({ __component: 'section.rich-text', html })
    expect(old.get('.myc-section-text').element.innerHTML).toBe(html)
  })

  it('keeps the position of the sections when both components are in a page', async () => {
    const wrapper = await mountSuspended(SectionRenderer, { props: { sections: [sections.richText(), { __component: 'shared.rich-text', html: '<p>Prose</p>' }, sections.cta('banner')] } })
    expect(wrapper.findAll('section.myc-section').map(node => node.attributes('data-section'))).toEqual(['rich-text', 'rich-text', 'cta'])
    expect(wrapper.findAll('[data-section="rich-text"] .myc-section-text').map(node => node.text())).toEqual(['About this pageEvery section appears once.', 'Prose'])
  })
})

describe('gallery', () => {
  it.each(['grid', 'masonry'] as const)('renders the %s variant with lazy images and alt text', async (variant) => {
    const wrapper = await render(sections.gallery(variant))
    expect(root(wrapper).attributes('data-variant')).toBe(variant)
    const images = wrapper.findAll('li.myc-section-item img')
    expect(images.map(img => img.attributes('alt'))).toEqual(['balcony.png', 'summer.png', 'autumn.png'])
    expect(images.every(img => img.attributes('loading') === 'lazy' && img.attributes('width') === '1200')).toBe(true)
  })

  const credit = { kind: 'photo', author: 'Ana', license: 'cc-by-4.0' } as const
  const withItems = (variant: 'grid' | 'masonry' | 'slider'): PageSection => ({
    __component: 'section.gallery',
    variant,
    title: 'Through the year',
    items: [
      { file: image('balcony.png'), caption: 'The balcony in April.', credit },
      { file: image('summer.png') },
    ],
  })

  it('gallery renders captions and credits and links every image to its file', async () => {
    const wrapper = await render(withItems('grid'))
    const items = wrapper.findAll('li.myc-section-item')
    expect(items).toHaveLength(2)
    // Every picture is a link to its file, which the lightbox takes over once its island loads
    expect(items.map(item => item.get('a').attributes('href'))).toEqual([expect.stringMatching(/\/uploads\/balcony\.png$/), expect.stringMatching(/\/uploads\/summer\.png$/)])
    expect(items.map(item => item.get('a img').attributes('alt'))).toEqual(['balcony.png', 'summer.png'])
    // The caption and the credit sit under their picture, and a picture with neither has no caption element
    expect(items[0]!.get('figcaption .myc-fig-cap').text()).toBe('The balcony in April.')
    expect(items[0]!.get('figcaption .myc-credit').text()).toContain('Ana')
    expect(items[1]!.find('figcaption').exists()).toBe(false)
    // The island's element holds the labels it has no translations for, and the link carries what the dialog shows
    const lightbox = wrapper.get('micelio-lightbox')
    expect(lightbox.attributes()).toMatchObject({ 'data-close': 'Close', 'data-prev': 'Previous image', 'data-next': 'Next image', 'data-count': 'Image {n} of {total}' })
    expect(items[0]!.get('a').attributes()).toMatchObject({ 'data-lightbox': '', 'data-caption': 'The balcony in April.' })
    expect(items[0]!.get('a').attributes('data-credit')).toContain('Ana')
  })

  it('a gallery of variant slider without JavaScript shows the first slide with its caption and credit', async () => {
    // A static page runs no Vue: the controls are not drawn, and the first slide is the one that shows
    useRuntimeConfig().public.siteMode = 'static'
    try {
      const wrapper = await render(withItems('slider'))
      expect(root(wrapper).attributes('data-variant')).toBe('slider')
      expect(wrapper.find('button').exists()).toBe(false)
      const slides = wrapper.findAll('.myc-slider-slide')
      expect(slides.map(slide => slide.classes('myc-slider-slide-active'))).toEqual([true, false])
      expect(slides[0]!.get('a').attributes('href')).toMatch(/\/uploads\/balcony\.png$/)
      expect(wrapper.get('figcaption .myc-fig-cap').text()).toBe('The balcony in April.')
      expect(wrapper.get('figcaption .myc-credit').text()).toContain('Ana')
    } finally {
      useRuntimeConfig().public.siteMode = 'dynamic'
    }
  })

  it('a gallery with only images and a shared.slider render as they did before the migration', async () => {
    // A gallery stored before the CMS moved its content: `images` and no `items`
    const wrapper = await render({ __component: 'section.gallery', variant: 'masonry', title: 'Old', images: [image('a.png'), image('b.png')] })
    expect(root(wrapper).attributes('data-variant')).toBe('masonry')
    expect(wrapper.findAll('li.myc-section-item a img').map(img => img.attributes('alt'))).toEqual(['a.png', 'b.png'])
    expect(wrapper.find('figcaption').exists()).toBe(false)
    // A slider of an article is a gallery of variant slider: the same carousel, with no section around it
    const blocks = await mountSuspended(BlocksRenderer, { props: { blocks: [{ id: 1, __component: 'shared.slider', files: [], items: [{ file: { url: '/a.jpg' }, caption: 'First', credit: null }, { file: { url: '/b.jpg' } }], ratio: '1:1' }] } })
    expect(blocks.find('section').exists()).toBe(false)
    expect(blocks.get('figure.myc-slider').attributes('data-ratio')).toBe('1:1')
    // It carries the hook of a gallery, as the slider of a page does
    expect(blocks.get('figure.myc-slider').attributes()).toMatchObject({ 'data-section': 'gallery', 'data-variant': 'slider' })
    expect(blocks.findAll('.myc-slider-slide')).toHaveLength(2)
    expect(blocks.get('figcaption .myc-fig-cap').text()).toBe('Fig. 01 First')
    // A gallery of an article, with `items` or with `images`, is drawn in the text column with no section around it either
    const zone = await mountSuspended(BlocksRenderer, { props: { blocks: [
      { id: 2, __component: 'section.gallery', variant: 'grid', title: 'T', items: [{ file: { url: '/c.jpg' }, caption: 'C' }], images: [] },
      { id: 3, __component: 'section.gallery', variant: null, images: [{ url: '/d.jpg', caption: 'From the file' }] },
    ] } })
    expect(zone.find('section').exists()).toBe(false)
    expect(zone.findAll('[data-section="gallery"]').map(node => node.attributes('data-variant'))).toEqual(['grid', 'grid'])
    expect(zone.findAll('li a').map(link => link.attributes('href'))).toEqual([expect.stringContaining('/c.jpg'), expect.stringContaining('/d.jpg')])
    expect(zone.findAll('figcaption .myc-fig-cap').map(node => node.text())).toEqual(['C', 'From the file'])
    // Its title, eyebrow and anchor are not drawn there, so nothing points at a heading that is not on the page; a gallery with no picture draws nothing
    expect(zone.find('[aria-labelledby]').exists()).toBe(false)
    const empty = await mountSuspended(BlocksRenderer, { props: { blocks: [
      { id: 4, __component: 'section.gallery', variant: 'slider', items: [], images: [] },
      { id: 5, __component: 'section.gallery', variant: 'grid', items: [], images: [] },
    ] } })
    expect(empty.find('figure, [data-section="gallery"]').exists()).toBe(false)
  })
})

describe('scene', () => {
  it.each(['background', 'inline'] as const)('renders the %s variant as a static poster', async (variant) => {
    const wrapper = await render(sections.scene(variant))
    expect(root(wrapper).attributes('data-variant')).toBe(variant)
    expect(wrapper.get('.myc-section-media img').attributes('alt')).toBe('A green triangle')
    expect(wrapper.get('h2').text()).toBe('A scene')
    expect(wrapper.get('.myc-section-text').text()).toBe('Static preview.')
    expect(wrapper.find('canvas').exists()).toBe(false)
    // The island reads the model from here; static builds rewrite it to /_media/ (ADR 0004)
    expect(wrapper.get('micelio-scene').attributes('data-model')).toMatch(/\/uploads\/triangle\.glb$/)
  })
})

describe('trusted media prefix', () => {
  const hero = (url: string): PageSection => ({ __component: 'section.hero', variant: 'centered', title: 'Hi', media: { url, alternativeText: 'a', width: 10, height: 10, mime: 'image/svg+xml' } })

  it('does not render /_theme/media/ in a page (nothing provides the prefix)', async () => {
    const wrapper = await mountSuspended(SectionRenderer, { props: { sections: [hero('/_theme/media/hero.svg')] } })
    expect(wrapper.find('img').exists()).toBe(false)
  })

  it('renders it as a same-origin path when an ancestor provides the prefix', async () => {
    const Host = defineComponent({
      setup() {
        provide(TRUSTED_MEDIA_PREFIX, '/_theme/media/')
        return () => h(SectionRenderer, { sections: [hero('/_theme/media/hero.svg')] })
      },
    })
    const wrapper = await mountSuspended(Host)
    expect(wrapper.find('img').attributes('src')).toBe('/_theme/media/hero.svg')
  })
})

describe('presentation options', () => {
  const optioned = (section: PageSection, options: Record<string, string>): PageSection => ({ ...section, ...options })

  it('writes the options a section exposes as data attributes on its root', async () => {
    const wrapper = await render(optioned(sections.featureGrid('grid'), { columns: '2', density: 'compact' }))
    expect(root(wrapper).attributes()).toMatchObject({ 'data-section': 'feature-grid', 'data-variant': 'grid', 'data-columns': '2', 'data-density': 'compact' })
  })

  it('writes nothing for a section with no options set', async () => {
    const plain = await render(sections.featureGrid('grid'))
    expect(Object.keys(root(plain).attributes()).filter(name => /^data-(layout|width|columns|density|align|tone|ratio|height)$/.test(name))).toEqual([])
  })

  it.each([
    ['hero', sections.hero('split'), { layout: 'stacked', tone: 'raised', height: 'full' }],
    ['media-showcase', sections.mediaShowcase('left'), { ratio: '1:1' }],
    ['stats', sections.stats('row'), { columns: '4', align: 'center', tone: 'accent' }],
    ['logo-cloud', sections.logoCloud('row'), { columns: '6', density: 'compact' }],
    ['testimonials', sections.testimonials('grid'), { layout: 'split', density: 'compact' }],
    ['pricing', sections.pricing('cards'), { columns: '2' }],
    ['faq', sections.faq('list'), { density: 'compact' }],
    ['post-list', sections.postList('cards'), { density: 'compact' }],
    ['cta', sections.cta('card'), { layout: 'split', align: 'center', tone: 'raised' }],
    ['newsletter', sections.newsletter('card'), { align: 'center', tone: 'accent' }],
    ['rich-text', sections.richText(), { width: 'full' }],
    ['gallery', sections.gallery('grid'), { width: 'wide', density: 'compact' }],
    ['scene', sections.scene('inline'), { height: 's' }],
  ] as const)('writes the options of %s', async (name, section, options) => {
    const wrapper = await render(optioned(section, options), '/')
    const attributes = root(wrapper).attributes()
    expect(attributes['data-section']).toBe(name)
    for (const [option, value] of Object.entries(options)) expect(attributes[`data-${option}`]).toBe(value)
  })

  // The fourteen page sections, each in a variant that offers both options (a scene only in `inline`), built as the page route builds them:
  // the raw Strapi section goes through `parseSection`, which keeps only the options the block exposes (`BLOCK_EXPOSES`), and the result is rendered
  it('every page section renders data-tone and data-align from its options', async () => {
    const file = { url: '/uploads/a.png', width: 800, height: 600, mime: 'image/png', alternativeText: 'A' }
    // What Strapi answers for each section, the least each needs
    const all: Array<[string, Record<string, unknown>]> = [
      ['hero', { variant: 'centered', title: 'T' }],
      ['feature-grid', { variant: 'grid', title: 'T', items: [{ title: 'A' }] }],
      ['media-showcase', { variant: 'left', title: 'T', media: file }],
      ['stats', { variant: 'row', title: 'T', items: [{ value: '1', label: 'a' }] }],
      ['logo-cloud', { variant: 'row', title: 'T', logos: [{ image: file, name: 'A' }] }],
      ['testimonials', { variant: 'grid', title: 'T', items: [{ quote: 'Q', author: 'A' }] }],
      ['pricing', { variant: 'cards', title: 'T', plans: [{ name: 'A', price: '$1', features: 'One' }] }],
      ['faq', { variant: 'list', title: 'T', items: [{ question: 'Q', answer: 'A' }] }],
      ['cta', { variant: 'card', title: 'T' }],
      ['post-list', { variant: 'cards', title: 'T', count: 1 }],
      ['newsletter', { variant: 'card', title: 'T' }],
      ['rich-text', { body: 'Text' }],
      ['gallery', { variant: 'grid', title: 'T', images: [file] }],
      ['scene', { variant: 'inline', title: 'T', model: { ...file, url: '/uploads/a.glb', mime: 'model/gltf-binary' }, poster: file, alt: 'A' }],
    ]
    expect(all.map(([name]) => `section.${name}`).sort()).toEqual([...PAGE_SECTION_COMPONENTS.map(name => `section.${name}`)].sort())
    const context = { render: (markdown: string): string => `<p>${markdown}</p>`, siteUrl: 'https://site.test/', mediaOrigins: [] }
    // The posts of a post list are the route's second step (`resolvePostLists`), not the parse
    const fromRoute = (name: string, section: Record<string, unknown>, options: Record<string, unknown>): PageSection => {
      const parsed = parseSection({ __component: `section.${name}`, ...section, ...options }, context)
      expect(parsed, name).not.toBeNull()
      return (name === 'post-list' ? { ...parsed, posts: [post] } : parsed) as unknown as PageSection
    }
    for (const [name, section] of all) {
      const attributes = root(await render(fromRoute(name, section, { tone: 'accent', align: 'center' }), '/')).attributes()
      expect(attributes['data-section'], name).toBe(name)
      expect([name, attributes['data-tone'], attributes['data-align']]).toEqual([name, 'accent', 'center'])
      // A section whose options Strapi has never stored answers null for both: the default, so no attribute
      const stored = Object.keys(root(await render(fromRoute(name, section, { tone: null, align: null }), '/')).attributes())
      expect(stored.filter(attribute => attribute === 'data-tone' || attribute === 'data-align'), name).toEqual([])
    }
  })
})

describe('iconStyle of the links', () => {
  // As the page route builds them: the stored section goes through `parseSection`, then is rendered
  const icon = (name: string, iconPosition: string): Record<string, string> => ({ label: name, url: '/blog', icon: name, iconPosition })
  const file = { url: '/uploads/a.png', width: 800, height: 600, mime: 'image/png', alternativeText: 'A' }
  const plan = (name: string, position: string): Record<string, unknown> => ({ name, price: '$1', features: 'One', link: icon(name, position) })
  const stored: Array<[string, Record<string, unknown>, string[]]> = [
    ['hero', { variant: 'centered', title: 'T', primaryLink: icon('leaf', 'start'), secondaryLink: icon('mail', 'end') }, ['leaf', 'mail']],
    ['media-showcase', { variant: 'left', title: 'T', media: file, link: icon('heart', 'only') }, ['heart']],
    ['cta', { variant: 'card', title: 'T', primaryLink: icon('leaf', 'end'), secondaryLink: icon('mail', 'only') }, ['leaf', 'mail']],
    ['pricing', { variant: 'cards', title: 'T', plans: [plan('leaf', 'start'), plan('mail', 'end'), plan('heart', 'only')] }, ['leaf', 'mail', 'heart']],
    ['pricing', { variant: 'table', title: 'T', plans: [plan('leaf', 'start'), plan('mail', 'end'), plan('heart', 'only')] }, ['leaf', 'mail', 'heart']],
  ]
  const context = { render: (markdown: string): string => `<p>${markdown}</p>`, siteUrl: 'https://site.test/', mediaOrigins: [] }
  const drawn = async (name: string, section: Record<string, unknown>, options: Record<string, unknown>): Promise<{ hrefs: Array<string | undefined>, attribute: string | undefined }> => {
    const wrapper = await render(parseSection({ __component: `section.${name}`, ...section, ...options }, context) as unknown as PageSection, '/')
    return { hrefs: wrapper.findAll('.myc-icon use').map(use => use.attributes('href')), attribute: root(wrapper).attributes('data-iconstyle') ?? root(wrapper).attributes('data-iconStyle') }
  }

  it('a hero, a media-showcase, a cta and a pricing draw the icons of their links in the section\'s iconStyle', async () => {
    for (const [name, section, icons] of stored) {
      expect(await drawn(name, section, { iconStyle: 'filled' }), `${name} ${String(section.variant)}`).toEqual({ hrefs: icons.map(glyph => `#myc-i-${glyph}-filled`), attribute: undefined })
    }
  })

  it('without iconStyle, or with outline, the icons of the links are drawn in outline', async () => {
    for (const [name, section, icons] of stored) {
      for (const options of [{}, { iconStyle: null }, { iconStyle: 'outline' }]) {
        expect(await drawn(name, section, options), `${name} ${String(section.variant)} ${JSON.stringify(options)}`).toEqual({ hrefs: icons.map(glyph => `#myc-i-${glyph}`), attribute: undefined })
      }
    }
  })
})

describe('groups and references (ADR 0022)', () => {
  const grouped = (section: PageSection, groupId: string, tone: 'default' | 'raised' | 'accent', extra: Record<string, unknown> = {}): PageSection => ({ ...section, ...extra, group: { groupId, tone } }) as PageSection
  const reference = (block: PageSection | undefined, extra: Record<string, unknown> = {}): PageSection => ({
    __component: 'section.reusable',
    reusableBlock: { documentId: 'reusable-a' },
    ...(block && { block }),
    ...extra,
  }) as PageSection
  // In one element, so a query lists in document order: the wrapper of a component with several roots lists the matching roots before what they hold
  const inHost = (props: { sections: PageSection[], markers?: Array<Record<string, string>> }) => mountSuspended(defineComponent({ render: () => h('div', [h(SectionRenderer, props)]) }))
  const inOrder = (wrapper: { element: Element }, selector: string): HTMLElement[] => [...wrapper.element.querySelectorAll<HTMLElement>(selector)]

  it('wraps consecutive members of a group in myc-group with its data-tone', async () => {
    const list = [
      sections.hero('centered'),
      grouped(sections.stats('row'), 'band-1', 'accent'),
      grouped(sections.cta('card'), 'band-1', 'accent', { tone: 'raised' }),
      sections.faq('list'),
      grouped(sections.cta('banner'), 'band-2', 'raised'),
    ]
    const wrapper = await inHost({ sections: list })
    const groups = wrapper.findAll('.myc-group')
    expect(groups.map(group => [group.element.tagName, group.attributes('data-tone'), group.findAll(':scope > section.myc-section').map(node => node.attributes('data-section'))])).toEqual([
      ['DIV', 'accent', ['stats', 'cta']],
      ['DIV', 'raised', ['cta']],
    ])
    // The sections outside a group stay where they were, as direct children of the renderer's parent
    expect(inOrder(wrapper, 'section.myc-section').map(node => [node.dataset.section, node.parentElement!.classList.contains('myc-group')])).toEqual([
      ['hero', false], ['stats', true], ['cta', true], ['faq', false], ['cta', true],
    ])
    // A member yields its own tone to the group's
    expect(groups[0]!.findAll('[data-tone]').map(node => node.attributes('data-tone'))).toEqual([])
    // Markup with no script: the static build writes the same band (e2e/static/composition.spec.ts)
    expect(groups[0]!.html()).toMatch(/^<div class="myc-group" data-tone="accent">/)
    // A group that comes back after another section is a second band
    const split = await mountSuspended(SectionRenderer, { props: { sections: [grouped(sections.cta('card'), 'band-1', 'accent'), sections.faq('list'), grouped(sections.cta('banner'), 'band-1', 'accent')] } })
    expect(split.findAll('.myc-group')).toHaveLength(2)
  })

  it('a reusable block renders its target and the group\'s tone wins', async () => {
    const target = { ...sections.cta('card'), title: 'A shared call', tone: 'raised' } as PageSection
    const list = [grouped(sections.stats('row'), 'band-1', 'accent'), reference(target, { group: { groupId: 'band-1', tone: 'accent' }, blockId: 'ref-1' })]
    const wrapper = await mountSuspended(SectionRenderer, { props: { sections: list } })
    const group = wrapper.get('.myc-group')
    expect(group.attributes('data-tone')).toBe('accent')
    const drawn = group.findAll(':scope > section.myc-section')
    // The target's own root, under its own data-section hook, directly in the band: no root of the reference's own
    expect(drawn.map(node => node.attributes('data-section'))).toEqual(['stats', 'cta'])
    expect(drawn[1]!.get('h2').text()).toBe('A shared call')
    expect(drawn[1]!.attributes('data-tone')).toBeUndefined()
    expect(wrapper.html()).not.toContain('reusable')
    // Outside a group the target keeps its own tone
    const alone = await mountSuspended(SectionRenderer, { props: { sections: [reference(target)] } })
    expect(alone.findAll('section.myc-section').map(node => [node.attributes('data-section'), node.attributes('data-tone')])).toEqual([['cta', 'raised']])
    expect(alone.find('.myc-group').exists()).toBe(false)
    // In the draft route, the target's root carries the markers of the reference's position
    const markers = knownSections(list).map((section, index) => blockMarkers(section.__component, index))
    const marked = await inHost({ sections: list, markers })
    expect(inOrder(marked, 'section.myc-section').map(node => [node.dataset.section, node.dataset.mycBlock, node.dataset.mycIndex])).toEqual([['stats', 'stats', '0'], ['cta', 'reusable', '1']])
  })

  it('a reference without a block renders nothing, and with the draft markers keeps one empty element at its position', async () => {
    const list = [sections.cta('banner'), reference(undefined, { group: { groupId: 'band-1', tone: 'raised' } }), reference(undefined), sections.faq('list')]
    const published = await mountSuspended(SectionRenderer, { props: { sections: list } })
    expect(published.findAll('section.myc-section').map(node => node.attributes('data-section'))).toEqual(['cta', 'faq'])
    expect(published.get('.myc-group').element.children).toHaveLength(0)
    expect(published.html()).not.toContain('data-myc-')
    const html = await renderToString(createSSRApp({ render: () => h(SectionRenderer, { sections: [reference(undefined)] }) }))
    // Nothing but Vue's fragment comments: no element and no text
    expect(html).toMatch(/^(?:<!--[^>]*-->)*$/)

    const markers = knownSections(list).map((section, index) => blockMarkers(section.__component, index))
    const draft = await inHost({ sections: list, markers })
    // Each reference keeps one empty element with the markers of its position, inside its band when it is a member; the sections after it keep theirs
    const marked = inOrder(draft, '[data-myc-index]')
    expect(marked.map(node => [node.tagName, node.dataset.mycBlock, node.dataset.mycIndex])).toEqual([['SECTION', 'cta', '0'], ['DIV', 'reusable', '1'], ['DIV', 'reusable', '2'], ['SECTION', 'faq', '3']])
    expect([marked[1]!.childNodes.length, marked[2]!.childNodes.length]).toEqual([0, 0])
    expect(marked[1]!.parentElement!.classList.contains('myc-group')).toBe(true)
    expect(marked[2]!.getAttributeNames().sort()).toEqual(['data-myc-block', 'data-myc-index'])
  })

  it('a reference that draws a faq gives its questions to the page, and one that draws a hero opens the page with its h1', async () => {
    const wrapper = await mountSuspended(SectionRenderer, { props: { sections: [reference(sections.hero('centered')), reference(sections.faq('list'))], pageTitle: 'A page' } })
    expect(wrapper.findAll('h1').map(node => node.text())).toEqual(['Grow food where you live'])
    expect(wrapper.find('[data-section="title"]').exists()).toBe(false)
    await vi.waitFor(() => expect([...document.head.querySelectorAll('script[type="application/ld+json"]')].map(script => script.textContent).join('\n')).toContain('Do I need a garden?'))
    wrapper.unmount()
  })
})
