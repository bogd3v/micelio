import { describe, expect, it, vi } from 'vitest'
import hljs from 'highlight.js/lib/core'
import { highlightLines, splitCodeLines } from '../app/helpers/code'
import { highlightCodeLines } from '../app/helpers/highlight'
import { createMarkdownRenderer, renderArticleBlocks } from '../app/helpers/markdown'
import { publicArticle } from '../server/lib/publicShapes'
import { parseReusableTarget, parseSection } from '../server/schemas/page'
import { ARTICLE_POPULATE, DRAFT_PAGE_POPULATE, PAGE_POPULATE, REUSABLE_BLOCK_POPULATE } from '../server/lib/constants'
import { pageSectionSchema } from '../app/schemas/pages'
import { strapiBlockSchema } from '../app/schemas/blocks'
import type { RawStrapiArticle, StrapiBlock } from '../app/interfaces'

const context = { render: (markdown: string): string => `<p>${markdown}</p>`, siteUrl: 'https://site.test/', mediaOrigins: [] }
const renderer = createMarkdownRenderer({ callout: tone => tone, cite: n => `Source ${n}` })

describe('highlightCodeLines', () => {
  it('gives the HTML of each line, with the code roles of the theme as classes', () => {
    expect(highlightCodeLines('const a = 1\nreturn "x"', 'javascript')).toEqual([
      '<span class="myc-code-keyword">const</span> a = <span class="myc-code-number">1</span>',
      '<span class="myc-code-keyword">return</span> <span class="myc-code-string">"x"</span>',
    ])
  })

  it('closes what a line leaves open and opens it again on the next, so every line is balanced', () => {
    const lines = highlightCodeLines('/* one\n two\n three */\nx', 'javascript')
    expect(lines).toEqual([
      '<span class="myc-code-muted">/* one</span>',
      '<span class="myc-code-muted"> two</span>',
      '<span class="myc-code-muted"> three */</span>',
      'x',
    ])
  })

  it('writes the scopes of the highlighter as role classes and leaves the text of a scope with no role in the ink', () => {
    const [line] = highlightCodeLines('<a href="x">t</a>', 'xml')
    expect(line).not.toContain('hljs')
    expect(line).toBe('&lt;<span class="myc-code-function">a</span> <span class="myc-code-function">href</span>=<span class="myc-code-string">"x"</span>&gt;t&lt;/<span class="myc-code-function">a</span>&gt;')
    // `title function_` is one scope for the theme: the function role
    expect(highlightCodeLines('function f() {}', 'javascript')[0]).toContain('<span class="myc-code-function">f</span>')
  })

  it('pairs with the lines of splitCodeLines: a prompt is not part of the text and one trailing newline is dropped', () => {
    const code = '$ npm run dev\n# a comment\n'
    expect(highlightCodeLines(code, 'bash')).toHaveLength(splitCodeLines(code).length)
    expect(highlightCodeLines(code, 'bash')[0]).toBe('npm run dev')
  })

  it('escapes the code and writes it as it is for no language, or one it does not register', () => {
    for (const language of [undefined, null, '', 'cobol', 'js', '__proto__', 'constructor']) {
      expect(highlightCodeLines('<b>&</b>\n  x', language), String(language)).toEqual(['&lt;b&gt;&amp;&lt;/b&gt;', '  x'])
    }
  })

  it('never lets markup of the code through, whatever the language', () => {
    const lines = highlightCodeLines('<script>alert(1)</script><img src=x onerror=alert(1)>', 'xml')
    expect(lines.join('')).not.toMatch(/<(script|img)/)
    expect(lines.join('').replace(/<\/?span[^>]*>/g, '')).toContain('&lt;')
  })

  it('keeps every line balanced when a language embeds another', () => {
    // highlight.js wraps the embedded language in a span of its own, with a class that is not one of its scopes
    expect(highlightCodeLines('<script>\n  const a = 1\n</script>', 'xml')).toEqual([
      '&lt;<span class="myc-code-function">script</span>&gt;',
      '  <span class="myc-code-keyword">const</span> a = <span class="myc-code-number">1</span>',
      '&lt;/<span class="myc-code-function">script</span>&gt;',
    ])
    for (const [code, language] of [['RUN echo "a\nb" \\\n  && ls', 'dockerfile'], ['$ echo "one\ntwo"', 'shell'], ['<b>\n</b>', 'markdown'], ['<style>\n/* a\nb */\n</style>', 'xml']] as const) {
      for (const line of highlightCodeLines(code, language)) {
        expect(line.match(/<span[ >]/g)?.length ?? 0, `${language}: ${line}`).toBe(line.match(/<\/span>/g)?.length ?? 0)
        expect(line, language).not.toContain('<span>')
      }
    }
  })

  it('sanitizes what the highlighter writes: only a span with its own classes survives', () => {
    const highlight = vi.spyOn(hljs, 'highlight').mockReturnValue({ value: '<img src="x" onerror="alert(1)"><span class="hljs-keyword" onclick="alert(1)" style="color:red">a</span><a href="javascript:alert(1)">b</a>' } as ReturnType<typeof hljs.highlight>)
    try {
      expect(highlightCodeLines('a', 'javascript')).toEqual(['<span class="myc-code-keyword">a</span>b'])
    } finally {
      highlight.mockRestore()
    }
  })

  it('keeps the indentation of the first line', () => {
    expect(highlightCodeLines('    indented', undefined)).toEqual(['    indented'])
  })
})

