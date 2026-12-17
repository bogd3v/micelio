import { describe, it, expect } from 'vitest'
import { headerLinks, landingLinks, sectionAnchors } from '../app/helpers/landing'
import { isBlogEnabled } from '../app/helpers/siteMode'
import { localePrefixSource } from '../app/helpers/localePrefix'
import { ABOUT_ROUTES, BLOG_ROUTES, initialRoutes, landingHomeCheck, STATIC_INITIAL_ROUTES, staticFileRoutes } from '../app/helpers/staticBuild'
import type { PageSection } from '../app/interfaces/page'
import { withoutUndefined } from '../app/helpers/site'

const context = { newsletterOn: true, blogEnabled: true }
const resolve = { prefix: '', localize: (path: string): string => path }

function hero(primary?: string, secondary?: string): PageSection {
  return withoutUndefined({
    __component: 'section.hero' as const,
    variant: 'centered' as const,
    title: 'Welcome',
    primaryLink: primary ? { label: 'Start', url: primary } : undefined,
    secondaryLink: secondary ? { label: 'More', url: secondary } : undefined,
  })
}

function feature(title?: string): PageSection {
  return withoutUndefined({ __component: 'section.feature-grid' as const, variant: 'grid' as const, title, items: [] })
}

describe('sectionAnchors', () => {
  it('derives a slug-safe id from the title of each section that has one', () => {
    const anchors = sectionAnchors([hero(), feature('What you need'), feature(), feature('¿Cómo funciona? 100%')], context)
    expect(anchors).toEqual([
      { index: 1, id: 'section-what-you-need', label: 'What you need' },
      { index: 3, id: 'section-como-funciona-100', label: '¿Cómo funciona? 100%' },
    ])
  })

  it('keeps ids unique and falls back to the position when the title has no letters', () => {
    const ids = sectionAnchors([feature('Pricing'), feature('Pricing'), feature('Pricing'), feature('???')], context).map(anchor => anchor.id)
    expect(ids).toEqual(['section-pricing', 'section-pricing-2', 'section-pricing-3', 'section-4'])
  })

  it('leaves out what renders nothing: the hero, rich text, a post list with no posts and a newsletter that is off', () => {
    const sections: PageSection[] = [
      hero(),
      { __component: 'section.rich-text', html: '<h2>About</h2>' },
      { __component: 'section.post-list', variant: 'cards', title: 'Latest', count: 3, posts: [] },
      { __component: 'section.newsletter', variant: 'card', title: 'Subscribe' },
    ]
    expect(sectionAnchors(sections, { ...context, newsletterOn: false })).toEqual([])
    expect(sectionAnchors(sections, context).map(anchor => anchor.label)).toEqual(['Subscribe'])
  })
})

describe('a reference on a landing', () => {
  it('a reference whose target block has an anchor gets its id and its link, in the anchors and in the navigation links', () => {
    const sections: PageSection[] = [
      hero(),
      // A reference draws its target's block at its own position: the block's title names the anchor, and its call to action is a link
      { __component: 'section.reusable', reusableBlock: { documentId: 'reusable-a' }, block: { __component: 'section.feature-grid', variant: 'grid', title: 'Pricing', items: [] } },
      feature('Pricing'),
      { __component: 'section.reusable', reusableBlock: { documentId: 'reusable-b' }, block: { __component: 'section.cta', variant: 'banner', title: 'Join', primaryLink: { label: 'Sign up', url: '/signup' } } },
      // A reference with no target, and one whose target renders no anchor, get none
      { __component: 'section.reusable', reusableBlock: { documentId: 'reusable-c' } },
      { __component: 'section.reusable', reusableBlock: { documentId: 'reusable-d' }, block: { __component: 'shared.rich-text', html: '<h2>About</h2>' } },
    ]
    expect(sectionAnchors(sections, context)).toEqual([
      { index: 1, id: 'section-pricing', label: 'Pricing' },
      { index: 2, id: 'section-pricing-2', label: 'Pricing' },
      { index: 3, id: 'section-join', label: 'Join' },
    ])
    expect(landingLinks(sections, '/', context, resolve).map(link => [link.label, link.to])).toEqual([
      ['Pricing', '/#section-pricing'],
      ['Pricing', '/#section-pricing-2'],
      ['Join', '/#section-join'],
      ['Sign up', '/signup'],
    ])
  })
})

describe('landingLinks', () => {
  it('lists the anchors, then the links of the hero and the call to action once each', () => {
    const sections: PageSection[] = [
      hero('/pricing', 'https://example.com'),
      feature('Features'),
      { __component: 'section.cta', variant: 'banner', title: 'Go', primaryLink: { label: 'Pricing', url: '/pricing' } },
    ]
    const links = landingLinks(sections, '/', context, resolve)
    expect(links.map(link => [link.label, link.to, link.anchor ?? false, link.action ?? false])).toEqual([
      ['Features', '/#section-features', true, false],
      ['Go', '/#section-go', true, false],
      ['Start', '/pricing', false, true],
      ['More', 'https://example.com', false, true],
    ])
  })

  it('prefixes the anchors with the home path of the locale', () => {
    expect(landingLinks([feature('Servicios')], '/es', context, { prefix: '/es', localize: path => `/es${path}` })[0]?.to).toBe('/es#section-servicios')
  })

  it('drops a link the section renderer rejects, and a link to the blog when the build has none', () => {
    const sections: PageSection[] = [hero('#top', 'javascript:alert(1)'), { __component: 'section.cta', variant: 'banner', title: 'Go', primaryLink: { label: 'Blog', url: '/blog/post' } }]
    expect(landingLinks(sections, '/', { ...context, blogEnabled: false }, resolve).filter(link => link.action)).toEqual([])
    expect(landingLinks(sections, '/', context, resolve).filter(link => link.action).map(link => link.to)).toEqual(['/blog/post'])
  })
})

