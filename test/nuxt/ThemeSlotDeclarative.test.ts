import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { createSSRApp, h, toRaw } from 'vue'
import type { App, Component, VNode } from 'vue'
import { renderToString } from 'vue/server-renderer'
import ThemeDivider from '~/theme/slots/ThemeDivider'
import ThemeEmptyState from '~/theme/slots/ThemeEmptyState'
import ThemeHero from '~/theme/slots/ThemeHero'
import ThemeIllustration from '~/theme/slots/ThemeIllustration'
import ThemeMark from '~/theme/slots/ThemeMark'
import ThemeProgressMarker from '~/theme/slots/ThemeProgressMarker'
import ThemeSupportArt from '~/theme/slots/ThemeSupportArt'
import type { ThemeData } from '~/interfaces'
import { useThemeData } from '~/composables/useThemeData'
import { readDrawings, writeDrawings } from '~/theme/drawingData'
import type { ThemeDrawings } from '~/theme/drawingData'
import { parseSlotSvg } from '../../modules/theme/slot-svg'
import type { SlotSvgElement } from '../../modules/theme/types'
import { setThemeData } from './themeData'

// The render of the slots a theme fills with files (bogd3v/micelio#1028; ADR 0005, section 4, amendment of 2026-12-01)

const FIXTURE = join(process.cwd(), 'test/fixtures/declarative-slots')
const SVG = 'http://www.w3.org/2000/svg'
type Drawings = ThemeDrawings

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
  setThemeData({ id: 'declarative-slots', declarativeSlots: writeDrawings(declarativeSlots), ...changes })
}

/** An app of its own, on the Nuxt app the test runs in, for a server render and its hydration. */
function appOf(render: () => VNode): App {
  return Object.assign(createSSRApp({ render }), { $nuxt: useNuxtApp() })
}

/** Three illustrations, told apart by their viewBox. */
const THREE: Drawings = { ThemeIllustration: Object.fromEntries([1, 2, 3].map(n => [`slots/ThemeIllustration/${n}.svg`, treeOf(`<svg xmlns="${SVG}" viewBox="0 0 ${n} ${n}"><path d="M0 0"/></svg>`)])) }
/** A mark with a size of its own, which the caller's replaces. */
const MARK: Drawings = { ThemeMark: { 'slots/ThemeMark.svg': treeOf(`<svg xmlns="${SVG}" viewBox="0 0 40 20" width="400" height="200"><path d="M0 0"/></svg>`) } }
const SITE_NAME = 'Spore & <img src=x onerror=alert(1)>'

/** `appOf` with the test app's i18n, which `useSite` reads. */
function siteAppOf(render: () => VNode): App {
  const app = appOf(render)
  const { vueApp } = useNuxtApp()
  Object.assign(app._context.provides, vueApp._context.provides)
  return Object.assign(app, { __VUE_I18N_SYMBOL__: (vueApp as unknown as { __VUE_I18N_SYMBOL__: symbol }).__VUE_I18N_SYMBOL__ })
}

/** A render on the server, as elements. */
async function served(render: () => VNode): Promise<{ markup: string, root: HTMLElement }> {
  const markup = await renderToString(siteAppOf(render))
  const root = document.createElement('div')
  root.innerHTML = markup
  return { markup, root }
}

