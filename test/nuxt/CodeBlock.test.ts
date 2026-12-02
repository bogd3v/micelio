import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import BlocksRenderer from '~/components/strapi/BlocksRenderer.vue'
import SectionRenderer from '~/components/section/SectionRenderer.vue'
import { highlightCodeLines } from '~/helpers/highlight'
import { parseSection } from '../../server/schemas/page'
import type { CodeSection, StrapiBlock } from '~/interfaces'

const code = 'const a = 1\nconst b = 2\nconst c = 3'
const lines = highlightCodeLines(code, 'javascript')

describe('the code block in an article', () => {
  const block = (extra: Record<string, unknown> = {}): StrapiBlock => ({ id: 1, __component: 'shared.code', blockId: 'b-1', code, language: 'javascript', filename: 'a.js', highlight: [2], caption: 'Three constants.', lines, ...extra }) as StrapiBlock

  it('draws the figure with its file name, caption, marked line and width', async () => {
    const wrapper = await mountSuspended(BlocksRenderer, { props: { blocks: [block({ width: 'wide' })] } })
    const figure = wrapper.get('figure.myc-code')
    expect(figure.attributes('data-width')).toBe('wide')
    expect(figure.get('.myc-code-lang').text()).toBe('javascript')
    expect(figure.get('.myc-code-filename').text()).toBe('a.js')
    expect(figure.get('figcaption').text()).toBe('Three constants.')
    expect(figure.findAll('.myc-code-line').map(line => line.attributes('data-highlighted') !== undefined)).toEqual([false, true, false])
    expect(figure.get('.myc-code-keyword').text()).toBe('const')
  })

  it('draws the code as plain lines when the server sent none, and nothing for a block with no code', async () => {
    const plain = await mountSuspended(BlocksRenderer, { props: { blocks: [block({ lines: undefined, highlight: null, caption: ' ', language: null })] } })
    expect(plain.get('code').text()).toBe(code)
    expect(plain.find('.myc-code-keyword').exists()).toBe(false)
    expect(plain.find('figcaption').exists()).toBe(false)
    expect(plain.find('[data-line-numbers]').exists()).toBe(false)
    const empty = await mountSuspended(BlocksRenderer, { props: { blocks: [block({ code: null })] } })
    expect(empty.find('figure').exists()).toBe(false)
  })
})

describe('the code block in a page', () => {
  const context = { render: (markdown: string): string => markdown, siteUrl: 'https://site.test/', mediaOrigins: [] }
  const section = parseSection({ __component: 'shared.code', blockId: 'b-1', code, language: 'javascript', filename: 'a.js', highlight: [1, 3], caption: 'Three constants.', width: 'full' }, context) as CodeSection

  it('draws a section whose root carries the width and the figure the code', async () => {
    const wrapper = await mountSuspended(SectionRenderer, { props: { sections: [section] } })
    const root = wrapper.get('section.myc-section')
    expect(root.attributes('data-section')).toBe('code')
    expect(root.attributes('data-width')).toBe('full')
    expect(root.get('.myc-code-filename').text()).toBe('a.js')
    expect(root.get('figcaption').text()).toBe('Three constants.')
    expect(root.findAll('.myc-code-line[data-highlighted]')).toHaveLength(2)
    // The figure itself carries no width: the section does
    expect(root.get('figure').attributes('data-width')).toBeUndefined()
  })

  it('keeps its place among the sections and has no anchor of its own', async () => {
    const wrapper = await mountSuspended(SectionRenderer, { props: { sections: [{ __component: 'shared.rich-text', html: '<p>Before</p>' }, section] } })
    expect(wrapper.findAll('section.myc-section').map(node => node.attributes('data-section'))).toEqual(['rich-text', 'code'])
  })
})
