// Server-only: the Markdown renderer stays out of the client bundle (docs/performance.md).
import { withoutUndefined } from './site'
import { Marked } from 'marked'
import type { TokenizerAndRendererExtension, Tokens } from 'marked'
import sanitizeHtml from 'sanitize-html'
import { slugify } from './slugify'
import type { BlockCitations, CalloutTone, CitationIndex, StrapiBlock, StrapiReference } from '../interfaces'
import { escapeHtml, highlightLines, renderCodeBlockHtml } from './code'
import { highlightCodeLines } from './highlight'
import { tableCells } from './table'
import { calloutIcon, parseCalloutMarker, renderCalloutHtml } from './callout'
import { MERMAID_ELEMENT } from '../islands/constants'
import { renderMermaidBlockHtml } from './mermaid'
import { buildCitationIndex, citationBlockKey, CITATION_RULE, splitCitationGroup } from './citations'

interface MarkdownLabels {
  callout: (tone: CalloutTone) => string
  cite: (n: number) => string
}

/** Renders the Markdown of Strapi content to sanitized HTML; created by `createMarkdownRenderer()`. */
export interface MarkdownRenderer {
  /** Renders blocks of Markdown, with an `id` on every heading (unique in the text); an empty string gives an empty string, and a render error gives the escaped text. */
  renderMarkdown: (text: string, citations?: BlockCitations) => string
  /** Renders Markdown without block elements; the sanitizer keeps only links, emphasis, code and superscript. */
  renderInlineMarkdown: (text: string, citations?: BlockCitations) => string
}

const inlineSanitizeOptions: sanitizeHtml.IOptions = {
  allowedTags: ['a', 'strong', 'em', 'code', 'sup'],
  allowedAttributes: { a: ['href', 'title', 'target', 'rel', 'id', 'class', 'aria-label'] },
}

const sanitizeOptions: sanitizeHtml.IOptions = {
  allowedTags: [
    ...sanitizeHtml.defaults.allowedTags,
    'iframe',
    'img',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'button',
    'sup',
    MERMAID_ELEMENT,
  ],
  // `hidden` on the copy button is a boolean attribute: the script shows it when the browser can copy
  nonBooleanAttributes: sanitizeHtml.defaults.nonBooleanAttributes.filter(name => name !== 'hidden'),
  allowedAttributes: {
    ...sanitizeHtml.defaults.allowedAttributes,
    'a': ['href', 'title', 'target', 'rel', 'aria-label'],
    'iframe': ['src', 'width', 'height', 'frameborder', 'allowfullscreen', 'allow', 'title', 'referrerpolicy'],
    'img': ['src', 'alt', 'title', 'width', 'height', 'loading', 'decoding'],
    'code': ['class'],
    'pre': ['class', 'tabindex'],
    'button': ['type', 'class', 'data-myc-copy', 'hidden'],
    'aside': ['role'],
    '*': ['id', 'class'],
  },
  allowedIframeDomains: ['youtube.com', 'www.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com', 'vimeo.com', 'player.vimeo.com'],
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer' }),
    // A scrollable block must be reachable by keyboard (WCAG 2.1.1)
    pre: sanitizeHtml.simpleTransform('pre', { tabindex: '0' }),
  },
}

interface CitationState {
  citations?: BlockCitations
  emitted: Set<string>
  /** The heading ids of the body being rendered, so no two share one. */
  headingIds: Set<string>
}

/** The `id` of a heading: the slug of its text, `heading` when the text has none, and `-2`, `-3`… when the body already has it. */
function headingId(state: CitationState, text: string): string {
  const base = slugify(text) || 'heading'
  let id = base
  for (let suffix = 2; state.headingIds.has(id); suffix++) id = `${base}-${suffix}`
  state.headingIds.add(id)
  return id
}

interface CitationToken extends Tokens.Generic {
  keys: string[]
}

function createCitationExtension(state: CitationState, citeLabel: (n: number) => string): TokenizerAndRendererExtension {
  function renderCitation(key: string): string {
    const n = state.citations?.numbers[key]
    if (!n) return escapeHtml(`[@${key}]`)
    const anchored = state.citations?.anchored.includes(key) && !state.emitted.has(key)
    if (anchored) state.emitted.add(key)
    const id = anchored ? ` id="cite-${n}"` : ''
    return `<sup><a class="myc-cite"${id} href="#ref-${n}" aria-label="${escapeHtml(citeLabel(n))}">[${n}]</a></sup>`
  }

  return {
    name: 'citation',
    level: 'inline',
    start(src: string): number | undefined {
      const index = src.indexOf('[@')
      return index < 0 ? undefined : index
    },
    tokenizer(src: string): CitationToken | undefined {
      const match = CITATION_RULE.exec(src)
      if (!match) return undefined
      return { type: 'citation', raw: match[0], keys: splitCitationGroup(match[1]!) }
    },
    renderer(token: Tokens.Generic): string {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- marked hands a renderer the token of the tokenizer with its name, typed as any token
      return (token as CitationToken).keys.map(renderCitation).join('')
    },
  }
}