/** Answers `GET /api/site` with `name` and loads it, so a server render reads it too. */
async function nameSite(name: string): Promise<() => void> {
  const unregister = registerEndpoint('/api/site', () => ({ ...useAppConfig().site as object, name, modules: {}, socialLinks: [], author: {} }))
  clearNuxtData()
  await mountSuspended({ setup: () => (useSite(), () => h('i')) })
  await vi.waitFor(() => expect((useNuxtData('site-en').data.value as { name: string }).name).toBe(name))
  return unregister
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

  it('reads the drawings once for all the slots of a page', async () => {
    activate()
    const written = useThemeData().declarativeSlots
    const parse = vi.spyOn(JSON, 'parse')
    const reads = (text: string | undefined): number => parse.mock.calls.filter(([read]) => read === text).length
    for (const _view of ['first', 'second']) expect((await mountSuspended({ render: page })).findAll('[data-slot] > svg')).toHaveLength(6)
    expect(reads(written)).toBe(1)
    // Another theme is another object: its own string is read, and its drawing is the one shown
    activate({ ThemeHero: { 'slots/ThemeHero.svg': treeOf(`<svg xmlns="${SVG}" viewBox="0 0 7 7"/>`) } })
    const other = useThemeData().declarativeSlots
    expect((await mountSuspended(ThemeHero)).find('svg').attributes('viewBox')).toBe('0 0 7 7')
    expect([reads(written), reads(other)]).toEqual([1, 1])
  })

  it('leaves the parsed trees as they were after drawing a page', async () => {
    // Every slot, with ids, references and Windows line breaks: what the render rewrites on the way to the page
    const labelled = treeOf(`<svg xmlns="${SVG}" viewBox="0 0 10 10" aria-labelledby="name"><title id="name">One\r\ntwo</title><path d="M0 0\r\nL9 9"/></svg>`)
    activate({ ...DRAWINGS, ...THREE, ...MARK, ThemeDivider: { 'slots/ThemeDivider.svg': labelled } })
    // The object the slots read from, not its reactive proxy: the trees they draw
    const data = toRaw(useThemeData())
    const trees = readDrawings(data)!
    const before = structuredClone(trees)
    const render = (): VNode => h('div', [page(), h(ThemeMark as Component, { size: 30 }), h(ThemeIllustration as Component, { category: 'garden', color: 'var(--category-1)' })])
    expect((await mountSuspended({ render })).findAll('[data-slot] > svg')).toHaveLength(8)
    await renderToString(siteAppOf(render))
    expect(readDrawings(data)).toBe(trees)
    expect(trees).toStrictEqual(before)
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
    // The starter and the fixture `second` each ship a component for ThemeMark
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

  it('picks the illustration by the code points of the slug, the same on the server and on the client', async () => {
    activate(THREE)
    // software adds up to 875 and garden to 625; the last is one code point of two code units
    const picks: Array<[string, string]> = [['software', '3'], ['garden', '2'], ['linux', '3'], ['ac', '2'], ['ab', '1'], ['', '1']]
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const [category, index] of picks) {
      const render = (): VNode => h('main', [h(ThemeIllustration as Component, { category, color: 'var(--category-1)', size: 200 })])
      const { markup, root } = await served(render)
      const shown = (): string[] => [root.querySelector('[data-slot]')!.getAttribute('data-index')!, root.querySelector('svg')!.getAttribute('viewBox')!]
      expect(shown(), category).toEqual([index, `0 0 ${index} ${index}`])
      appOf(render).mount(root)
      expect(shown(), category).toEqual([index, `0 0 ${index} ${index}`])
      expect(markup).toContain(`data-index="${index}"`)
    }
    expect([...warn.mock.calls, ...error.mock.calls]).toEqual([])
    // 128512 modulo 7 is 6; the sum of its two code units, 112189, would give 0
    activate({ ThemeIllustration: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(n => [`slots/ThemeIllustration/${n}.svg`, treeOf(`<svg xmlns="${SVG}"/>`)])) })
    expect((await mountSuspended(ThemeIllustration, { props: { category: '\u{1F600}', color: 'var(--category-1)' } })).attributes('data-index')).toBe('7')
  })

  it('gives the illustration its category, its number, its size and its colour role', async () => {
    activate(THREE)
    const wrapper = await mountSuspended({ render: () => h('main', [h(ThemeIllustration as Component, { category: 'garden', color: 'var(--category-2)', size: 200, class: 'art' })]) })
    const root = wrapper.get('[data-slot="ThemeIllustration"]')
    const { style, ...attributes } = root.attributes()
    expect(attributes).toEqual({ 'class': 'art', 'data-slot': 'ThemeIllustration', 'data-category': 'garden', 'data-index': '2', 'aria-hidden': 'true' })
    expect(style).toContain('--myc-slot-size: 200px')
    expect(style).toContain('--myc-slot-color: var(--category-2)')
    expect(root.get('svg').attributes()).toMatchObject({ 'aria-hidden': 'true', 'focusable': 'false' })
    // The drawing alone: the site name is the mark's
    expect([...root.element.childNodes].map(node => node.nodeName)).toEqual(['svg'])
    // A list of drawings with no file renders the core default, which draws nothing
    activate({ ThemeIllustration: {} })
    expect((await mountSuspended(ThemeIllustration, { props: { category: 'garden', color: 'var(--category-2)' } })).find('[data-slot]').exists()).toBe(false)
  })

  it('renders the mark as symbol, name or both, hidden like the core default, with its size and context and the site name as escaped text', async () => {
    const unregister = await nameSite(SITE_NAME)
    const render = (): VNode => h('a', [h(ThemeMark as Component, { size: 30, context: 'header' })])
    try {
      for (const [mark, drawings, symbol, named] of [['symbol', MARK, true, false], ['name', MARK, false, true], ['name', {}, false, true], ['both', MARK, true, true]] as const) {
        activate(drawings, { mark })
        const { markup, root } = await served(render)
        const wrapper = root.querySelector<HTMLElement>('[data-slot="ThemeMark"]')!
        expect([wrapper.getAttribute('data-context'), wrapper.getAttribute('aria-hidden'), wrapper.style.getPropertyValue('--myc-slot-size')], mark).toEqual(['header', 'true', '30px'])
        expect([wrapper.hasAttribute('size'), wrapper.hasAttribute('context')], mark).toEqual([false, false])
        // The name is text of the page, beside the drawing and never in it
        expect(wrapper.textContent, mark).toBe(named ? SITE_NAME : '')
        expect(markup.includes('<img'), mark).toBe(false)
        expect(markup.includes('Spore &amp; &lt;img'), mark).toBe(named)
        const svg = wrapper.querySelector('svg')
        expect(svg !== null, mark).toBe(symbol)
        // As tall as the caller's size; the width follows the viewBox, not the file
        if (svg) expect([svg.getAttribute('height'), svg.getAttribute('width'), svg.getAttribute('aria-hidden'), svg.getAttribute('focusable')]).toEqual(['30', null, 'true', 'false'])
        const warn = vi.spyOn(console, 'warn')
        siteAppOf(render).mount(root)
        expect(warn).not.toHaveBeenCalled()
        expect(root.textContent, mark).toBe(named ? SITE_NAME : '')
      }
    } finally {
      unregister()
      clearNuxtData()
    }
  })

  it('renders the core default for a theme with neither a mark nor a drawing of it', async () => {
    const site = useAppConfig().site as { name: string }
    activate({})
    expect((await mountSuspended(ThemeMark, { props: { size: 30, context: 'header' } })).html({ raw: true })).toBe(`<span aria-hidden="true">${site.name}</span>`)
    // A symbol with no drawing to show falls back to it too
    for (const mark of ['symbol', 'both'] as const) {
      for (const drawings of [{}, { ThemeMark: {} }]) {
        activate(drawings, { mark })
        expect((await mountSuspended(ThemeMark)).html({ raw: true }), mark).toBe(`<span aria-hidden="true">${site.name}</span>`)
      }
    }
  })

  it('renders the symbol and the name for a theme with a drawing of the mark and no mark in theme.json', async () => {
    const site = useAppConfig().site as { name: string }
    activate(MARK)
    const wrapper = await mountSuspended(ThemeMark, { props: { size: 56, context: 'footer' } })
    expect(wrapper.attributes('data-slot')).toBe('ThemeMark')
    expect(wrapper.attributes('data-context')).toBe('footer')
    expect(wrapper.get('svg').attributes('height')).toBe('56')
    expect(wrapper.text()).toBe(site.name)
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