describe('a download on a landing', () => {
  it('leaves a download out of the navigation in every locale, and keeps the other links, one to the same address too', () => {
    const sections: PageSection[] = [
      { __component: 'section.hero', variant: 'centered', title: 'Welcome', primaryLink: { label: 'Catalogue', url: '/files/catalogue.pdf', download: true }, secondaryLink: { label: 'Prices', url: '/prices', download: false } },
      { __component: 'section.cta', variant: 'banner', title: 'Go', primaryLink: { label: 'Read it', url: '/files/catalogue.pdf' } },
      { __component: 'section.reusable', reusableBlock: { documentId: 'reusable-a' }, block: { __component: 'section.cta', variant: 'card', title: 'Save', primaryLink: { label: 'Price list', url: '/files/prices.pdf', download: true } } },
    ]
    const actions = (prefix: string): string[][] => landingLinks(sections, prefix || '/', context, { prefix, localize: path => `${prefix}${path}` }).filter(link => link.action).map(link => [link.label, link.to])
    expect(actions('')).toEqual([['Prices', '/prices'], ['Read it', '/files/catalogue.pdf']])
    expect(actions('/es')).toEqual([['Prices', '/es/prices'], ['Read it', '/es/files/catalogue.pdf']])
  })
})

describe('headerLinks', () => {
  const links: Array<{ id: string, anchor?: boolean, action?: boolean }> = [
    ...Array.from({ length: 6 }, (_, index) => ({ id: `a${index}`, anchor: true })),
    ...Array.from({ length: 3 }, (_, index) => ({ id: `l${index}`, action: true })),
    { id: 'blog' },
  ]

  it('keeps the first anchors and the first links of the hero and the call to action, and what is neither', () => {
    expect(headerLinks(links).map(link => link.id)).toEqual(['a0', 'a1', 'a2', 'a3', 'l0', 'l1', 'blog'])
  })

  it('leaves the navigation of the other modes as it is', () => {
    const plain: Array<{ id: string, anchor?: boolean }> = [{ id: 'home' }, { id: 'blog' }, { id: 'about' }]
    expect(headerLinks(plain)).toEqual(plain)
  })
})

describe('the blog switch', () => {
  it('is off only when the build says so', () => {
    expect(isBlogEnabled(false)).toBe(false)
    expect([true, undefined, null, '', 'false', 0].map(isBlogEnabled)).toEqual([true, true, true, true, true, true])
  })

  it('removes the blog routes and the feeds from a build with no blog', () => {
    expect(initialRoutes(true)).toEqual([...STATIC_INITIAL_ROUTES])
    expect(initialRoutes(false)).toEqual(['/', '/es'])
    expect(staticFileRoutes(false)).toEqual(['/sitemap.xml', '/robots.txt'])
    expect(staticFileRoutes()).toContain('/feed.xml')
    expect(staticFileRoutes(false, { en: ['garden'] })).toEqual(['/sitemap.xml', '/robots.txt'])
  })

  it('matches the blog, its filters and the feeds in every locale and nothing else', () => {
    for (const route of ['/blog', '/es/blog', '/blog/a-post', '/blog/category/linux', '/es/blog/tag/vue/page/2', '/feed.xml', '/es/feed.xml', '/feed/linux.xml', '/es/feed/linux.xml']) expect(BLOG_ROUTES.test(route), route).toBe(true)
    for (const route of ['/', '/es', '/blogging', '/feedback', '/privacy', '/showcase', '/es/muestra']) expect(BLOG_ROUTES.test(route), route).toBe(false)
  })
})

describe('the about page of a landing with no blog', () => {
  it('matches the about page in every locale and nothing else', () => {
    for (const route of ['/about', '/es/about', '/about/']) expect(ABOUT_ROUTES.test(route), route).toBe(true)
    for (const route of ['/', '/aboutus', '/privacy', '/es/muestra']) expect(ABOUT_ROUTES.test(route), route).toBe(false)
  })

  it('builds the locale prefix from the locales', () => {
    expect(localePrefixSource()).toBe('(?:/es)?')
  })
})

describe('landingHomeCheck', () => {
  it('passes when every language has a home page', () => {
    expect(landingHomeCheck(false, [])).toEqual({})
    expect(landingHomeCheck(true, [])).toEqual({})
  })

  it('fails the build when there are no articles and a language has no home page', () => {
    expect(landingHomeCheck(false, ['es'])).toEqual({ error: 'Site mode "landing": no published articles and no homePage for es; set one in the site settings' })
    expect(landingHomeCheck(false, ['en', 'es']).error).toContain('for en, es;')
  })

  it('only warns when the blog home can answer', () => {
    const result = landingHomeCheck(true, ['es'])
    expect(result.error).toBeUndefined()
    expect(result.warning).toContain('no homePage for es')
  })
})
