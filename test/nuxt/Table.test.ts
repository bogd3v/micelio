import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import BlocksRenderer from '~/components/strapi/BlocksRenderer.vue'
import SectionRenderer from '~/components/section/SectionRenderer.vue'
import { parseSection } from '../../server/schemas/page'
import type { StrapiBlock, TableSection } from '~/interfaces'

const columns = [{ label: 'Crop', align: 'start' }, { label: 'Days', align: 'center' }]
const rows = [{ cells: ['Lettuce', '60'] }, { cells: ['Tomato', '80'] }]

const block = (extra: Record<string, unknown> = {}): StrapiBlock => ({ id: 1, __component: 'shared.table', blockId: 'b-1', caption: 'When to harvest.', columns, rows, headerColumn: true, ...extra }) as StrapiBlock

async function article(extra: Record<string, unknown> = {}) {
  return mountSuspended(BlocksRenderer, { props: { blocks: [block(extra)] } })
}

describe('the table block', () => {
  it('renders a caption and scope on column and row headers', async () => {
    const wrapper = await article()
    const table = wrapper.get('table')
    expect(table.get('caption').text()).toBe('When to harvest.')
    expect(table.findAll('thead th').map(cell => [cell.text(), cell.attributes('scope')])).toEqual([['Crop', 'col'], ['Days', 'col']])
    expect(table.findAll('tbody th').map(cell => [cell.text(), cell.attributes('scope')])).toEqual([['Lettuce', 'row'], ['Tomato', 'row']])
    expect(table.findAll('tbody td').map(cell => cell.text())).toEqual(['60', '80'])
  })

  it('has no row header without a header column', async () => {
    const wrapper = await article({ headerColumn: null })
    expect(wrapper.find('tbody th').exists()).toBe(false)
    expect(wrapper.findAll('tbody td')).toHaveLength(4)
    expect(wrapper.find('[scope="row"]').exists()).toBe(false)
  })

  it('centers the header and the cells of a column that asks for it', async () => {
    const wrapper = await article()
    expect(wrapper.findAll('tr').map(row => row.findAll('th, td').map(cell => cell.classes('myc-table-center')))).toEqual([[false, true], [false, true], [false, true]])
  })

  it('is a box the keyboard can scroll, named by its caption, or by the core without one', async () => {
    const named = (await article()).get('.myc-table')
    expect(named.attributes()).toMatchObject({ role: 'group', tabindex: '0' })
    expect(named.attributes('aria-labelledby')).toBe(named.get('caption').attributes('id'))
    expect(named.attributes('aria-label')).toBeUndefined()
    const unnamed = (await article({ caption: '  ' })).get('.myc-table')
    expect(unnamed.find('caption').exists()).toBe(false)
    expect(unnamed.attributes('aria-labelledby')).toBeUndefined()
    expect(unnamed.attributes('aria-label')).toBe('Table')
  })

  it('gives each row one cell per column, so a header keeps naming its column', async () => {
    const wrapper = await article({ rows: [{ cells: ['Short'] }, { cells: ['Long', '1', 'extra'] }, { cells: null }] })
    expect(wrapper.findAll('tbody tr').map(row => row.findAll('th, td').map(cell => cell.text()))).toEqual([['Short', ''], ['Long', '1'], ['', '']])
    // An empty first cell names no row: it is not a header
    expect(wrapper.findAll('tbody th')).toHaveLength(2)
  })

  it('writes no empty header cell, and no header row when no column has a label', async () => {
    const corner = await article({ columns: [{ label: null }, { label: 'Days' }] })
    expect(corner.findAll('thead th').map(cell => cell.text())).toEqual(['Days'])
    expect(corner.findAll('thead td')).toHaveLength(1)
    const bare = await article({ columns: [{}, {}] })
    expect(bare.find('thead').exists()).toBe(false)
  })

  it('draws the header of a table with no rows, and nothing for a table with no columns', async () => {
    expect((await article({ rows: null })).findAll('thead th')).toHaveLength(2)
    for (const none of [null, []]) expect((await article({ columns: none })).find('table').exists()).toBe(false)
  })

  it('writes a cell as text, never as markup', async () => {
    const wrapper = await article({ rows: [{ cells: ['<b>bold</b>', '**x**'] }] })
    expect(wrapper.find('tbody b').exists()).toBe(false)
    expect(wrapper.findAll('tbody th, tbody td').map(cell => cell.text())).toEqual(['<b>bold</b>', '**x**'])
  })

  it('carries its width and density on the block in an article', async () => {
    const root = (await article({ width: 'wide', density: 'compact' })).get('.myc-table')
    expect(root.attributes('data-width')).toBe('wide')
    expect(root.attributes('data-density')).toBe('compact')
  })

  it('draws a section of a page, whose root carries the options', async () => {
    const context = { render: (markdown: string): string => markdown, siteUrl: 'https://site.test/', mediaOrigins: [] }
    const section = parseSection({ __component: 'shared.table', caption: 'When to harvest.', columns, rows, headerColumn: true, width: 'full', density: 'compact' }, context) as TableSection
    const wrapper = await mountSuspended(SectionRenderer, { props: { sections: [section] } })
    const root = wrapper.get('section.myc-section')
    expect(root.attributes()).toMatchObject({ 'data-section': 'table', 'data-width': 'full', 'data-density': 'compact' })
    expect(root.get('caption').text()).toBe('When to harvest.')
    expect(root.get('tbody th').attributes('scope')).toBe('row')
    // The box carries no option: the section does
    expect(root.get('.myc-table').attributes('data-width')).toBeUndefined()
  })
})
