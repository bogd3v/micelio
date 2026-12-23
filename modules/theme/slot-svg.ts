import { isDeepStrictEqual } from 'node:util'
import { SLOT_NAMES } from './constants'
import type { SlotSvgElement } from './types'

// The SVG of a declarative slot (ADR 0005, section 4, amendment of 2026-12-01, points 2 and 7): an allowlist of elements and
// attributes and the parser that applies it, returning a validated tree or one failure that names the file, the line and the
// construct. `theme:check` and `theme:pack` run it, and so does every unpack: `registry/content.ts` reads a declarative file with this
// parser in place of `registry/svg.ts`, which checks every other `.svg` of a package with its own lists. `parseRuntime` holds the tree
// stored in an entry to the same parser (`isSlotSvgTree`) each time the entry loads, before a page renders it
// (`app/theme/drawing.ts`). The parser reads untrusted input: it expands no entity, reads no doctype, opens no file and makes no request,
// bounds the depth, the number of elements and the cost of references, and runs in time linear in the input (every value pattern is
// a single character class or a sequence without overlapping repetition, and every lookup by an untrusted name goes through a Map or
// a Set).

/**
 * The largest declarative slot file, in bytes.
 *
 * @remarks
 * Set from the drawings of `espora`, `cartel` and `gaceta` (micelio-themes, commit 70e747f) rendered as SVG: the largest is 2,472 bytes
 * (the compact hero of `gaceta`). The cap leaves room for a hand-indented file. Recorded in ADR 0005, section 4, point 7.
 */
export const MAX_SLOT_SVG_BYTES = 8 * 1024
/**
 * The most bytes all the declarative slot files of one theme may hold together.
 *
 * @remarks
 * The measured sets are 7,496 bytes (`espora`, 7 files), 7,848 (`cartel`, 8) and 6,948 (`gaceta`, 11). Recorded in ADR 0005,
 * section 4, point 7.
 */
export const MAX_SLOT_SVG_TOTAL_BYTES = 32 * 1024
/** The deepest nesting of elements in a file, the root included. */
export const MAX_SLOT_SVG_DEPTH = 32
/** The most elements in a file; also the most elements all of its references may point at together. */
export const MAX_SLOT_SVG_ELEMENTS = 2000
/**
 * The most all the references of a file may cost together.
 *
 * @remarks
 * A reference costs the elements of its target times the elements it applies to. The most expensive official drawing, the hero of
 * `cartel`, costs 26. Recorded in ADR 0005, section 4, point 7.
 */
export const MAX_SLOT_SVG_REFERENCE_COST = 10_000

/** The elements a declarative slot may hold: shapes, containers, definitions, gradients, clip paths, masks, patterns and the two labels. */
export const SLOT_SVG_ELEMENTS: ReadonlySet<string> = new Set([
  'svg', 'g', 'defs', 'symbol', 'use', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'linearGradient',
  'radialGradient', 'stop', 'clipPath', 'mask', 'pattern', 'title', 'desc',
])

/** The shape a value of an attribute must have. */
type ValueKind = 'length' | 'numbers' | 'dasharray' | 'path' | 'transform' | 'paint' | 'reference' | 'id' | 'fragment' | 'keyword' | 'classes' | 'namespace'

