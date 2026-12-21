import { describe, it, expect } from 'vitest'
import hljs from 'highlight.js/lib/core'
import { readFileSync } from 'node:fs'
import { copyableCode, renderCodeBlockHtml, splitCodeLines } from '~/helpers/code'
import { CODE_LANGUAGES, highlightCodeLines } from '~/helpers/highlight'
import { pageSectionSchema } from '~/schemas/pages'
import { strapiBlockSchema } from '~/schemas/blocks'
import { CODE_BLOCK_LINES, CODE_BLOCK_SAMPLE } from '../modules/theme/specimen/fixtures'
import { parseJson } from '../e2e/fixtures/json'

// The two schemas of docs/openapi.json that list the languages
interface OpenApiLanguages {
  components: { schemas: {
    CodeBlock: { properties: { language: { anyOf: [{ enum: string[] }] } } }
    CodeSection: { properties: { language: { enum: string[] } } }
  } }
}

describe('splitCodeLines', () => {
  it('detects prompt lines and drops the trailing newline', () => {
    expect(splitCodeLines('$ npm i\nok\n')).toEqual([
      { prompt: true, text: 'npm i' },
      { prompt: false, text: 'ok' },
    ])
  })

  it('does not treat a dollar without a space as a prompt', () => {
    expect(splitCodeLines('$HOME')).toEqual([{ prompt: false, text: '$HOME' }])
  })
})

describe('copyableCode', () => {
  it('joins lines without prompts', () => {
    expect(copyableCode(splitCodeLines('$ a\nb'))).toBe('a\nb')
  })
})

describe('renderCodeBlockHtml', () => {
  it('makes the block focusable so a scrolling one can be read by keyboard', () => {
    expect(renderCodeBlockHtml('x', 'js')).toContain('<pre tabindex="0">')
  })

  it('renders the design system markup with an inactive copy button', () => {
    const html = renderCodeBlockHtml('$ echo "<hola>"', 'bash')
    expect(html).toContain('<figure class="myc-code not-prose">')
    expect(html).toContain('<span class="myc-code-lang">bash</span>')
    expect(html).toContain('<button type="button" class="myc-code-copy" data-myc-copy hidden></button>')
    expect(html).toContain('<code class="language-bash"><span class="myc-prompt">$ </span>echo &quot;&lt;hola&gt;&quot;</code>')
  })

  it('strips unsafe characters from the language', () => {
    const html = renderCodeBlockHtml('x', 'js" onclick="x')
    expect(html).toContain('class="language-jsonclickx"')
    expect(html).not.toContain('onclick="')
  })

  it('omits the language label when there is none', () => {
    const html = renderCodeBlockHtml('x', '')
    expect(html).not.toContain('myc-code-lang')
    expect(html).toContain('<code>x</code>')
  })
})

// The languages the maintainer chose for the server's highlighter (bogd3v/micelio-cms#448), in the order `shared.code` of micelio-cms and `CODE_LANGUAGES` of micelio-plugin-core store them
const DECIDED = ['bash', 'shell', 'javascript', 'typescript', 'json', 'yaml', 'xml', 'css', 'python', 'sql', 'diff', 'dockerfile', 'ini', 'markdown']

describe('the languages of a code block', () => {
  const code = (language: string) => ({ id: 1, __component: 'shared.code', code: 'x', language })
  const accepted = (language: string) => ({
    article: strapiBlockSchema.safeParse(code(language)).success,
    page: pageSectionSchema.safeParse({ __component: 'shared.code', code: 'x', language, lines: ['x'] }).success,
  })

  it('the language enumeration matches the highlighter\'s languages', () => {
    // What the highlighter can highlight is what the enumeration lists, in the decided order
    expect(CODE_LANGUAGES).toEqual(hljs.listLanguages())
    expect(CODE_LANGUAGES).toEqual(DECIDED)
    // Each schema takes exactly those, and each one highlights
    for (const language of hljs.listLanguages()) {
      expect(accepted(language), language).toEqual({ article: true, page: true })
      expect(highlightCodeLines('x', language), language).toHaveLength(1)
    }
    expect(accepted('cobol')).toEqual({ article: false, page: false })
    // The OpenAPI document lists the same, in both places a block is described
    const schemas = parseJson<OpenApiLanguages>(readFileSync(new URL('../docs/openapi.json', import.meta.url), 'utf8')).components.schemas
    expect(schemas.CodeBlock.properties.language.anyOf[0].enum).toEqual(CODE_LANGUAGES)
    expect(schemas.CodeSection.properties.language.enum).toEqual(CODE_LANGUAGES)
  })

  it('the specimen\'s highlighted lines are what the highlighter writes', () => {
    expect(CODE_BLOCK_LINES).toEqual(highlightCodeLines(CODE_BLOCK_SAMPLE, 'typescript'))
  })
})
