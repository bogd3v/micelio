import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { createSSRApp, h } from 'vue'
import type { App, Component, VNode } from 'vue'
import { renderToString } from 'vue/server-renderer'
import ThemeDivider from '~/theme/slots/ThemeDivider'
import ThemeEmptyState from '~/theme/slots/ThemeEmptyState'
import ThemeHero from '~/theme/slots/ThemeHero'
import ThemeMark from '~/theme/slots/ThemeMark'
import ThemeProgressMarker from '~/theme/slots/ThemeProgressMarker'
import ThemeSupportArt from '~/theme/slots/ThemeSupportArt'
import type { ThemeData } from '~/interfaces'
import { parseSlotSvg } from '../../modules/theme/slot-svg'
import type { SlotSvgElement } from '../../modules/theme/types'
import { setThemeData } from './themeData'

// The render of the slots a theme fills with files (bogd3v/micelio#1028; ADR 0005, section 4, amendment of 2026-12-01)

const FIXTURE = join(process.cwd(), 'test/fixtures/declarative-slots')
const SVG = 'http://www.w3.org/2000/svg'
type Drawings = NonNullable<ThemeData['declarativeSlots']>

/** The tree of a drawing, as the install stores it. */
function treeOf(source: string | Uint8Array): SlotSvgElement {
  const result = parseSlotSvg(typeof source === 'string' ? new TextEncoder().encode(source) : source, 'slots/test.svg')
  if (!result.ok) throw new Error(result.failure.message)
  return result.tree
}

/** The drawings of one slot of the fixture. */
function drawn(...files: string[]): Record<string, SlotSvgElement> {
  return Object.fromEntries(files.map(file => [`slots/${file}.svg`, treeOf(new Uint8Array(readFileSync(join(FIXTURE, `slots/${file}.svg`))))]))
}

/** The fixture's theme, which the build has no component for. */
const DRAWINGS: Drawings = {
  ThemeHero: drawn('ThemeHero', 'ThemeHero.compact'),
  ThemeDivider: drawn('ThemeDivider'),
  ThemeEmptyState: drawn('ThemeEmptyState'),
  ThemeProgressMarker: drawn('ThemeProgressMarker'),
  ThemeSupportArt: drawn('ThemeSupportArt'),
}

function activate(declarativeSlots: Drawings = DRAWINGS, changes: Partial<ThemeData> = {}): void {
  setThemeData({ id: 'declarative-slots', declarativeSlots, ...changes })
}

/** An app of its own, on the Nuxt app the test runs in, for a server render and its hydration. */
function appOf(render: () => VNode): App {
  return Object.assign(createSSRApp({ render }), { $nuxt: useNuxtApp() })
}