/** The attributes a declarative slot may hold (geometry, presentation, `id`, `class`, `viewBox`, `role`) and the shape of each value; `aria-*` is the one pattern beside them. */
export const SLOT_SVG_ATTRIBUTES: ReadonlyMap<string, ValueKind> = new Map<string, ValueKind>([
  ['xmlns', 'namespace'], ['id', 'id'], ['class', 'classes'], ['role', 'keyword'], ['viewBox', 'numbers'],
  ['preserveAspectRatio', 'keyword'], ['href', 'fragment'],
  ['x', 'length'], ['y', 'length'], ['width', 'length'], ['height', 'length'], ['cx', 'length'], ['cy', 'length'], ['r', 'length'],
  ['rx', 'length'], ['ry', 'length'], ['x1', 'length'], ['y1', 'length'], ['x2', 'length'], ['y2', 'length'], ['fx', 'length'],
  ['fy', 'length'], ['fr', 'length'], ['offset', 'length'], ['pathLength', 'length'], ['d', 'path'], ['points', 'numbers'],
  ['transform', 'transform'], ['gradientTransform', 'transform'], ['patternTransform', 'transform'], ['gradientUnits', 'keyword'],
  ['patternUnits', 'keyword'], ['patternContentUnits', 'keyword'], ['clipPathUnits', 'keyword'], ['maskUnits', 'keyword'],
  ['maskContentUnits', 'keyword'], ['spreadMethod', 'keyword'],
  ['fill', 'paint'], ['stroke', 'paint'], ['stop-color', 'paint'], ['color', 'paint'], ['opacity', 'length'], ['fill-opacity', 'length'],
  ['stroke-opacity', 'length'], ['stop-opacity', 'length'], ['stroke-width', 'length'], ['stroke-miterlimit', 'length'],
  ['stroke-dashoffset', 'length'], ['stroke-dasharray', 'dasharray'], ['stroke-linecap', 'keyword'], ['stroke-linejoin', 'keyword'],
  ['fill-rule', 'keyword'], ['clip-rule', 'keyword'], ['paint-order', 'keyword'], ['vector-effect', 'keyword'],
  ['shape-rendering', 'keyword'], ['visibility', 'keyword'], ['display', 'keyword'], ['clip-path', 'reference'], ['mask', 'reference'],
])

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'
/** `aria-*`: lowercase letters after the prefix, any text without markup as the value. */
const ARIA = /^aria-[a-z]+$/
/** The two elements whose text is kept; text anywhere else is refused (a slot carries no words, ADR 0005, point 2). */
const TEXT_ELEMENTS = new Set(['title', 'desc'])
/** The one element `href` may appear on. */
const HREF_ELEMENT = 'use'

