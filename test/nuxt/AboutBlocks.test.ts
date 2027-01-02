import { beforeEach, describe, it, expect, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { CategoryEntry, StrapiBlock, StrapiContact, StrapiOpenSource, StrapiPrinciples, StrapiProfile, StrapiProjects, StrapiTopics } from '~/interfaces'
import { aboutBlocks } from '../../e2e/fixtures/about.mjs'
import StrapiBlocksRenderer from '~/components/strapi/BlocksRenderer.vue'
import StrapiProfileBlock from '~/components/strapi/ProfileBlock.vue'
import StrapiTopicsBlock from '~/components/strapi/TopicsBlock.vue'
import StrapiProjectsBlock from '~/components/strapi/ProjectsBlock.vue'
import StrapiPrinciplesBlock from '~/components/strapi/PrinciplesBlock.vue'
import StrapiOpenSourceBlock from '~/components/strapi/OpenSourceBlock.vue'
import StrapiContactBlock from '~/components/strapi/ContactBlock.vue'
import { createMarkdownRenderer, renderBlocks } from '~/helpers/markdown'
import { categoriesSettled, serveCategories } from './categoriesFixture'
import { STARTER_THEME_DATA, mergeThemeMessages, setThemeData } from './themeData'

const blocks = aboutBlocks('en') as StrapiBlock[]

function block<T extends StrapiBlock>(component: T['__component']): T {
  return blocks.find(item => item.__component === component) as T
}

describe('StrapiBlocksRenderer', () => {
  it('renders the field card blocks in order and skips retired ones', async () => {
    const wrapper = await mountSuspended(StrapiBlocksRenderer, { props: { blocks } })
    expect(wrapper.text()).not.toContain('Retired block')
    expect(wrapper.findAll('h1')).toHaveLength(1)
    expect(wrapper.find('.myc-profile').exists()).toBe(true)
    expect(wrapper.find('.myc-contact-section').exists()).toBe(true)
  })
})

describe('StrapiProfileBlock', () => {
  it('shows the facts, the calls to action and the theme\'s mascot as fallback', async () => {
    setThemeData({ images: { ...STARTER_THEME_DATA.images, profile: `/_t/${STARTER_THEME_DATA.digest}/images/mascot.png` } })
    mergeThemeMessages({ profile: { alt: 'Illustration of a rufous-collared sparrow, the blog\'s mascot bird' } })
    const wrapper = await mountSuspended(StrapiProfileBlock, { props: { block: block<StrapiProfile>('about.profile') } })
    expect(wrapper.get('h1').text()).toBe('Hi, I am Alejandro.')
    expect(wrapper.findAll('dt').map(dt => dt.text())).toEqual(['Name', 'Habitat', 'Specialty', 'Call'])
    expect(wrapper.findAll('dd').at(-1)!.classes()).toContain('font-mono')
    expect(wrapper.findAll('dd').at(-1)!.get('a').attributes('href')).toBe('/#fediverso')
    const links = wrapper.findAll('.myc-profile-actions a')
    expect(links.map(link => link.attributes('href'))).toEqual(['/blog', '#projects'])
    expect(links[0]!.classes()).toContain('myc-btn-primary')
    expect(wrapper.get('.myc-plate-mascot').attributes('alt')).toBe('Illustration of a rufous-collared sparrow, the blog\'s mascot bird')
    expect(wrapper.get('.myc-plate-label').text()).toBe('LÁM. 01')
  })

  it('uses the photo from Strapi when there is one', async () => {
    const profile = { ...block<StrapiProfile>('about.profile'), photo: { url: '/uploads/alejandro.jpg', alternativeText: 'Alejandro' } }
    const wrapper = await mountSuspended(StrapiProfileBlock, { props: { block: profile } })
    expect(wrapper.find('.myc-plate-mascot').exists()).toBe(false)
    expect(wrapper.get('.myc-plate-photo').attributes('alt')).toBe('Alejandro')
  })
})

function listed(slugs: string[], featured: string[]): CategoryEntry[] {
  return slugs.map((slug, index) => ({ id: index + 1, slug, name: slug, description: null, order: index + 1, featured: featured.includes(slug), count: 1 }))
}

describe('StrapiTopicsBlock', () => {
  // The order, the pillars and the colors of the topics come from the CMS list, so the fixture's topics need one
  beforeEach(() => serveCategories(listed(['privacidad', 'diy', 'ia', 'software', 'linux'], ['privacidad', 'diy'])))

  it('puts the two pillars first and labels the rest by number', async () => {
    const topics = block<StrapiTopics>('about.topics')
    const shuffled = { ...topics, topics: [...topics.topics!].reverse() }
    mergeThemeMessages({ illustration: { privacidad: { name: 'Masked flowerpiercer', scientific: 'Diglossa cyanea' } } })
    const wrapper = await mountSuspended(StrapiTopicsBlock, { props: { block: shuffled } })
    await vi.waitFor(() => expect(wrapper.findAll('.myc-topic-pillar')).toHaveLength(2))
    const cards = wrapper.findAll('.myc-topic')
    expect(cards.map(card => card.get('.myc-topic-title').text())).toEqual([
      'Privacy', 'Do it yourself', 'Artificial intelligence', 'Software development', 'Linux and open source',
    ])
    expect(cards.map(card => card.get('.myc-topic-label').text())).toEqual(['Pillar 01', 'Pillar 02', '03', '04', '05'])
    expect(cards[0]!.classes()).toContain('myc-topic-pillar')
    expect(cards[0]!.get('.myc-topic-bird').text()).toBe('Masked flowerpiercer · Diglossa cyanea')
    expect(wrapper.get('.myc-topic-footnote').text()).toContain('Hands-on tutorials')
  })

  it('renders topics of any category slug: the CMS list sets the order, the pillars and the colors, and the theme art is skipped for a slug it does not know', async () => {
    serveCategories(listed(['garden', 'kitchen', 'shed'], ['kitchen']))
    const topics = block<StrapiTopics>('about.topics')
    const custom: StrapiTopics = {
      ...topics,
      topics: [
        { id: 1, category: 'shed', title: 'The shed' },
        { id: 2, category: 'attic', title: 'The attic, not in the list' },
        { id: 3, category: 'kitchen', title: 'The kitchen' },
        { id: 4, category: 'garden', title: 'The garden' },
      ],
    }
    const wrapper = await mountSuspended(StrapiTopicsBlock, { props: { block: custom } })
    await vi.waitFor(() => expect(wrapper.findAll('.myc-topic-pillar')).toHaveLength(1))
    await categoriesSettled()
    const cards = wrapper.findAll('.myc-topic')
    expect(cards.map(card => card.get('.myc-topic-title').text())).toEqual(['The kitchen', 'The garden', 'The shed', 'The attic, not in the list'])
    expect(cards.map(card => card.get('.myc-topic-label').text())).toEqual(['Pillar 01', '02', '03', '04'])
    expect(cards.map(card => card.get('.myc-tag').attributes('style'))).toEqual([
      expect.stringContaining('var(--category-2)'), expect.stringContaining('var(--category-1)'), expect.stringContaining('var(--category-3)'), expect.stringContaining('var(--ink-muted)'),
    ])
    // No bird and no caption for slugs the theme has no message for, and no art box left behind
    expect(wrapper.find('.myc-topic-bird').exists()).toBe(false)
    expect(wrapper.findAll('.myc-topic-art svg')).toHaveLength(0)
    expect(wrapper.findAll('.myc-topic-art').every(box => box.element.matches(':empty'))).toBe(true)
  })

  it('numbers the topics that are not pillars after the pillars, even when a featured category sorts after a plain one', async () => {
    serveCategories(listed(['garden', 'kitchen', 'shed', 'cellar'], ['shed']))
    const custom: StrapiTopics = {
      ...block<StrapiTopics>('about.topics'),
      topics: ['garden', 'kitchen', 'shed', 'cellar'].map((category, index) => ({ id: index + 1, category, title: category })),
    }
    const wrapper = await mountSuspended(StrapiTopicsBlock, { props: { block: custom } })
    await vi.waitFor(() => expect(wrapper.findAll('.myc-topic-pillar')).toHaveLength(1))
    const cards = wrapper.findAll('.myc-topic')
    expect(cards.map(card => card.get('.myc-topic-title').text())).toEqual(['shed', 'garden', 'kitchen', 'cellar'])
    expect(cards.map(card => card.get('.myc-topic-label').text())).toEqual(['Pillar 01', '02', '03', '04'])
  })
})

describe('StrapiProjectsBlock', () => {
  it('features one project with the diagram and lists the rest', async () => {
    const wrapper = await mountSuspended(StrapiProjectsBlock, { props: { block: block<StrapiProjects>('about.projects') } })
    expect(wrapper.attributes('id')).toBe('projects')
    const featured = wrapper.get('.myc-project-featured')
    expect(featured.get('h3').text()).toBe('BogDev on the fediverse')
    expect(featured.get('svg[role="img"]').attributes('aria-label')).toContain('Strapi publishes articles')
    const repo = featured.get('a[href="https://github.com/bogd3v/micelio-cms"]')
    expect(repo.attributes('target')).toBe('_blank')
    expect(repo.attributes('rel')).toBe('noopener noreferrer')
    const others = wrapper.findAll('.myc-project-grid .myc-project')
    expect(others).toHaveLength(2)
    expect(others[0]!.findAll('.myc-stack-chip').map(chip => chip.text())).toEqual(['Nuxt 4', 'Vue 3', 'i18n', 'Vitest', 'Playwright'])
    expect(others[1]!.findAll('.myc-swatch')).toHaveLength(5)
  })

  it('a project\'s stack renders as badges with the same labels as before', async () => {
    const [stack, badges] = await Promise.all([blocks, aboutBlocks('es') as StrapiBlock[]].map(async (page) => {
      const wrapper = await mountSuspended(StrapiProjectsBlock, { props: { block: page.find(item => item.__component === 'about.projects') as StrapiProjects } })
      return wrapper.findAll('.myc-project-grid .myc-project')[0]!.findAll('ul.myc-project-stack > li.myc-stack-chip')
    }))
    expect(badges!.map(badge => badge.text())).toEqual(['Nuxt 4', 'Vue 3', 'i18n', 'Vitest', 'Playwright'])
    expect(badges!.map(badge => badge.text())).toEqual(stack!.map(badge => badge.text()))
    // A link when it has an address, and an icon or a brand's own mark, decorative beside the label
    expect(badges!.map(badge => badge.find('a').exists())).toEqual([true, true, false, false, false])
    expect(badges![0]!.get('a').attributes()).toMatchObject({ href: 'https://nuxt.com', rel: 'noopener' })
    const mark = badges![1]!.get('.myc-section-badge-mark img')
    expect(mark.attributes('src')).toMatch(/\/uploads\/mark-vue\.svg$/)
    expect(mark.attributes('alt')).toBe('')
    expect(badges![2]!.get('svg.myc-icon').attributes('aria-hidden')).toBe('true')
    expect(badges![2]!.get('use').attributes('href')).toBe('#myc-i-world')
    // A badge with none of them is the label alone, as a name of `stack` was
    expect(badges![3]!.element.children).toHaveLength(0)
  })

  it('a project stored with only stack renders its names as labels', async () => {
    const projects = block<StrapiProjects>('about.projects')
    const card = { ...projects.projects![1]!, stack: [{ id: 1, name: 'Koa' }, { id: 2, name: 'PostgreSQL' }] }
    const { badges: _, ...older } = card
    // A CMS that has no `badges` yet, one that sends the empty list, and a project with both, whose badges win
    for (const [project, labels] of [
      [older, ['Koa', 'PostgreSQL']],
      [{ ...card, badges: [] }, ['Koa', 'PostgreSQL']],
      [{ ...card, badges: [{ id: 1, label: 'Fedify' }] }, ['Fedify']],
      [{ ...card, stack: [], badges: [] }, []],
    ] as const) {
      const wrapper = await mountSuspended(StrapiProjectsBlock, { props: { block: { ...projects, projects: [project] } as StrapiProjects } })
      expect(wrapper.findAll('li.myc-stack-chip').map(chip => chip.text())).toEqual(labels)
      expect(wrapper.find('.myc-project-stack').exists()).toBe(labels.length > 0)
    }
  })

  it('keeps the label of a badge whose address the site refuses', async () => {
    const projects = block<StrapiProjects>('about.projects')
    const project = { ...projects.projects![1]!, badges: [{ id: 1, label: 'Koa', url: 'javascript:alert(1)' }] }
    const wrapper = await mountSuspended(StrapiProjectsBlock, { props: { block: { ...projects, projects: [project] } } })
    const chip = wrapper.get('li.myc-stack-chip')
    expect(chip.text()).toBe('Koa')
    expect(chip.element.children).toHaveLength(0)
  })
})

describe('StrapiPrinciplesBlock', () => {
  it('numbers the principles', async () => {
    const wrapper = await mountSuspended(StrapiPrinciplesBlock, { props: { block: block<StrapiPrinciples>('about.principles') } })
    expect(wrapper.findAll('.myc-principle-number').map(number => number.text())).toEqual(['01', '02', '03', '04', '05'])
    expect(wrapper.get('.myc-principle-title').text()).toBe('Free software')
  })
})

function rendered(openSource: StrapiOpenSource): StrapiOpenSource {
  return renderBlocks([openSource], createMarkdownRenderer({ callout: tone => tone, cite: n => `${n}` }))[0] as StrapiOpenSource
}

describe('StrapiOpenSourceBlock', () => {
  it('renders inline links and opens the search from the guide', async () => {
    const wrapper = await mountSuspended(StrapiOpenSourceBlock, { props: { block: rendered(block<StrapiOpenSource>('about.open-source')) } })
    expect(wrapper.find('figure.myc-code').exists()).toBe(true)
    const items = wrapper.findAll('.myc-guide-list li')
    expect(items).toHaveLength(4)
    expect(items[1]!.get('a').attributes('href')).toBe('/blog')
    const listener = vi.fn()
    window.addEventListener('skip-to-search', listener)
    await items[0]!.get('a[href="#search"]').trigger('click')
    window.removeEventListener('skip-to-search', listener)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('does not render raw HTML from Strapi', async () => {
    const openSource = { ...block<StrapiOpenSource>('about.open-source'), guide: [{ id: 1, text: 'Hi <img src=x onerror=alert(1)> **there**' }] }
    const wrapper = await mountSuspended(StrapiOpenSourceBlock, { props: { block: rendered(openSource) } })
    const html = wrapper.get('.myc-guide-list li').html()
    expect(html).not.toContain('<img')
    expect(html).toContain('<strong>there</strong>')
  })
})

describe('StrapiContactBlock', () => {
  it('links the fediverse account and the social profiles with rel="me"', async () => {
    const wrapper = await mountSuspended(StrapiContactBlock, { props: { block: block<StrapiContact>('about.contact') } })
    expect(wrapper.get('h2').text()).toBe('Let\'s talk.')
    expect(wrapper.get('.myc-contact-fedi a').attributes('href')).toBe('/#fediverso')
    const rows = wrapper.get('nav[aria-label="Social"]').findAll('a')
    expect(rows.map(row => row.get('.myc-home-eyebrow').text())).toEqual(['LinkedIn', 'GitHub', 'Codeberg', 'Mastodon'])
    expect(rows.every(row => row.attributes('rel') === 'noopener noreferrer me')).toBe(true)
  })
})
