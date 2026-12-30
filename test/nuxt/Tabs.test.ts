import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import BlocksRenderer from '~/components/strapi/BlocksRenderer.vue'
import SectionRenderer from '~/components/section/SectionRenderer.vue'
import type { StrapiBlock, TabsSection } from '~/interfaces'

const items = [{ itemId: 't-1', label: 'Linux', html: '<p>Run <code>apt</code>.</p>', icon: 'leaf' }, { itemId: 't-2', label: 'macOS', html: '<p>Run <code>brew</code>.</p>' }]
const section = (extra: Partial<TabsSection> = {}): TabsSection => ({ __component: 'shared.tabs', variant: 'tabs', items, ...extra })

async function article(extra: Record<string, unknown> = {}) {
  const block = { id: 1, __component: 'shared.tabs', blockId: 'b-1', items, ...extra } as StrapiBlock
  return mountSuspended(BlocksRenderer, { props: { blocks: [block] } })
}

describe('the tabs block', () => {
  it('without the island every panel renders under its label as a heading', async () => {
    const wrapper = await mountSuspended(SectionRenderer, { props: { sections: [section()] } })
    const root = wrapper.get('section.myc-section')
    expect(root.attributes()).toMatchObject({ 'data-section': 'tabs', 'data-variant': 'tabs' })
    const panels = root.findAll('.myc-panels-item')
    expect(panels.map(panel => [...panel.element.children].map(child => child.tagName))).toEqual([['H2', 'DIV'], ['H2', 'DIV']])
    expect(panels.map(panel => [panel.get('h2').text(), panel.get('.myc-prose').text()])).toEqual([['Linux', 'Run apt.'], ['macOS', 'Run brew.']])
    // Nothing is hidden and nothing says there are tabs: both are the island's work
    expect(root.find('[hidden], [data-selected], [data-state], [role]').exists()).toBe(false)
  })

  it('draws the icon of a tab in the style of the block, outline when it has none', async () => {
    const icons = async (extra: Partial<TabsSection>) => (await mountSuspended(SectionRenderer, { props: { sections: [section(extra)] } })).findAll('.myc-panels-label').map(label => label.find('svg[aria-hidden="true"] use').exists() && label.get('use').attributes('href'))
    expect(await icons({})).toEqual(['#myc-i-leaf', false])
    expect(await icons({ iconStyle: 'filled' })).toEqual(['#myc-i-leaf-filled', false])
  })

  it('gives the island its label, and is a plain element when the preview asks for the static alternative', async () => {
    const mount = (props: Record<string, unknown>) => mountSuspended(SectionRenderer, { props: { sections: [section({ variant: 'pills' })], ...props } })
    const live = (await mount({})).get('micelio-tabs')
    expect(live.attributes('data-label')).toBe('Sections')
    expect(live.classes()).toEqual(['myc-panels', 'myc-panels-pills'])
    const still = await mount({ staticBlocks: new Set([0]) })
    expect(still.find('micelio-tabs').exists()).toBe(false)
    expect(still.get('div.myc-panels').findAll('h2')).toHaveLength(2)
  })

  it('is drawn in an article with third-level headings, without the tabs that have nothing to draw', async () => {
    const wrapper = await article({ variant: 'pills', iconStyle: 'filled', items: [...items, { label: ' ', html: '<p>No label</p>' }, { label: 'No text' }] })
    expect(wrapper.get('micelio-tabs').classes()).toContain('myc-panels-pills')
    expect(wrapper.findAll('.myc-panels-item > h3').map(label => label.text())).toEqual(['Linux', 'macOS'])
    expect(wrapper.get('use').attributes('href')).toBe('#myc-i-leaf-filled')
    for (const none of [null, [], [{ label: 'No text' }]]) expect((await article({ items: none })).find('.myc-panels').exists()).toBe(false)
  })

  it('draws no icon in an article for a name outside the pattern, as a page drops it', async () => {
    const names = ['leaf', 'Leaf', 'two words', '../leaf', null]
    const wrapper = await article({ items: names.map(icon => ({ label: 'Tab', html: '<p>Text</p>', icon })) })
    expect(wrapper.findAll('.myc-panels-label').map(label => label.find('svg').exists())).toEqual([true, false, false, false, false])
  })
})