/** Every slot this theme draws, twice where the page has two, with the content of the empty state. */
function page(): VNode {
  return h('main', [
    h(ThemeHero as Component, { class: 'myc-hero-art' }),
    h(ThemeHero as Component, { class: 'myc-hero-art-compact', compact: '' }),
    h(ThemeEmptyState as Component, { class: 'myc-latest-empty', style: { '--empty-accent': 'red' } }, () => [h('h2', 'No articles'), h('button', { type: 'button' }, 'Clear filters')]),
    h('div', { class: 'myc-progress' }, [h(ThemeProgressMarker as Component, { progress: 38 })]),
    h('svg', { class: 'myc-coffee-cup' }, [h(ThemeSupportArt as Component)]),
    h(ThemeDivider as Component, { placement: 'footer' }),
  ])
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

describe('a declarative slot', () => {
  it('renders a hostile tree inert: no innerHTML, textContent or on* key reaches the element', async () => {
    const markup = '<img src="x" onerror="alert(1)">'
    const hostile = (name: string, children: SlotSvgElement['children'] = []): SlotSvgElement => ({
      name,
      attributes: { 'innerHTML': markup, 'textContent': 'replaced', 'onclick': 'alert(1)', 'onClick': 'alert(1)', 'onVnodeMounted': 'x', '^onload': 'alert(1)', '.innerHTML': markup, 'style': 'color: red', 'key': 'k', 'ref': 'r', 'viewBox': '0 0 1 1' },
      children,
    })
    activate({ ThemeHero: { 'slots/ThemeHero.svg': hostile('svg', [hostile('g', [hostile('title', [markup])])]) } })
    const server = document.createElement('div')
    server.innerHTML = await renderToString(appOf(() => h(ThemeHero as Component)))
    const client = (await mountSuspended(ThemeHero)).element as HTMLElement
    for (const root of [server.firstElementChild!, client]) {
      expect([...root.querySelectorAll('*')].map(element => element.tagName.toLowerCase())).toEqual(['svg', 'g', 'title'])
      expect(root.querySelector('title')!.textContent).toBe(markup)
      const names = [...root.querySelectorAll('*')].flatMap(element => element.getAttributeNames())
      expect([...new Set(names)].sort()).toEqual(['aria-hidden', 'focusable', 'viewBox'])
    }
  })

  it('hides every drawing from assistive technology and the keyboard, and keeps the content of the empty state exposed', async () => {
    activate()
    const wrapper = await mountSuspended({ render: page })
    const drawings = wrapper.findAll('[data-slot] > svg')
    expect(drawings).toHaveLength(6)
    for (const drawing of drawings) expect([drawing.attributes('aria-hidden'), drawing.attributes('focusable')]).toEqual(['true', 'false'])
    expect(wrapper.findAll('[data-slot] svg [tabindex], [data-slot] svg a')).toHaveLength(0)
    const wrappers = wrapper.findAll('[data-slot]').map(element => [element.attributes('data-slot'), element.attributes('aria-hidden')])
    expect(wrappers).toEqual([['ThemeHero', 'true'], ['ThemeHero', 'true'], ['ThemeEmptyState', undefined], ['ThemeProgressMarker', 'true'], ['ThemeSupportArt', 'true'], ['ThemeDivider', 'true']])
    const empty = wrapper.get('[data-slot="ThemeEmptyState"]')
    expect([...empty.element.children].map(child => child.tagName.toLowerCase())).toEqual(['svg', 'h2', 'button'])
    expect(empty.get('button').element.closest('[aria-hidden]')).toBeNull()
    expect(empty.get('h2').element.closest('[aria-hidden]')).toBeNull()
  })

  it('gives the wrapper the class and the style of the caller, and the parameters as attributes', async () => {
    activate()
    const wrapper = await mountSuspended({ render: page })
    const shown = wrapper.findAll('span[data-slot]').map(({ element }) => [element.getAttribute('data-slot'), element.getAttribute('class'), element.getAttribute('data-compact'), element.getAttribute('data-placement')])
    expect(shown).toEqual([
      ['ThemeHero', 'myc-hero-art', null, null],
      ['ThemeHero', 'myc-hero-art-compact', '', null],
      ['ThemeEmptyState', 'myc-latest-empty', null, null],
      ['ThemeProgressMarker', null, null, null],
      ['ThemeDivider', null, null, 'footer'],
    ])
    expect(wrapper.get('[data-slot="ThemeEmptyState"]').attributes('style')).toContain('--empty-accent: red')
    for (const prop of ['compact', 'placement', 'progress']) expect(wrapper.findAll(`[${prop}]`), prop).toHaveLength(0)
  })

  it('hydrates the server\'s markup without a mismatch', async () => {
    // A file saved on Windows: an HTML parser reads its line breaks as \n
    const windows = treeOf(`<svg xmlns="${SVG}" viewBox="0 0 10 10"><title>One\r\ntwo<!-- x -->three</title>\r\n<path d="M0 0\r\nL9 9"/></svg>`)
    activate({ ...DRAWINGS, ThemeDivider: { 'slots/ThemeDivider.svg': windows } })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const html = (await renderToString(appOf(page))).replaceAll('\r\n', '\n')
    const hydrate = (markup: string): { before: string, after: string } => {
      const container = document.createElement('div')
      container.innerHTML = markup
      const before = container.innerHTML
      appOf(page).mount(container)
      return { before, after: container.innerHTML }
    }
    const { before, after } = hydrate(html)
    expect(before.match(/data-slot=/g)).toHaveLength(6)
    expect(after).toBe(before)
    expect([...warn.mock.calls, ...error.mock.calls]).toEqual([])
    // The same check sees a mismatch when there is one
    hydrate(html.replace('M0 0', 'M1 1'))
    expect([...warn.mock.calls, ...error.mock.calls].flat().join(' ')).toContain('Hydration')
  })

  it('draws the progress marker in the core\'s track: the drawing, an empty myc-progress-marker for CSS alone, and nothing without files', async () => {
    const marker = async (declarativeSlots: Drawings): Promise<string> => {
      activate(declarativeSlots)
      return (await mountSuspended(ThemeProgressMarker, { props: { progress: 38 } })).html({ raw: true })
    }
    const drawing = await marker({ ThemeProgressMarker: drawn('ThemeProgressMarker') })
    expect(drawing).toMatch(/^<div class="myc-progress-track"><span data-slot="ThemeProgressMarker" aria-hidden="true"><svg [^>]*><path [^>]*><\/path><\/svg><\/span><\/div>$/)
    expect(await marker({ ThemeProgressMarker: {} })).toBe('<div class="myc-progress-track"><span data-slot="ThemeProgressMarker" aria-hidden="true"><span class="myc-progress-marker"></span></span></div>')
    expect(await marker({})).toBe('')
  })

  it('places the support art in the cup\'s SVG as a nested svg of 120 by 100', async () => {
    const placed = treeOf(`<svg xmlns="${SVG}" x="5" y="5" width="10" height="10" viewBox="0 0 120 100" preserveAspectRatio="none" class="steam"><path d="M0 0"/></svg>`)
    activate({ ThemeSupportArt: { 'slots/ThemeSupportArt.svg': placed } })
    const wrapper = await mountSuspended({ render: () => h('svg', { viewBox: '0 0 120 100' }, [h(ThemeSupportArt as Component)]) })
    const nested = wrapper.get('[data-slot="ThemeSupportArt"]')
    expect([nested.element.tagName.toLowerCase(), nested.element.namespaceURI]).toEqual(['svg', SVG])
    expect(nested.attributes()).toEqual({ 'data-slot': 'ThemeSupportArt', 'aria-hidden': 'true', 'x': '0', 'y': '0', 'width': '120', 'height': '100', 'viewBox': '0 0 120 100' })
    // The file's own placement is not used: its root fills the cup's grid
    expect(nested.get('svg.steam').attributes()).toEqual({ 'xmlns': SVG, 'class': 'steam', 'aria-hidden': 'true', 'focusable': 'false' })
    expect(nested.get('svg.steam path').element.namespaceURI).toBe(SVG)
  })

  it('renders the component of a code theme of the build before any drawing', async () => {
    // No theme of the test build has a component for a slot the pages draw, so the drawing is given to ThemeMark, which has one
    const drawings = { ThemeMark: { 'slots/ThemeMark.svg': treeOf(`<svg xmlns="${SVG}"><path d="M0 0"/></svg>`) } } as Drawings
    for (const [id, own] of [['starter', '.starter-mark'], ['second', '.second-mark-footer']] as const) {
      activate(drawings, { id })
      const wrapper = await mountSuspended(ThemeMark, { props: { context: 'footer' } })
      await flushPromises()
      expect(wrapper.find(own).exists(), id).toBe(true)
      expect(wrapper.find('[data-slot]').exists(), id).toBe(false)
    }
    // Without that component the same drawing renders
    activate(drawings)
    expect((await mountSuspended(ThemeMark)).find('[data-slot="ThemeMark"]').exists()).toBe(true)
  })

  it('shows the drawings in the preview of a theme the image was not built with', async () => {
    // The id is a compiled-in code theme's: its component is skipped, and the previewed version's drawing is shown
    const drawings = { ...DRAWINGS, ThemeMark: { 'slots/ThemeMark.svg': treeOf(`<svg xmlns="${SVG}"><path d="M0 0"/></svg>`) } } as Drawings
    activate(drawings, { id: 'starter', defaultSlots: true })
    const mark = await mountSuspended(ThemeMark)
    expect(mark.find('.starter-mark').exists()).toBe(false)
    expect(mark.find('[data-slot="ThemeMark"] > svg').exists()).toBe(true)
    expect((await mountSuspended(ThemeHero)).find('[data-slot="ThemeHero"] > svg').exists()).toBe(true)
    // A code theme with no drawing previews on the core defaults (ADR 0019)
    setThemeData({ id: 'starter', defaultSlots: true })
    expect((await mountSuspended(ThemeHero)).html()).toBe('<div aria-hidden="true"></div>')
  })

  it('gives two instances of one slot different ids, and each reference points at its own instance', async () => {
    const labelled = treeOf(`<svg xmlns="${SVG}" aria-labelledby="name more"><title id="name">A</title><desc id="more">B</desc></svg>`)
    activate({ ...DRAWINGS, ThemeDivider: { 'slots/ThemeDivider.svg': labelled } })
    const wrapper = await mountSuspended({ render: () => h('main', [h(ThemeHero as Component), h(ThemeHero as Component), h(ThemeDivider as Component), h(ThemeDivider as Component)]) }, { attachTo: document.body })
    const ids = [...document.querySelectorAll('main [id]')].map(element => element.id)
    expect(ids).toHaveLength(2 * 3 + 2 * 2)
    expect(new Set(ids).size).toBe(ids.length)
    const drawings = wrapper.findAll('[data-slot] > svg').map(({ element }) => element)
    const pointed = drawings.map((drawing) => {
      const own = [...drawing.querySelectorAll('[id]')].map(element => element.id)
      const references = [drawing, ...drawing.querySelectorAll('*')].flatMap(element => element.getAttributeNames().flatMap((name) => {
        const value = element.getAttribute(name)!
        if (name === 'aria-labelledby') return value.split(' ')
        return [/^url\(#(.+)\)$/.exec(value)?.[1] ?? (name === 'href' ? value.slice(1) : undefined)].filter(id => id !== undefined)
      }))
      expect(references.every(id => own.includes(id))).toBe(true)
      return references.length
    })
    expect(pointed).toEqual([3, 3, 2, 2])
  })

  it('renders the compact drawing where the caller passes compact, and the full one when the theme ships no compact one', async () => {
    const viewBox = async (attrs: Record<string, unknown>): Promise<string | undefined> => {
      const wrapper = await mountSuspended({ render: () => h('main', [h(ThemeHero as Component, attrs)]) })
      return wrapper.find('[data-slot="ThemeHero"] > svg').attributes('viewBox')
    }
    activate()
    expect(await viewBox({ compact: '' })).toBe('0 0 200 80')
    expect(await viewBox({ compact: true })).toBe('0 0 200 80')
    expect(await viewBox({ compact: false })).toBe('0 0 400 300')
    expect(await viewBox({})).toBe('0 0 400 300')
    activate({ ThemeHero: drawn('ThemeHero') })
    expect(await viewBox({ compact: '' })).toBe('0 0 400 300')
    // Only the compact file: the full place renders the core default
    activate({ ThemeHero: drawn('ThemeHero.compact') })
    expect((await mountSuspended(ThemeHero, { attrs: { class: 'myc-hero-art' } })).html()).toBe('<div aria-hidden="true" class="myc-hero-art"></div>')
  })
})