describe('highlightLines', () => {
  it('keeps whole numbers from 1, in the order saved and without repeats', () => {
    expect(highlightLines([3, 1, 3, 2])).toEqual([3, 1, 2])
  })

  it('drops what is not a line number, and anything that is not a list is nothing', () => {
    expect(highlightLines([0, -1, 1.5, '2', null, {}, 4])).toEqual([4])
    for (const value of [null, undefined, 4, '1,2', { 0: 1 }]) expect(highlightLines(value)).toBeUndefined()
  })
})

describe('the code block in an article', () => {
  const block = { id: 1, __component: 'shared.code', code: 'a: 1\nb: [\n]', language: 'yaml', filename: 'x.yml', highlight: [2, 'x', 2], caption: 'C' } as unknown as StrapiBlock

  it('gets its highlighted lines and a highlight reduced to line numbers on the server', () => {
    const [rendered] = renderArticleBlocks([block], [], renderer)
    expect(rendered).toMatchObject({ __component: 'shared.code', highlight: [2], lines: highlightCodeLines('a: 1\nb: [\n]', 'yaml') })
    expect((rendered as { lines: string[] }).lines).toHaveLength(3)
  })

  it('passes the answer of the route, with the fields of the block and no other', () => {
    const [rendered] = renderArticleBlocks([{ ...block, secret: 'x', width: 'wide' } as unknown as StrapiBlock], [], renderer)
    const [kept] = publicArticle({ blocks: [rendered] } as unknown as RawStrapiArticle).blocks!
    expect(kept).toEqual({ id: 1, __component: 'shared.code', code: 'a: 1\nb: [\n]', language: 'yaml', filename: 'x.yml', highlight: [2], caption: 'C', lines: (rendered as { lines: string[] }).lines, width: 'wide' })
    expect(strapiBlockSchema.safeParse(kept).success).toBe(true)
  })

  it('takes a block with nothing but its component', () => {
    const [rendered] = renderArticleBlocks([{ id: 2, __component: 'shared.code', code: null, language: null } as unknown as StrapiBlock], [], renderer)
    expect(rendered).toMatchObject({ lines: [''], highlight: null })
  })
})

describe('the code block in a page', () => {
  const raw = { __component: 'shared.code', blockId: 'b-1', code: '  $ x = 1', language: 'bash', filename: ' terminal ', highlight: [1, 1, 'a'], caption: null, width: 'wide', height: 's' }

  it('keeps its fields, the options it exposes and its highlighted lines, and the code as it was written', () => {
    const section = parseSection(raw, context)
    expect(section).toEqual({ __component: 'shared.code', blockId: 'b-1', code: '  $ x = 1', language: 'bash', filename: 'terminal', highlight: [1], width: 'wide', lines: highlightCodeLines('  $ x = 1', 'bash') })
    expect(pageSectionSchema.safeParse(section).success).toBe(true)
  })

  it('keeps a block that has nothing but its code, with no key for the other fields', () => {
    expect(parseSection({ __component: 'shared.code', code: 'x' }, context)).toEqual({ __component: 'shared.code', code: 'x', lines: ['x'] })
  })

  it('leaves the block out when it has no code', () => {
    for (const code of [undefined, null, '', '  \n ']) expect(parseSection({ ...raw, code }, context), String(code)).toBeNull()
  })

  it('drops a language the highlighter does not register, a bad highlight and an empty caption, each alone', () => {
    expect(parseSection({ ...raw, language: 'cobol', highlight: 'all', caption: '' }, context)).toEqual({ __component: 'shared.code', blockId: 'b-1', code: '  $ x = 1', filename: 'terminal', width: 'wide', lines: ['  $ x = 1'] })
  })

  it('drops an option value it does not offer', () => {
    expect((parseSection({ ...raw, width: 'huge' }, context) as { width?: string }).width).toBeUndefined()
  })
})

describe('the code block as a reusable block', () => {
  const raw = { id: 1, __component: 'shared.code', blockId: 'b-1', code: 'a: 1', language: 'yaml', width: 'wide' }

  it('is asked for in the reusable block\'s zone, parsed as a reference\'s block and accepted by the response schema', () => {
    expect(REUSABLE_BLOCK_POPULATE.blocks.on).toHaveProperty(['shared.code'], true)
    const block = parseReusableTarget({ blocks: [raw] }, context)
    expect(block).toEqual({ __component: 'shared.code', blockId: 'b-1', code: 'a: 1', language: 'yaml', width: 'wide', lines: highlightCodeLines('a: 1', 'yaml') })
    const reference = { __component: 'section.reusable', reusableBlock: { documentId: 'reusable-a' }, block }
    expect(pageSectionSchema.safeParse(reference).success).toBe(true)
  })
})

describe('the populates of the code block', () => {
  it('ask the CMS for it in a page, a page draft and an article: a fragment populate returns only what it names', () => {
    for (const on of [PAGE_POPULATE.sections.on, DRAFT_PAGE_POPULATE.sections.on, ARTICLE_POPULATE.blocks.on]) expect(on).toHaveProperty(['shared.code'], true)
  })
})