function buildMarked(
  calloutLabel: (tone: CalloutTone) => string,
  citeLabel: (n: number) => string,
  state: CitationState,
) {
  const marked = new Marked()
  marked.use({
    extensions: [createCitationExtension(state, citeLabel)],
    renderer: {
      heading(token: Tokens.Heading): string {
        const text = token.text
        return `<h${token.depth} id="${headingId(state, text)}">${text}</h${token.depth}>\n`
      },
      link(token: Tokens.Link): string {
        const href = token.href
        const title = token.title || ''
        const text = token.text
        const titleAttr = title ? ` title="${title}"` : ''
        const isExternal = href.startsWith('http://') || href.startsWith('https://')
        const attrs = isExternal
          ? ' target="_blank" rel="noopener noreferrer"'
          : ''
        return `<a href="${href}"${titleAttr}${attrs}>${text}</a>`
      },
      codespan(token: Tokens.Codespan): string {
        return `<code>${escapeHtml(token.text)}</code>`
      },
      code(token: Tokens.Code): string {
        if (token.lang === 'mermaid') return renderMermaidBlockHtml(token.text)
        return renderCodeBlockHtml(token.text, token.lang ?? '')
      },
      blockquote(token: Tokens.Blockquote): string {
        const callout = parseCalloutMarker(token.text)
        if (!callout) return `<blockquote>\n${this.parser.parse(token.tokens)}</blockquote>\n`
        const body = marked.parse(callout.body, { async: false })
        return renderCalloutHtml(callout.tone, callout.title ?? calloutLabel(callout.tone), body)
      },
    },
    gfm: true,
    breaks: true,
  })
  return marked
}

/**
 * Creates a Markdown renderer with its own `Marked` instance and citation state.
 *
 * @remarks
 * `labels.callout` gives the title of a callout that has none, and `labels.cite` the accessible label of a citation link. The renderer
 * is server-only (see the top of this file).
 */
export function createMarkdownRenderer(labels: MarkdownLabels): MarkdownRenderer {
  const state: CitationState = { emitted: new Set(), headingIds: new Set() }
  const scopedMarked = buildMarked(labels.callout, labels.cite, state)

  function withCitations<T>(citations: BlockCitations | undefined, render: () => T): T {
    delete state.citations
    Object.assign(state, withoutUndefined({ citations }))
    state.emitted = new Set()
    state.headingIds = new Set()
    try {
      return render()
    } finally {
      delete state.citations
    }
  }

  function renderMarkdown(text: string, citations?: BlockCitations): string {
    if (!text) return ''
    try {
      const html = withCitations(citations, () => scopedMarked.parse(text, { async: false }))
      return sanitizeHtml(html, sanitizeOptions)
    } catch {
      return escapeHtml(text)
    }
  }

  function renderInlineMarkdown(text: string, citations?: BlockCitations): string {
    if (!text) return ''
    try {
      const html = withCitations(citations, () => scopedMarked.parseInline(text, { async: false }))
      return sanitizeHtml(html, inlineSanitizeOptions)
    } catch {
      return escapeHtml(text)
    }
  }

  return { renderMarkdown, renderInlineMarkdown }
}

function blockCitations(index: CitationIndex | undefined, block: StrapiBlock): BlockCitations | undefined {
  if (!index) return undefined
  return { numbers: index.numbers, anchored: index.anchors[citationBlockKey(block)] ?? [] }
}

/**
 * The blocks with `html` added to their Markdown: rich text, quotes, callouts (with the `icon` of their kind when they have none), the items of the open-source guide and the tabs of a tabs block; the code blocks, with their highlighted `lines` and a `highlight` reduced to line numbers; and the table blocks, with the `cells` of each row as text.
 *
 * @remarks
 * Other blocks pass through unchanged, and the input array is not modified. Citations are numbered only when `index` is given, and never in a tab or a callout.
 * `null` or `undefined` gives an empty array.
 */
export function renderBlocks(blocks: StrapiBlock[] | null | undefined, renderer: MarkdownRenderer, index?: CitationIndex): StrapiBlock[] {
  return (blocks ?? []).map((block) => {
    switch (block.__component) {
      case 'shared.rich-text':
        return { ...block, html: renderer.renderMarkdown(block.body ?? '', blockCitations(index, block)) }
      case 'shared.quote':
        return { ...block, html: renderer.renderInlineMarkdown(block.body ?? '', blockCitations(index, block)) }
      case 'shared.code':
        return { ...block, highlight: highlightLines(block.highlight) ?? null, lines: highlightCodeLines(block.code ?? '', block.language) }
      case 'shared.table':
        return { ...block, rows: block.rows?.map(row => ({ ...row, cells: tableCells(row.cells) })) ?? null }
      case 'shared.tabs':
        return { ...block, items: block.items?.map(item => ({ ...item, html: renderer.renderMarkdown(item.body ?? '') })) ?? null }
      case 'shared.callout':
        return { ...block, icon: calloutIcon(block.kind ?? 'note', block.icon), html: renderer.renderMarkdown(block.body ?? '') }
      case 'about.open-source':
        return { ...block, ...withoutUndefined({ guide: block.guide?.map(item => ({ ...item, html: renderer.renderInlineMarkdown(item.text) })) }) }
      case 'about.contact':
      case 'about.principles':
      case 'about.profile':
      case 'about.projects':
      case 'about.statement':
      case 'about.topics':
      case 'section.gallery':
      case 'shared.media':
      case 'shared.playground':
      case 'shared.slider':
        break
    }
    // A block with nothing to render, or one of a component this version does not know
    return block
  })
}

/** Renders the blocks of an article, numbering its citations from `references`; see `renderBlocks()`. */
export function renderArticleBlocks(
  blocks: StrapiBlock[] | null | undefined,
  references: StrapiReference[] | null | undefined,
  renderer: MarkdownRenderer,
): StrapiBlock[] {
  return renderBlocks(blocks, renderer, buildCitationIndex(blocks, references))
}
