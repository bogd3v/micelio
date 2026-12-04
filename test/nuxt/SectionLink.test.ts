import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import SectionLink from '~/components/section/SectionLink.vue'
import type { ButtonVariant, PageLink } from '~/interfaces'

const link = (extra: Partial<PageLink> = {}): PageLink => ({ label: 'Read the notes', url: '/blog', ...extra })

async function render(value: PageLink, props: { variant?: ButtonVariant, arrow?: boolean } = { variant: 'primary' }, route = '/'): Promise<HTMLAnchorElement> {
  const wrapper = await mountSuspended(SectionLink, { props: { link: value, ...props }, route })
  return wrapper.get('a').element as HTMLAnchorElement
}

const attributes = (element: Element): Record<string, string> => Object.fromEntries([...element.attributes].map(({ name, value }) => [name, value]))
/** What the link draws, in order: an icon by its symbol, the arrow and the text. */
const parts = (element: Element): string[] => [...element.childNodes].flatMap((node) => {
  if (node instanceof Element) return [node.querySelector('use')?.getAttribute('href') ?? node.textContent!.trim()]
  return node.nodeType === Node.TEXT_NODE && node.textContent!.trim() ? [node.textContent!.trim()] : []
})

describe('SectionLink', () => {
  it('a link without the new fields renders as before', async () => {
    const before = { class: 'myc-btn myc-btn-primary', href: '/blog' }
    // Absent, and as content saved by a CMS that has the fields sends them
    for (const value of [link(), link({ iconPosition: 'start', external: false, download: false })]) {
      const element = await render(value, { variant: 'primary', arrow: true })
      expect(attributes(element)).toEqual(before)
      expect(element.textContent).toBe('Read the notes→')
      expect([...element.children].map(child => child.className)).toEqual(['myc-btn-arrow'])
    }
    // `iconPosition` without an icon changes nothing: the label is the link
    expect(parts(await render(link({ iconPosition: 'only' }), { variant: 'primary', arrow: true }))).toEqual(['Read the notes', '→'])
    const plain = await render(link(), {})
    expect(attributes(plain)).toEqual({ href: '/blog' })
    expect(plain.textContent).toBe('Read the notes')
    // Another site keeps its `noopener` alone
    expect((await render(link({ url: 'https://example.com/' }))).getAttribute('rel')).toBe('noopener')
  })

  it('an external link has rel noopener noreferrer and no target', async () => {
    for (const props of [{ variant: 'secondary' as const }, {}]) {
      const element = await render(link({ url: 'https://example.com/', external: true }), props)
      expect(element.getAttribute('href')).toBe('https://example.com/')
      expect(element.getAttribute('rel')).toBe('noopener noreferrer')
      expect(element.hasAttribute('target')).toBe(false)
    }
  })

  it('never takes a target from content', async () => {
    const element = await render({ ...link({ url: 'https://example.com/', external: true }), target: '_blank' } as PageLink)
    expect(element.hasAttribute('target')).toBe(false)
  })

  it('draws the icon before the label, or after it in place of the arrow, hidden from the name', async () => {
    const start = await render(link({ icon: 'leaf' }), { variant: 'primary', arrow: true })
    expect(parts(start)).toEqual(['#myc-i-leaf', 'Read the notes', '→'])
    const end = await render(link({ icon: 'leaf', iconPosition: 'end' }), { variant: 'primary', arrow: true })
    expect(parts(end)).toEqual(['Read the notes', '#myc-i-leaf'])
    for (const element of [start, end]) expect(element.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')
    expect(parts(await render(link({ icon: 'leaf', iconPosition: 'end' }), {}))).toEqual(['Read the notes', '#myc-i-leaf'])
  })

  it('with iconPosition only the label is the accessible name', async () => {
    const element = await render(link({ icon: 'leaf', iconPosition: 'only' }), { variant: 'primary', arrow: true })
    expect(parts(element)).toEqual(['#myc-i-leaf'])
    expect(element.textContent!.trim()).toBe('')
    const icon = element.querySelector('svg')!
    expect(icon.getAttribute('role')).toBe('img')
    expect(icon.getAttribute('aria-label')).toBe('Read the notes')
    expect(icon.hasAttribute('aria-hidden')).toBe(false)
  })

  describe('a download', () => {
    it('sets the attribute with no file name and keeps the path of the file in every locale', async () => {
      const element = await render(link({ url: '/files/calendar.pdf', download: true }), { variant: 'primary' }, '/es')
      expect(attributes(element)).toEqual({ class: 'myc-btn myc-btn-primary', href: '/files/calendar.pdf', download: '' })
      expect((await render(link({ url: '/blog' }), { variant: 'primary' }, '/es')).getAttribute('href')).toBe('/es/blog')
    })

    it('leaves the click to the browser, not to the router', async () => {
      const prevented = (element: HTMLElement): boolean => !element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      // The router takes the click on an ordinary site path
      expect(prevented(await render(link()))).toBe(true)
      expect(prevented(await render(link({ url: '/files/calendar.pdf', download: true })))).toBe(false)
    })
  })
})