const NAME = /^[A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?$/
const NAME_START = /[A-Za-z_:]/
const NAME_CHAR = /[\w.:-]/
const SPACES = new Set([' ', '\t', '\n', '\r'])
const XML_DECLARATION = /^<\?xml version="1\.[01]"(?: encoding="[Uu][Tt][Ff]-8")?(?: standalone="(?:yes|no)")?[ \t\n\r]*\?>/
const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
const LENGTH = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?(?:px|em|ex|rem|pt|pc|mm|cm|in|%)?$/
const PATH = /^[MmZzLlHhVvCcSsQqTtAa0-9eE.,+\- \t\n\r]*$/
const ID = /^[A-Za-z_][\w.-]{0,127}$/
const FRAGMENT = /^#([A-Za-z_][\w.-]{0,127})$/
const LOCAL_URL = /^url\(#([A-Za-z_][\w.-]{0,127})\)$/
const KEYWORD = /^[A-Za-z][A-Za-z0-9 -]{0,63}$/
const CLASSES = /^[A-Za-z_-][\w -]{0,255}$/
const HEX = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/
const COLOR_FUNCTION = /^(?:rgba?|hsla?)\([0-9.,% \t]+\)$/
const COLOR_NAME = /^[a-zA-Z]{3,20}$/
const TRANSFORMS = new Set(['matrix', 'translate', 'scale', 'rotate', 'skewX', 'skewY'])

/** Why a file was refused: the file, the line (from 1) and the construct, and one line of English that names all three. */
export interface SlotSvgFailure {
  file: string
  line: number
  /** What was refused, as `<script>`, `onload`, `href`, `url()`, `doctype`, `size`… */
  construct: string
  /** `<file>:<line>: <reason>`, one line, without the file's content beyond the construct's name. */
  message: string
}

/** The result of `parseSlotSvg`. */
export type SlotSvgResult = { ok: true, tree: SlotSvgElement } | { ok: false, failure: SlotSvgFailure }

/** Thrown inside the parser and turned into a failure; never leaves this module. */
class Refusal extends Error {
  readonly at: number
  readonly construct: string

  constructor(at: number, construct: string, reason: string) {
    super(reason)
    this.at = at
    this.construct = construct
  }
}

/** A name for a message: the name when it is a plain one of at most 64 characters, so no content of the file reaches the message. */
function shown(name: string): string {
  return name.length <= 64 && NAME.test(name) ? name : 'a name that is not a plain name'
}

function trimXml(value: string): string {
  let start = 0
  let end = value.length
  while (start < end && SPACES.has(value[start] ?? '')) start += 1
  while (end > start && SPACES.has(value[end - 1] ?? '')) end -= 1
  return value.slice(start, end)
}

/** The parts of a list of numbers, split on spaces and commas without a regex over the whole value. */
function parts(value: string): string[] {
  const found: string[] = []
  let current = ''
  for (const char of value) {
    if (SPACES.has(char) || char === ',') {
      if (current) found.push(current)
      current = ''
    } else current += char
  }
  if (current) found.push(current)
  return found
}

/** A `transform` list: the six SVG functions, each with numbers, read by scanning. */
function isTransform(value: string): boolean {
  let at = 0
  let count = 0
  for (;;) {
    while (at < value.length && (SPACES.has(value[at] ?? '') || value[at] === ',')) at += 1
    if (at >= value.length) return count > 0
    const open = value.indexOf('(', at)
    const close = open < 0 ? -1 : value.indexOf(')', open)
    if (close < 0 || !TRANSFORMS.has(trimXml(value.slice(at, open)))) return false
    const numbers = parts(value.slice(open + 1, close))
    if (numbers.length === 0 || !numbers.every(number => NUMBER.test(number))) return false
    at = close + 1
    count += 1
  }
}

function isPaint(value: string): boolean {
  return value === 'none' || value === 'currentColor' || value === 'transparent' || HEX.test(value) || COLOR_FUNCTION.test(value)
    || COLOR_NAME.test(value) || LOCAL_URL.test(value)
}

/** Whether a value has the shape its kind asks for; `url()` and `href` are checked for leaving the file before this. */
function validValue(kind: ValueKind, value: string): boolean {
  switch (kind) {
    case 'length': return LENGTH.test(value)
    case 'numbers': return parts(value).every(number => NUMBER.test(number))
    case 'dasharray': return value === 'none' || parts(value).every(number => LENGTH.test(number))
    case 'path': return PATH.test(value)
    case 'transform': return isTransform(value)
    case 'paint': return isPaint(value)
    case 'reference': return value === 'none' || LOCAL_URL.test(value)
    case 'id': return ID.test(value)
    case 'fragment': return FRAGMENT.test(value)
    case 'keyword': return KEYWORD.test(value)
    case 'classes': return CLASSES.test(value)
    case 'namespace': return value === SVG_NAMESPACE
    default: return false
  }
}

/** A reference to an `id` of the file, from `href` or `url(#…)`. */
interface Reference {
  id: string
  /** Where it is written, for the line of a failure. */
  at: number
  /** Whether it is the `href` of a `use`, which draws its target in place. */
  draws: boolean
}

/** What is known of an element once it is read, for the references. */
interface Read {
  /** Elements in its subtree, itself included. */
  size: number
  /** Whether its subtree, itself included, carries a reference. */
  refers: boolean
  /** The references written on the element itself. */
  own: Reference[]
  /** Whether an element above it carries a reference, whose paint it inherits. */
  under: boolean
}

/**
 * Checks the attributes of one element and returns them with the references they make.
 *
 * @param root - Whether the element is the root `svg`, the only one that may declare `xmlns`.
 */
function checkAttributes(element: string, attributes: Array<[string, string, number]>, root: boolean): { values: Record<string, string>, references: Reference[] } {
  const values: Record<string, string> = {}
  const references: Reference[] = []
  for (const [name, value, at] of attributes) {
    const kind = SLOT_SVG_ATTRIBUTES.get(name)
    if (!kind && !ARIA.test(name)) throw new Refusal(at, name, `the attribute ${shown(name)} is not on the list of a declarative slot`)
    if (Object.hasOwn(values, name)) throw new Refusal(at, name, `the attribute ${name} is repeated, so the file is not well-formed`)
    if (kind === 'namespace' && !root) throw new Refusal(at, name, 'the attribute xmlns is accepted on the root <svg> only')
    if (kind === 'fragment') {
      if (element !== HREF_ELEMENT) throw new Refusal(at, name, `the attribute href is accepted on <${HREF_ELEMENT}> only`)
      if (!FRAGMENT.test(value)) throw new Refusal(at, 'href', 'the attribute href points outside the file; only #id of the same file is accepted')
      references.push({ id: value.slice(1), at, draws: true })
    } else if ((kind === 'paint' || kind === 'reference') && value.includes('url(')) {
      const local = LOCAL_URL.exec(value)?.[1]
      if (local === undefined) throw new Refusal(at, 'url()', `the attribute ${name} has a url() that points outside the file; only url(#id) of the same file is accepted`)
      references.push({ id: local, at, draws: false })
    }
    if (kind && !validValue(kind, value)) throw new Refusal(at, name, `the attribute ${name} has a value that is not accepted`)
    values[name] = value
  }
  return { values, references }
}

/** Reads the attributes of a tag from `start` to its `>`: double or single quoted values, no markup or entity inside them. */
function readTag(source: string, start: number): { attributes: Array<[string, string, number]>, end: number, selfClosing: boolean } {
  const attributes: Array<[string, string, number]> = []
  let at = start
  for (;;) {
    const before = at
    while (SPACES.has(source[at] ?? '')) at += 1
    if (source[at] === '>') return { attributes, end: at + 1, selfClosing: false }
    if (source.startsWith('/>', at)) return { attributes, end: at + 2, selfClosing: true }
    if (at >= source.length) throw new Refusal(start, 'tag', 'a tag is not closed, so the file is not well-formed')
    if (at === before) throw new Refusal(at, 'tag', 'an attribute is not separated by a space, so the file is not well-formed')
    const nameStart = at
    if (!NAME_START.test(source[at] ?? '')) throw new Refusal(at, 'tag', 'a tag holds something that is not an attribute, so the file is not well-formed')
    while (at < source.length && NAME_CHAR.test(source[at] ?? '')) at += 1
    const name = source.slice(nameStart, at)
    while (SPACES.has(source[at] ?? '')) at += 1
    if (source[at] !== '=') throw new Refusal(nameStart, shown(name), `the attribute ${shown(name)} has no value, so the file is not well-formed`)
    at += 1
    while (SPACES.has(source[at] ?? '')) at += 1
    const quote = source[at]
    if (quote !== '"' && quote !== '\'') throw new Refusal(nameStart, shown(name), `the attribute ${shown(name)} has a value without quotes, so the file is not well-formed`)
    const close = source.indexOf(quote, at + 1)
    if (close < 0) throw new Refusal(nameStart, shown(name), `the attribute ${shown(name)} has a value that is not closed, so the file is not well-formed`)
    const value = source.slice(at + 1, close)
    if (value.includes('<')) throw new Refusal(nameStart, shown(name), `the attribute ${shown(name)} has < in its value, so the file is not well-formed`)
    if (value.includes('&')) throw new Refusal(nameStart, 'entity', `the attribute ${shown(name)} has an entity or character reference, which a declarative slot does not expand`)
    attributes.push([name, value, nameStart])
    at = close + 1
  }
}

/** Refuses markup that starts with `<!` or `<?`: a doctype, an entity declaration, CDATA, a processing instruction; a comment is skipped. */
function readSpecial(source: string, open: number): number {
  if (source.startsWith('<!--', open)) {
    const end = source.indexOf('-->', open + 4)
    if (end < 0) throw new Refusal(open, 'comment', 'a comment is not closed, so the file is not well-formed')
    if (source.slice(open + 4, end).includes('--') || source[end - 1] === '-') throw new Refusal(open, 'comment', 'a comment holds --, so the file is not well-formed')
    return end + 3
  }
  if (source.startsWith('<!DOCTYPE', open)) {
    const subset = source.indexOf('[', open)
    const first = source.indexOf('>', open)
    const end = subset >= 0 && (first < 0 || subset < first) ? source.indexOf(']', subset) : first
    const entity = source.indexOf('<!ENTITY', open)
    if (entity >= 0 && (end < 0 || entity < end)) throw new Refusal(entity, 'entity declaration', 'an entity declaration is not accepted in a declarative slot')
    throw new Refusal(open, 'doctype', 'a doctype is not accepted in a declarative slot')
  }
  if (source.startsWith('<!ENTITY', open)) throw new Refusal(open, 'entity declaration', 'an entity declaration is not accepted in a declarative slot')
  if (source.startsWith('<![CDATA[', open)) throw new Refusal(open, 'CDATA', 'a CDATA section is not accepted in a declarative slot')
  if (source[open + 1] === '?') throw new Refusal(open, 'processing instruction', 'a processing instruction is not accepted in a declarative slot')
  throw new Refusal(open, 'markup', 'a declaration is not accepted in a declarative slot')
}

/**
 * Bounds the references once the whole file is read.
 *
 * @remarks
 * Each points at an `id` of the file, at an element that holds no reference in its subtree and sits under none that carries one: a
 * target inherits the paint of the elements above it, so without the second half a pattern could be painted with another one. So
 * there is no chain and no cycle, and a target costs its own elements only. All the targets add up to at most
 * `MAX_SLOT_SVG_ELEMENTS` elements, and the costs to at most `MAX_SLOT_SVG_REFERENCE_COST`: a reference costs the elements of its
 * target times the elements of the subtree it is written on. A `use` counts the elements it draws in that subtree, its own and those
 * above it, because they inherit the paint too; its own `href` draws the target once, so it is not charged for them.
 *
 * @param read - The elements in document order, so the subtree of element `i` is the `size` elements from `i`.
 */
function checkReferences(ids: Map<string, number>, read: Read[]): void {
  let expansion = 0
  /** At `i`, the elements that the `use` elements before element `i` draw. */
  const drawn = [0]
  for (const { own } of read) {
    let draws = 0
    for (const reference of own) {
      const { size } = targetOf(reference, ids, read)
      expansion += size
      if (reference.draws) draws += size
    }
    drawn.push((drawn.at(-1) ?? 0) + draws)
  }
  if (expansion > MAX_SLOT_SVG_ELEMENTS) throw new Refusal(0, 'reference', `the references point at more than ${MAX_SLOT_SVG_ELEMENTS} elements in all`)
  let cost = 0
  for (const [i, { own, size }] of read.entries()) {
    const painted = size + (drawn[i + size] ?? 0) - (drawn[i] ?? 0)
    for (const reference of own) {
      cost += targetOf(reference, ids, read).size * (reference.draws ? size : painted)
      if (cost > MAX_SLOT_SVG_REFERENCE_COST) throw new Refusal(reference.at, 'reference', `the references cost more than ${MAX_SLOT_SVG_REFERENCE_COST} elements in all (the elements of each target times the elements it applies to)`)
    }
  }
}

/** The element a reference points at; refuses one that is not in the file, that holds a reference or that sits under one. */
function targetOf({ id, at }: Reference, ids: Map<string, number>, read: Read[]): Read {
  const target = ids.get(id)
  const found = target === undefined ? undefined : read[target]
  if (!found) throw new Refusal(at, 'reference', `a reference points at #${shown(id)}, which is not an id of the file`)
  if (found.refers) throw new Refusal(at, 'reference', `a reference points at #${shown(id)}, whose element holds a reference itself`)
  if (found.under) throw new Refusal(at, 'reference', `a reference points at #${shown(id)}, which sits under an element that carries a reference`)
  return found
}

/** Parses a decoded file into a tree; throws a `Refusal` at the first construct it does not accept. */
function parse(source: string): SlotSvgElement {
  for (let at = 0; at < source.length; at += 1) {
    const code = source.charCodeAt(at)
    if ((code < 0x20 && !SPACES.has(source[at] ?? '')) || (code >= 0x7F && code <= 0x9F) || code === 0xFFFE || code === 0xFFFF) {
      throw new Refusal(at, 'control character', 'a control character is not accepted, so the file is not well-formed')
    }
  }
  const stack: Array<{ element: SlotSvgElement, read: Read, at: number }> = []
  const read: Read[] = []
  const ids = new Map<string, number>()
  let root: SlotSvgElement | undefined
  let at = XML_DECLARATION.exec(source)?.[0].length ?? 0

  while (at < source.length) {
    const open = source.indexOf('<', at)
    const text = source.slice(at, open < 0 ? source.length : open)
    const parent = stack.at(-1)
    if (text.includes('&')) throw new Refusal(at + text.indexOf('&'), 'entity', 'an entity or character reference is not expanded in a declarative slot')
    if (trimXml(text) !== '') {
      if (!parent) throw new Refusal(at, 'text', 'text outside the root <svg>, so the file is not well-formed')
      if (!TEXT_ELEMENTS.has(parent.element.name)) throw new Refusal(at, 'text', `text inside <${parent.element.name}>; only <title> and <desc> hold text`)
      parent.element.children.push(text)
    }
    if (open < 0) break
    if (source[open + 1] === '!' || source[open + 1] === '?') {
      at = readSpecial(source, open)
      continue
    }
    if (source[open + 1] === '/') {
      const end = source.indexOf('>', open)
      if (end < 0 || !parent || trimXml(source.slice(open + 2, end)) !== parent.element.name) throw new Refusal(open, 'closing tag', 'a closing tag does not match its element, so the file is not well-formed')
      stack.pop()
      const above = stack.at(-1)
      if (above) {
        above.read.size += parent.read.size
        above.read.refers ||= parent.read.refers
      }
      at = end + 1
      continue
    }
    let nameEnd = open + 1
    while (nameEnd < source.length && NAME_CHAR.test(source[nameEnd] ?? '')) nameEnd += 1
    const name = source.slice(open + 1, nameEnd)
    if (name === '') throw new Refusal(open, 'tag', 'a < does not open a tag, so the file is not well-formed')
    if (!SLOT_SVG_ELEMENTS.has(name)) throw new Refusal(open, `<${shown(name)}>`, `the element <${shown(name)}> is not on the list of a declarative slot`)
    if ((name === 'svg') !== (stack.length === 0) || (!parent && root)) throw new Refusal(open, `<${name}>`, 'the file must have one root <svg> and no other <svg>')
    if (parent && TEXT_ELEMENTS.has(parent.element.name)) throw new Refusal(open, `<${name}>`, `<${parent.element.name}> holds text only, not <${name}>`)
    if (read.length >= MAX_SLOT_SVG_ELEMENTS) throw new Refusal(open, 'elements', `the file has more than ${MAX_SLOT_SVG_ELEMENTS} elements`)
    if (stack.length >= MAX_SLOT_SVG_DEPTH) throw new Refusal(open, 'depth', `the file nests elements deeper than ${MAX_SLOT_SVG_DEPTH}`)
    const tag = readTag(source, nameEnd)
    const { values, references: found } = checkAttributes(name, tag.attributes, stack.length === 0)
    const element: SlotSvgElement = { name, attributes: values, children: [] }
    const own: Read = { size: 1, refers: found.length > 0, own: found, under: parent !== undefined && (parent.read.under || parent.read.own.length > 0) }
    const id = values.id
    if (id !== undefined) {
      if (ids.has(id)) throw new Refusal(open, 'id', `the id ${id} is repeated`)
      ids.set(id, read.length)
    }
    read.push(own)
    if (parent) parent.element.children.push(element)
    else root = element
    if (!tag.selfClosing) stack.push({ element, read: own, at: open })
    else if (parent) {
      parent.read.size += 1
      parent.read.refers ||= own.refers
    }
    at = tag.end
  }
  if (stack.length > 0 || !root) throw new Refusal(stack.at(-1)?.at ?? 0, 'root', 'the root <svg> is missing or not closed, so the file is not well-formed')
  checkReferences(ids, read)
  return root
}

/** The line (from 1) of an index of the source. */
function lineOf(source: string, at: number): number {
  let line = 1
  for (let i = source.indexOf('\n'); i >= 0 && i < at; i = source.indexOf('\n', i + 1)) line += 1
  return line
}

function failure(file: string, line: number, construct: string, reason: string): SlotSvgResult {
  return { ok: false, failure: { file, line, construct, message: `${file}:${line}: ${reason}` } }
}

/**
 * Parses one declarative slot file against the allowlist and returns its tree, or the first construct it refuses.
 *
 * @remarks
 * What is not named fails: there is no mode that removes a construct and continues. Refused, among the rest: `script`, `style`,
 * `foreignObject`, `image`, `a`, `text`, SMIL elements, every `on*` attribute, `href` (accepted on `use` only, as `#id`) and `url()`
 * that point outside the file or at an id it does not have, an entity or character reference, an entity declaration, a doctype,
 * CDATA, a processing instruction (an XML declaration at the very start is accepted), a file over `MAX_SLOT_SVG_BYTES`, one that is
 * not strict UTF-8 or not well-formed. Nesting is bounded by `MAX_SLOT_SVG_DEPTH`, elements by `MAX_SLOT_SVG_ELEMENTS` and what the
 * references cost by `MAX_SLOT_SVG_REFERENCE_COST`.
 *
 * @param data - The file's bytes.
 * @param file - The path the failure names, as `slots/ThemeHero.svg`.
 */
export function parseSlotSvg(data: Uint8Array, file: string): SlotSvgResult {
  if (data.length > MAX_SLOT_SVG_BYTES) return failure(file, 1, 'size', `the file is ${data.length} bytes; the cap of a declarative slot file is ${MAX_SLOT_SVG_BYTES}`)
  let source: string
  try {
    source = new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    return failure(file, 1, 'encoding', 'the file is not UTF-8 text, so it is not well-formed')
  }
  try {
    return { ok: true, tree: parse(source) }
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    return failure(file, lineOf(source, error.at), error.construct, error.message)
  }
}

/**
 * The SVG source of a tree: no space or byte more than the file it came from had, so the size cap holds it too.
 *
 * @param tree - A tree `parseSlotSvg` returned, or one that `isSlotSvgTree` accepts: the text and the values are written as they are.
 */
export function sourceOf({ name, attributes, children }: SlotSvgElement): string {
  // A value the parser read holds one of the two quotes at most
  const values = Object.entries(attributes).map(([key, value]) => (value.includes('"') ? ` ${key}='${value}'` : ` ${key}="${value}"`)).join('')
  if (children.length === 0) return `<${name}${values}/>`
  // Two texts in a row were split by a comment, which the tree does not keep
  const inner = children.map((child, i) => (typeof child !== 'string' ? sourceOf(child) : typeof children[i - 1] === 'string' ? `<!-- -->${child}` : child)).join('')
  return `<${name}${values}>${inner}</${name}>`
}

/**
 * Whether a tree is one `parseSlotSvg` returns: every element, attribute, value and reference is on the lists, within the limits.
 *
 * @remarks
 * The tree is written as a file and parsed again, so a stored tree is held to the parser itself and not to a second set of rules; a
 * name or a value that would read as other markup gives another tree, which is refused.
 *
 * @param tree - A tree with the shape of `SlotSvgElement`, nested `MAX_SLOT_SVG_DEPTH` deep at most: `parseRuntime` checks both first.
 */
export function isSlotSvgTree(tree: SlotSvgElement): boolean {
  const result = parseSlotSvg(new TextEncoder().encode(sourceOf(tree)), '')
  return result.ok && isDeepStrictEqual(result.tree, tree)
}

/** `slots/<Name>.svg` for every slot but `ThemeIllustration`, which is a folder. */
const SINGLE_FILE_SLOTS: ReadonlySet<string> = new Set(SLOT_NAMES.filter(name => name !== 'ThemeIllustration'))
const SLOT_SVG_PATH = /^slots\/([A-Za-z]+)\.svg$/
const COMPACT_HERO_PATH = 'slots/ThemeHero.compact.svg'
const ILLUSTRATION_PATH = /^slots\/ThemeIllustration\/([1-9]\d{0,2})\.svg$/
const ILLUSTRATION_FOLDER = 'slots/ThemeIllustration/'
const SUPPORT_ART_PATH = 'slots/ThemeSupportArt.svg'
/**
 * The `viewBox` of `ThemeSupportArt.svg`: the core nests it in the cup of `BuyMeACoffee.vue` at the cup's 120 by 100 grid, so the
 * file is drawn on that grid (ADR 0005, section 4, amendment of 2026-12-01, "What the core puts around a declarative slot").
 */
const SUPPORT_ART_VIEW_BOX = [0, 0, 120, 100]

/** The problem of a parsed `ThemeSupportArt.svg` whose root `viewBox` is missing or is not `0 0 120 100`, with the line of the root. */
function supportArtProblem(tree: SlotSvgElement, data: Uint8Array): string | undefined {
  const box = parts(tree.attributes.viewBox ?? '').map(Number)
  if (box.length === SUPPORT_ART_VIEW_BOX.length && box.every((value, i) => value === SUPPORT_ART_VIEW_BOX[i])) return undefined
  const source = new TextDecoder().decode(data)
  return `${SUPPORT_ART_PATH}:${lineOf(source, source.indexOf('<svg'))}: the viewBox of the root <svg> must be "${SUPPORT_ART_VIEW_BOX.join(' ')}", the grid of the cup it is drawn in`
}

/**
 * The slot a path of a package fills declaratively, or `undefined` when it is not a declarative slot file.
 *
 * @remarks
 * The files of ADR 0005, section 4 (amendment of 2026-12-01): `slots/<Name>.svg` for a slot of `SLOT_NAMES` other than
 * `ThemeIllustration`, `slots/ThemeHero.compact.svg`, and `slots/ThemeIllustration/<n>.svg` with `n` from 1 and no leading zero.
 */
export function declarativeSlotOf(path: string): string | undefined {
  if (path === COMPACT_HERO_PATH) return 'ThemeHero'
  if (ILLUSTRATION_PATH.test(path)) return 'ThemeIllustration'
  const name = SLOT_SVG_PATH.exec(path)?.[1]
  return name !== undefined && SINGLE_FILE_SLOTS.has(name) ? name : undefined
}

/**
 * Every problem of the declarative slots of a theme, one line each, from the files under `slots/`.
 *
 * @remarks
 * Refuses an `.svg` (or any file under `slots/ThemeIllustration/`) that is not a declarative slot file, so a name outside
 * `SLOT_NAMES` fails; a slot that has a component (`slots/<Name>.vue`) and declarative files; illustrations numbered with a gap;
 * every file `parseSlotSvg` refuses; a `ThemeSupportArt.svg` whose `viewBox` is not `0 0 120 100`; and a set over
 * `MAX_SLOT_SVG_TOTAL_BYTES`.
 *
 * @param files - Every file under `slots/`, as a package path and its bytes; only the bytes of declarative files are read, so a
 * caller may pass an empty array for the others.
 */
export function declarativeSlotProblems(files: ReadonlyArray<{ path: string, data: Uint8Array }>): string[] {
  const problems: string[] = []
  const components = new Set(files.map(file => /^slots\/([A-Za-z]+)\.vue$/.exec(file.path)?.[1]).filter(name => name !== undefined))
  const declarative = new Set<string>()
  const illustrations: number[] = []
  let total = 0
  for (const file of [...files].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    const slot = declarativeSlotOf(file.path)
    if (slot === undefined) {
      if (file.path.endsWith('.svg') || file.path.startsWith(ILLUSTRATION_FOLDER)) {
        problems.push(`${file.path}: is not a declarative slot file; the files are slots/<Name>.svg for ${[...SINGLE_FILE_SLOTS].join(', ')}, ${COMPACT_HERO_PATH} and ${ILLUSTRATION_FOLDER}<n>.svg`)
      }
      continue
    }
    declarative.add(slot)
    const number = ILLUSTRATION_PATH.exec(file.path)?.[1]
    if (number !== undefined) illustrations.push(Number(number))
    total += file.data.length
    const result = parseSlotSvg(file.data, file.path)
    if (!result.ok) problems.push(result.failure.message)
    else if (file.path === SUPPORT_ART_PATH) {
      const problem = supportArtProblem(result.tree, file.data)
      if (problem) problems.push(problem)
    }
  }
  for (const slot of declarative) {
    if (components.has(slot)) problems.push(`slots/${slot}.vue: the slot ${slot} has a component and declarative files; keep one form`)
  }
  const missing = illustrations.length ? Array.from({ length: Math.max(...illustrations) }, (_, i) => i + 1).filter(n => !illustrations.includes(n)) : []
  if (missing.length) problems.push(`${ILLUSTRATION_FOLDER}: the illustrations are numbered with a gap (no ${missing.join(', ')}); number them from 1 without gaps`)
  if (total > MAX_SLOT_SVG_TOTAL_BYTES) problems.push(`slots: the declarative slot files total ${total} bytes; the cap of a theme is ${MAX_SLOT_SVG_TOTAL_BYTES}`)
  return problems
}
