import { describe, it, expect, vi, afterEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { createSSRApp, h } from 'vue'
import type { App } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { highlightCodeLines } from '~/helpers/highlight'
import MycCodeBlock from '~/components/myc/MycCodeBlock.vue'

// A server render of its own, with the i18n instance of the Nuxt app the test runs in
function withI18n(app: App): App {
  const host = useNuxtApp().vueApp as unknown as { __VUE_I18N_SYMBOL__: symbol, _context: { provides: Record<symbol, unknown> } }
  Object.assign(app, { __VUE_I18N_SYMBOL__: host.__VUE_I18N_SYMBOL__ })
  return app.provide(host.__VUE_I18N_SYMBOL__, host._context.provides[host.__VUE_I18N_SYMBOL__])
}

describe('MycCodeBlock', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('marks prompt lines and shows language and filename', async () => {
    const wrapper = await mountSuspended(MycCodeBlock, {
      props: { code: '$ ollama run llama3.2\n>>> hola\n', lang: 'bash', filename: 'terminal' },
    })
    expect(wrapper.get('.myc-code-lang').text()).toBe('bash')
    expect(wrapper.text()).toContain('terminal')
    expect(wrapper.findAll('.myc-prompt')).toHaveLength(1)
    expect(wrapper.get('code').text()).toBe('$ ollama run llama3.2\n>>> hola')
  })

  it('copies the code without prompts and confirms it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    const wrapper = await mountSuspended(MycCodeBlock, { props: { code: '$ npm install\n$ npm run dev' } })
    const button = wrapper.get('button.myc-code-copy')
    expect(button.text()).toBe('Copy')
    expect(button.attributes('aria-label')).toBe('Copy code')
    await button.trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('npm install\nnpm run dev')
    expect(button.text()).toBe('Copied ✓')
  })

  it('hides the copy button when disabled', async () => {
    const wrapper = await mountSuspended(MycCodeBlock, { props: { code: 'x', showCopy: false } })
    expect(wrapper.find('button').exists()).toBe(false)
  })

  const sample = '/**\n * A <b>slug</b>.\n */\nexport const x = 1'

  it('renders the filename, the caption and the highlighted lines on the server', async () => {
    const props = { code: sample, lang: 'typescript', filename: 'slug.ts', caption: 'Makes a slug.', highlight: [2, 4], lines: highlightCodeLines(sample, 'typescript') }
    // The server's render: what a visitor without JavaScript gets
    const html = await renderToString(withI18n(createSSRApp({ render: () => h(MycCodeBlock, props) })))
    expect(html).toContain('<span class="myc-code-filename">slug.ts</span>')
    expect(html).toContain('<figcaption class="myc-code-caption">Makes a slug.</figcaption>')
    expect(html).toContain('<span class="myc-code-keyword">export</span>')
    // A marked line, and only the ones asked for, with the text escaped
    expect([...html.matchAll(/<span class="myc-code-line"( data-highlighted)?>/g)].map(match => match[1] !== undefined)).toEqual([false, true, false, true])
    expect(html).toContain('A &lt;b&gt;slug&lt;/b&gt;.')
    expect(html).not.toContain('<b>slug</b>')
    // The copy button needs the browser: it is not in the server's markup
    expect(html).not.toContain('<button')

    // Hydrated, the text of the code is the code, line by line
    const wrapper = await mountSuspended(MycCodeBlock, { props })
    expect(wrapper.get('code').text()).toBe(sample)
    expect(wrapper.findAll('.myc-code-line[data-highlighted]').map(line => line.element.textContent)).toEqual([' * A <b>slug</b>.', 'export const x = 1'])
    expect(wrapper.attributes('data-line-numbers')).toBe('')
  })

  it('shows plain lines when the lines do not pair with the code, and no line numbers without a marked line', async () => {
    const wrapper = await mountSuspended(MycCodeBlock, { props: { code: 'a\nb', lines: ['<span class="myc-code-keyword">only one</span>'] } })
    expect(wrapper.find('.myc-code-keyword').exists()).toBe(false)
    expect(wrapper.get('code').text()).toBe('a\nb')
    expect(wrapper.attributes('data-line-numbers')).toBeUndefined()
    expect(wrapper.find('figcaption').exists()).toBe(false)
  })
})
