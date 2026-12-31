import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import BlocksRenderer from '~/components/strapi/BlocksRenderer.vue'
import SectionRenderer from '~/components/section/SectionRenderer.vue'
import type { CalloutKind, StrapiBlock } from '~/interfaces'

const html = '<p>Cover the <strong>seedlings</strong>.</p>'

async function article(extra: Record<string, unknown> = {}) {
  return mountSuspended(BlocksRenderer, { props: { blocks: [{ id: 1, __component: 'shared.callout', blockId: 'b-1', html, ...extra } as StrapiBlock] } })
}

async function page(extra: { kind?: CalloutKind, title?: string, iconStyle?: 'outline' | 'filled', width?: 'wide' | 'full' } = {}) {
  return mountSuspended(SectionRenderer, { props: { sections: [{ __component: 'shared.callout' as const, kind: 'note' as const, icon: 'leaf', html, ...extra }] } })
}

describe('the callout block', () => {
  it('a warning has role note and its kind as text', async () => {
    const callout = (await article({ kind: 'warning', title: 'Mind the frost' })).get('.myc-callout')
    expect(callout.attributes('role')).toBe('note')
    expect(callout.classes()).toContain('myc-callout-warning')
    expect(callout.get('.myc-callout-label').text()).toBe('Warning')
    expect(callout.get('.myc-callout-title').text()).toBe('Mind the frost')
  })

  it('a danger has role alert and its kind as text', async () => {
    const callout = (await article({ kind: 'danger', title: 'Do not eat it' })).get('.myc-callout')
    expect(callout.attributes('role')).toBe('alert')
    // The role alert is not one an aside may have
    expect(callout.element.tagName).toBe('DIV')
    expect(callout.classes()).toContain('myc-callout-danger')
    expect(callout.get('.myc-callout-label').text()).toBe('Danger')
    expect(callout.get('.myc-callout-title').text()).toBe('Do not eat it')
  })

  it('an empty icon renders the core default of its kind', async () => {
    const icons = { note: 'info-circle', tip: 'bulb', warning: 'alert-triangle', danger: 'alert-octagon' }
    for (const [kind, icon] of Object.entries(icons)) {
      for (const empty of [undefined, null, '', 'Not A Name']) {
        const callout = await article({ kind, icon: empty })
        expect(callout.get('.myc-callout-label svg[aria-hidden="true"] use').attributes('href'), `${kind}, ${empty}`).toBe(`#myc-i-${icon}`)
      }
    }
  })

  it('draws the icon it has in the style of the block', async () => {
    expect((await article({ kind: 'tip', icon: 'leaf', iconStyle: 'filled' })).get('use').attributes('href')).toBe('#myc-i-leaf-filled')
    expect((await page({ iconStyle: 'filled' })).get('use').attributes('href')).toBe('#myc-i-leaf-filled')
    expect((await page()).get('use').attributes('href')).toBe('#myc-i-leaf')
  })

  it('names a tip, which has the tone of a note, and is a note when it has no kind', async () => {
    const tip = (await article({ kind: 'tip' })).get('.myc-callout')
    expect(tip.classes()).toContain('myc-callout-note')
    expect(tip.get('.myc-callout-label').text()).toBe('Tip')
    const none = (await article({ kind: null, title: ' ' })).get('.myc-callout')
    expect(none.get('.myc-callout-label').text()).toBe('Note')
    expect(none.find('.myc-callout-title').exists()).toBe(false)
  })

  it('is a section of a page, with its kind as the variant, and holds the text without a heading', async () => {
    const root = (await page({ kind: 'warning', title: 'Mind the frost', width: 'full' })).get('section.myc-section')
    expect(root.attributes()).toMatchObject({ 'data-section': 'callout', 'data-variant': 'warning', 'data-width': 'full' })
    expect(root.get('.myc-callout').attributes('data-width')).toBe('full')
    expect(root.get('.myc-callout-body').text()).toBe('Mind the frostCover the seedlings.')
    expect(root.find('h1, h2, h3, h4, h5, h6').exists()).toBe(false)
  })

  it('draws nothing in an article when it has no text', async () => {
    for (const none of [undefined, '']) expect((await article({ html: none, title: 'Later' })).find('.myc-callout').exists()).toBe(false)
  })
})
