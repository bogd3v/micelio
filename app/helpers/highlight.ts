// Server-only: highlight.js stays out of the client bundle (docs/performance.md). Its core with the languages below, no autodetection
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import diff from 'highlight.js/lib/languages/diff'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import ini from 'highlight.js/lib/languages/ini'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import markdown from 'highlight.js/lib/languages/markdown'
import python from 'highlight.js/lib/languages/python'
import shell from 'highlight.js/lib/languages/shell'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'
import sanitizeHtml from 'sanitize-html'
import { escapeHtml, splitCodeLines } from './code'

hljs.registerLanguage('bash', bash)
hljs.registerLanguage('shell', shell)
hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('json', json)
hljs.registerLanguage('yaml', yaml)
hljs.registerLanguage('xml', xml)
hljs.registerLanguage('css', css)
hljs.registerLanguage('python', python)
hljs.registerLanguage('sql', sql)
hljs.registerLanguage('diff', diff)
hljs.registerLanguage('dockerfile', dockerfile)
hljs.registerLanguage('ini', ini)
hljs.registerLanguage('markdown', markdown)

/**
 * The languages the server highlights, which `language` of a `shared.code` block enumerates.
 *
 * @remarks
 * Read from the highlighter itself (`hljs.listLanguages()`), so the enumeration of the response schema and of the OpenAPI document cannot drift from what the server can highlight. `micelio-cms` stores the same list in its `shared.code` component, and `micelio-plugin-core` in `CODE_LANGUAGES`.
 */
export const CODE_LANGUAGES = hljs.listLanguages() as [string, ...string[]]

// What highlight.js writes (a `span` with classes such as `hljs-title function_`) and nothing else
const sanitizeOptions: sanitizeHtml.IOptions = {
  allowedTags: ['span'],
  allowedAttributes: { span: ['class'] },
  allowedClasses: { span: ['hljs-*', '*_'] },
}

// The scopes of the highlighter that map onto the code roles of ADR 0005 (`code-keyword`, `code-string`, `code-number`, `code-function`, `code-muted`); `code-ink` is the text itself. A scope that is not here (`params`, `tag`, `punctuation` of a language that nests it…) leaves its text in the ink of the code
const ROLE_OF_SCOPE: Readonly<Record<string, string>> = {
  'keyword': 'keyword',
  'built_in': 'keyword',
  'literal': 'keyword',
  'selector-tag': 'keyword',
  'doctag': 'keyword',
  'string': 'string',
  'regexp': 'string',
  'addition': 'string',
  'symbol': 'string',
  'bullet': 'string',
  'code': 'string',
  'selector-attr': 'string',
  'selector-pseudo': 'string',
  'number': 'number',
  'variable': 'number',
  'template-variable': 'number',
  'selector-id': 'number',
  'selector-class': 'number',
  'title': 'function',
  'name': 'function',
  'attr': 'function',
  'attribute': 'function',
  'section': 'function',
  'type': 'function',
  'comment': 'muted',
  'quote': 'muted',
  'meta': 'muted',
  'deletion': 'muted',
  'formula': 'muted',
}

// A span with its classes, or with none: the span of an embedded language (`language-javascript`) loses its class to the sanitizer
const TOKEN = /<span(?: class=["]([^"]*)["])?>|<\/span>|\n/g

/** The role class of the classes a highlighter span carries (`hljs-title function_`), or null when its scope has none. */
function roleClass(classes: string): string | null {
  const scope = classes.split(' ')[0]!.replace(/^hljs-/, '')
  return Object.hasOwn(ROLE_OF_SCOPE, scope) ? `myc-code-${ROLE_OF_SCOPE[scope]}` : null
}

/**
 * Rewrites the HTML of the highlighter onto the role classes and cuts it into lines, closing the spans a line leaves open and opening them again on the next one.
 *
 * @remarks
 * A span whose scope has no role is dropped and its text stays; a span inside one that was dropped is kept.
 */
function toRoleLines(html: string): string[] {
  const lines: string[] = []
  // One entry for each span the highlighter has open: the role class it was written with, or null when it is not written
  const open: Array<string | null> = []
  const written = (): string[] => open.filter((role): role is string => role !== null)
  let line = ''
  let last = 0
  for (const match of html.matchAll(TOKEN)) {
    line += html.slice(last, match.index)
    last = match.index + match[0].length
    if (match[0] === '\n') {
      lines.push(line + '</span>'.repeat(written().length))
      line = written().map(role => `<span class="${role}">`).join('')
    } else if (match[0] === '</span>') {
      if (open.pop() !== null) line += match[0]
    } else {
      const role = roleClass(match[1] ?? '')
      open.push(role)
      if (role) line += `<span class="${role}">`
    }
  }
  lines.push(line + html.slice(last))
  return lines
}

/**
 * The HTML of each line of a block of code, highlighted as `language`.
 *
 * @remarks
 * The lines are those of `splitCodeLines()`: a `$ ` prompt is not part of the text, and the lines of the result pair with them one to one. A language the highlighter does not register, or none, gives the lines escaped and not highlighted. The highlighter's classes become the role classes of the code (`myc-code-keyword`, `myc-code-string`, `myc-code-number`, `myc-code-function`, `myc-code-muted`). A construct that spans lines (a comment, a string) is closed at the end of each line and opened again on the next. The highlighter's output is sanitized first: only `span` with its own `hljs-*` classes survives.
 *
 * @param code - The code as the CMS stores it.
 * @param language - The language of `code`; one of `CODE_LANGUAGES`, as stored.
 */
export function highlightCodeLines(code: string, language: string | null | undefined): string[] {
  const text = splitCodeLines(code).map(line => line.text).join('\n')
  if (!language || !CODE_LANGUAGES.includes(language)) return text.split('\n').map(escapeHtml)
  const { value } = hljs.highlight(text, { language, ignoreIllegals: true })
  return toRoleLines(sanitizeHtml(value, sanitizeOptions))
}
