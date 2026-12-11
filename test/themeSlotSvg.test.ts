import { afterEach, describe, expect, it } from 'vitest'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { checkTheme, formatIssue } from '../modules/theme/check'
import { loadHooks } from '../modules/theme/hooks'
import { buildPackage } from '../modules/theme/registry/build'
import { checkContent } from '../modules/theme/registry/content'
import { PackError } from '../modules/theme/registry/error'
import { isAllowedPath } from '../modules/theme/registry/paths'
import { MAX_SLOT_SVG_BYTES, MAX_SLOT_SVG_DEPTH, MAX_SLOT_SVG_ELEMENTS, MAX_SLOT_SVG_TOTAL_BYTES, declarativeSlotOf, declarativeSlotProblems, parseSlotSvg } from '../modules/theme/slot-svg'
import type { SlotSvgFailure } from '../modules/theme/slot-svg'
import { discoverThemes } from '../modules/theme/themes'

// The SVG of a declarative slot (ADR 0005, section 4, amendment of 2026-12-01; bogd3v/micelio#1026): an allowlist, checked by
// theme:check and theme:pack, that refuses each construct below with the file, the line and the construct

const ROOT = process.cwd()
const FIXTURE = join(ROOT, 'test/fixtures/declarative-slots')
const hooks = loadHooks(join(ROOT, 'app'))
const NS = 'xmlns="http://www.w3.org/2000/svg"'

function parsed(source: string | Uint8Array): ReturnType<typeof parseSlotSvg> {
  return parseSlotSvg(typeof source === 'string' ? Buffer.from(source) : source, 'slots/ThemeHero.svg')
}

function refused(source: string | Uint8Array): SlotSvgFailure {
  const result = parsed(source)
  if (result.ok) throw new Error('the file was accepted')
  return result.failure
}

/** A file whose line 3 holds `body`, inside the root. */
function onLine3(body: string): string {
  return `<svg ${NS} viewBox="0 0 10 10">\n  <g>\n  ${body}\n  </g>\n</svg>\n`
}

/** Each construct the issue lists, as a file and the line and construct its failure names. */
const REFUSED: Array<{ name: string, source: string | Buffer, line: number, construct: string }> = [
  { name: 'script', source: onLine3('<script>alert(1)</script>'), line: 3, construct: '<script>' },
  { name: 'style', source: onLine3('<style>rect { fill: red }</style>'), line: 3, construct: '<style>' },
  { name: 'foreignObject', source: onLine3('<foreignObject width="10" height="10"></foreignObject>'), line: 3, construct: '<foreignObject>' },
  { name: 'image', source: onLine3('<image href="https://example.com/a.png"/>'), line: 3, construct: '<image>' },
  { name: 'a', source: onLine3('<a href="https://example.com/"><rect width="1" height="1"/></a>'), line: 3, construct: '<a>' },
  { name: 'text', source: onLine3('<text x="1" y="1">Hello</text>'), line: 3, construct: '<text>' },
  { name: 'SMIL animate', source: onLine3('<animate attributeName="x" to="5"/>'), line: 3, construct: '<animate>' },
  { name: 'SMIL set', source: onLine3('<set attributeName="fill" to="red"/>'), line: 3, construct: '<set>' },
  { name: 'SMIL animateTransform', source: onLine3('<animateTransform attributeName="transform" type="rotate"/>'), line: 3, construct: '<animateTransform>' },
  { name: 'SMIL animateMotion', source: onLine3('<animateMotion path="M0 0L1 1"/>'), line: 3, construct: '<animateMotion>' },
  { name: 'an on* attribute', source: onLine3('<rect width="1" height="1" onclick="alert(1)"/>'), line: 3, construct: 'onclick' },
  { name: 'onload on the root', source: `<svg ${NS}\n  onload="alert(1)">\n</svg>`, line: 2, construct: 'onload' },
  { name: 'an href that leaves the file', source: onLine3('<use href="https://example.com/a.svg#x"/>'), line: 3, construct: 'href' },
  { name: 'an href with no fragment', source: onLine3('<use href="other.svg"/>'), line: 3, construct: 'href' },
  { name: 'a url() that leaves the file', source: onLine3('<rect width="1" height="1" fill="url(https://example.com/a.svg#g)"/>'), line: 3, construct: 'url()' },
  { name: 'a url() to another file', source: onLine3('<rect width="1" height="1" mask="url(other.svg#m)"/>'), line: 3, construct: 'url()' },
  { name: 'a url() to an id the file does not have', source: onLine3('<rect width="1" height="1" fill="url(#nowhere)"/>'), line: 3, construct: 'reference' },
  { name: 'an entity declaration', source: `<?xml version="1.0"?>\n<!DOCTYPE svg [\n<!ENTITY a "x">\n]>\n<svg ${NS}/>`, line: 3, construct: 'entity declaration' },
  { name: 'an entity reference', source: onLine3('<title>&a;</title>'), line: 3, construct: 'entity' },
  { name: 'a doctype', source: `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<svg ${NS}/>`, line: 1, construct: 'doctype' },
  { name: 'a processing instruction', source: `<svg ${NS}>\n<?php echo 1 ?>\n</svg>`, line: 2, construct: 'processing instruction' },
  { name: 'a stylesheet processing instruction', source: `<?xml version="1.0"?>\n<?xml-stylesheet href="a.css"?>\n<svg ${NS}/>`, line: 2, construct: 'processing instruction' },
  { name: 'a file over the cap', source: Buffer.from(`<svg ${NS}>${' '.repeat(MAX_SLOT_SVG_BYTES)}</svg>`), line: 1, construct: 'size' },
  { name: 'a file that is not well-formed (unclosed)', source: `<svg ${NS}>\n  <g>\n</svg>`, line: 3, construct: 'closing tag' },
  { name: 'a file that is not well-formed (no root)', source: '\n', line: 1, construct: 'root' },
  { name: 'a file that is not well-formed (unquoted value)', source: `<svg ${NS}>\n<rect width=1/>\n</svg>`, line: 2, construct: 'width' },
  { name: 'a file that is not UTF-8', source: Buffer.from([0x3C, 0x73, 0x76, 0x67, 0xFF, 0x3E]), line: 1, construct: 'encoding' },
]

describe('the declarative slot SVG parser', () => {
  it.each([
    'ThemeMark.svg', 'ThemeHero.svg', 'ThemeHero.compact.svg', 'ThemeDivider.svg', 'ThemeEmptyState.svg', 'ThemeIllustration/1.svg',
    'ThemeIllustration/2.svg', 'ThemeProgressMarker.svg', 'ThemeSupportArt.svg',
  ])('accepts the fixture\'s slots/%s, and so does the content check of the unpack', (file) => {
    const data = readFileSync(join(FIXTURE, 'slots', file))
    expect(parseSlotSvg(data, `slots/${file}`)).toMatchObject({ ok: true })
    expect(() => checkContent(`slots/${file}`, data)).not.toThrow()
  })

  it('returns the tree: elements, their attributes and the text of title and desc, without comments or whitespace', () => {
    const result = parsed(`<?xml version="1.0" encoding="UTF-8"?>\n<svg ${NS} viewBox="0 0 10 10" class="mark" role="img" aria-label="Mark">\n  <!-- a note -->\n  <title>A mark</title>\n  <rect width="10" height="10" fill="currentColor"/>\n</svg>\n`)
    expect(result).toEqual({
      ok: true,
      tree: {
        name: 'svg',
        attributes: { 'xmlns': 'http://www.w3.org/2000/svg', 'viewBox': '0 0 10 10', 'class': 'mark', 'role': 'img', 'aria-label': 'Mark' },
        children: [
          { name: 'title', attributes: {}, children: ['A mark'] },
          { name: 'rect', attributes: { width: '10', height: '10', fill: 'currentColor' }, children: [] },
        ],
      },
    })
  })

  it.each(REFUSED)('refuses $name with the file, the line and the construct', ({ source, line, construct }) => {
    const failure = refused(source)
    expect({ file: failure.file, line: failure.line, construct: failure.construct }).toEqual({ file: 'slots/ThemeHero.svg', line, construct })
    expect(failure.message.startsWith(`slots/ThemeHero.svg:${line}: `)).toBe(true)
    expect(failure.message).not.toMatch(/\n/)
  })

  it('names the construct in the message', () => {
    expect(refused(onLine3('<script>alert(1)</script>')).message).toBe('slots/ThemeHero.svg:3: the element <script> is not on the list of a declarative slot')
    expect(refused(onLine3('<rect onclick="alert(1)"/>')).message).toBe('slots/ThemeHero.svg:3: the attribute onclick is not on the list of a declarative slot')
    expect(refused(`<!DOCTYPE svg>\n<svg ${NS}/>`).message).toBe('slots/ThemeHero.svg:1: a doctype is not accepted in a declarative slot')
  })

  it('keeps the file\'s content out of the message', () => {
    const secret = 'do-not-print-me'
    for (const source of [
      onLine3(`<rect fill="url(https://example.com/${secret})"/>`),
      onLine3(`<rect width="${secret}"/>`),
      onLine3(`<use href="https://${secret}.example.com/#a"/>`),
      onLine3(`<${secret}-${'x'.repeat(80)}/>`),
      onLine3(`<rect data-${secret}${'x'.repeat(80)}="1"/>`),
      onLine3(`<title>${secret}<g/></title>`),
    ]) expect(refused(source).message).not.toContain(secret)
  })

  it('refuses what is not named: a style attribute, a prefixed name, xlink:href, a namespace other than SVG\'s, xmlns below the root', () => {
    expect(refused(onLine3('<rect style="fill:red"/>')).construct).toBe('style')
    expect(refused(onLine3('<svg:rect/>')).construct).toBe('<svg:rect>')
    expect(refused(onLine3('<use xlink:href="#a"/>')).construct).toBe('xlink:href')
    expect(refused(`<svg xmlns="http://www.w3.org/1999/xhtml"/>`).construct).toBe('xmlns')
    expect(refused(onLine3(`<g ${NS}/>`)).construct).toBe('xmlns')
    expect(refused(onLine3('<rect fill="var(--accent)"/>')).construct).toBe('fill')
    expect(refused(onLine3('<path href="#a"/>')).construct).toBe('href')
  })

  it('refuses CDATA, a stray < and a doctype without an entity', () => {
    expect(refused(onLine3('<title><![CDATA[x]]></title>')).construct).toBe('CDATA')
    expect(refused(onLine3('< rect/>')).construct).toBe('tag')
  })

  it('accepts text in title and desc only', () => {
    expect(parsed(onLine3('<desc>Leaves</desc>')).ok).toBe(true)
    expect(refused(onLine3('Loose words')).construct).toBe('text')
    expect(refused(`<svg ${NS}/>\nafter`).construct).toBe('text')
  })

  it('refuses a second root, a root that is not <svg> and a nested <svg>', () => {
    expect(refused(`<svg ${NS}/>\n<svg ${NS}/>`).construct).toBe('<svg>')
    expect(refused('<g/>').construct).toBe('<g>')
    expect(refused(onLine3('<svg/>')).construct).toBe('<svg>')
  })

  it('bounds the depth and the number of elements', () => {
    const deep = `<svg ${NS}>${'<g>'.repeat(MAX_SLOT_SVG_DEPTH - 1)}${'</g>'.repeat(MAX_SLOT_SVG_DEPTH - 1)}</svg>`
    expect(parsed(deep).ok).toBe(true)
    expect(refused(`<svg ${NS}>${'<g>'.repeat(MAX_SLOT_SVG_DEPTH)}${'</g>'.repeat(MAX_SLOT_SVG_DEPTH)}</svg>`).construct).toBe('depth')
    expect(refused(`<svg>${'<g/>'.repeat(MAX_SLOT_SVG_ELEMENTS)}</svg>`).construct).toBe('elements')
  })

  it('bounds references: a target holds none, so there is no chain, cycle or self-reference, and all of them point at a bounded number of elements', () => {
    expect(parsed(`<svg ${NS}><defs><g id="a"><rect/></g></defs><use href="#a"/><use href="#a"/></svg>`).ok).toBe(true)
    expect(refused(`<svg ${NS}><defs><g id="a"><use href="#b"/></g><g id="b"/></defs><use href="#a"/></svg>`).construct).toBe('reference')
    expect(refused(`<svg ${NS}><g id="a"><use href="#a"/></g></svg>`).construct).toBe('reference')
    expect(refused(`<svg ${NS}><defs><pattern id="p"><rect fill="url(#p)"/></pattern></defs></svg>`).construct).toBe('reference')
    const target = `<g id="a">${'<rect/>'.repeat(99)}</g>`
    expect(refused(`<svg ${NS}><defs>${target}</defs>${'<use href="#a"/>'.repeat(MAX_SLOT_SVG_ELEMENTS / 100 + 1)}</svg>`).construct).toBe('reference')
  })

  it('bounds the cost of references: the size of the target times the elements it applies to', () => {
    const file = (body: string): string => `<svg ${NS}><defs><pattern id="p">${'<g/>'.repeat(99)}</pattern><rect id="one"/></defs>\n${body}</svg>`
    const group = `<g fill="url(#p)">${'<g/>'.repeat(99)}</g>`
    expect(parsed(file(group)).ok).toBe(true)
    expect(refused(file(`${group}\n<rect fill="url(#one)"/>`))).toMatchObject({
      line: 3,
      construct: 'reference',
      message: 'slots/ThemeHero.svg:3: the references cost more than 10000 elements in all (the elements of each target times the elements it applies to)',
    })
    const wide = `<svg ${NS}><defs><pattern id="p">${'<rect/>'.repeat(560)}</pattern></defs><g fill="url(#p)">${'<g/>'.repeat(560)}</g></svg>`
    expect(Buffer.byteLength(wide)).toBeLessThan(MAX_SLOT_SVG_BYTES)
    expect(refused(wide).message).toContain('the references cost more than 10000')
  })

  it('counts what a use draws in the subtree it is written in, for the cost of the paint it inherits', () => {
    // 72 elements in the pattern, `drawn` in the target: 72 * (1 + drawn) for the fill and `drawn` for the href
    const file = (drawn: number, body: string): string => `<svg ${NS}><defs><pattern id="p">${'<g/>'.repeat(71)}</pattern><g id="a">${'<g/>'.repeat(drawn - 1)}</g></defs>${body}</svg>`
    const painted = '<use href="#a" fill="url(#p)"/>'
    expect(parsed(file(136, painted)).ok).toBe(true)
    expect(refused(file(137, painted)).message).toContain('the references cost more than 10000')
    expect(refused(file(136, '<g fill="url(#p)"><use href="#a"/></g>')).message).toContain('the references cost more than 10000')
    expect(parsed(file(1000, '<use href="#a"/>')).ok).toBe(true)
  })

  it('refuses a reference to an element under one that carries a reference, whose paint the target inherits', () => {
    const file = (attribute: string): string => `<svg ${NS}><defs><pattern id="q"><rect/></pattern>\n<g${attribute}><g><pattern id="p"><rect/></pattern></g></g></defs>\n<rect fill="url(#p)"/></svg>`
    expect(parsed(file('')).ok).toBe(true)
    expect(refused(file(' fill="url(#q)"'))).toMatchObject({
      line: 3,
      construct: 'reference',
      message: 'slots/ThemeHero.svg:3: a reference points at #p, which sits under an element that carries a reference',
    })
    expect(refused(`<svg ${NS}><g fill="url(#p)"><pattern id="p"><rect/></pattern></g></svg>`).message).toContain('sits under an element that carries a reference')
  })

  it('refuses a repeated id and a repeated attribute', () => {
    expect(refused(`<svg ${NS}><g id="a"/><g id="a"/></svg>`).construct).toBe('id')
    expect(refused(`<svg ${NS}><rect width="1" width="2"/></svg>`).construct).toBe('width')
  })

  it('reads a file of the cap in linear time', () => {
    const path = `M0 0${'L1 1'.repeat((MAX_SLOT_SVG_BYTES - 200) / 4)}`
    const started = performance.now()
    expect(parsed(`<svg ${NS}><path d="${path}"/></svg>`).ok).toBe(true)
    expect(performance.now() - started).toBeLessThan(1000)
  })
})

describe('the declarative files of a theme', () => {
  const file = (path: string, data = `<svg ${NS}/>`): { path: string, data: Uint8Array } => ({ path, data: Buffer.from(data) })

  it('knows each declarative path and the slot it fills', () => {
    expect(declarativeSlotOf('slots/ThemeHero.svg')).toBe('ThemeHero')
    expect(declarativeSlotOf('slots/ThemeHero.compact.svg')).toBe('ThemeHero')
    expect(declarativeSlotOf('slots/ThemeIllustration/12.svg')).toBe('ThemeIllustration')
    for (const path of ['slots/ThemeIllustration.svg', 'slots/ThemeFoo.svg', 'slots/ThemeIllustration/0.svg', 'slots/ThemeIllustration/01.svg', 'slots/ThemeMark.compact.svg', 'slots/x/ThemeMark.svg', 'ThemeMark.svg']) {
      expect(declarativeSlotOf(path), path).toBeUndefined()
    }
  })

  it('refuses a name that is not a slot of SLOT_NAMES, and ThemeIllustration as one file', () => {
    expect(declarativeSlotProblems([file('slots/ThemeFoo.svg'), file('slots/ThemeIllustration.svg')])).toEqual([
      expect.stringMatching(/^slots\/ThemeFoo\.svg: is not a declarative slot file; the files are slots\/<Name>\.svg for ThemeMark, ThemeHero/),
      expect.stringMatching(/^slots\/ThemeIllustration\.svg: is not a declarative slot file/),
    ])
    expect(declarativeSlotProblems([file('slots/ThemeIllustration/a.svg'), file('slots/ThemeIllustration/notes.txt')])).toHaveLength(2)
  })

  it('refuses a slot that has a component and declarative files', () => {
    expect(declarativeSlotProblems([file('slots/ThemeHero.vue', ''), file('slots/ThemeHero.compact.svg')])).toEqual([
      'slots/ThemeHero.vue: the slot ThemeHero has a component and declarative files; keep one form',
    ])
    expect(declarativeSlotProblems([file('slots/ThemeMark.vue', ''), file('slots/ThemeHero.svg'), file('slots/mark.css', '')])).toEqual([])
  })

  it('refuses illustrations numbered with a gap', () => {
    expect(declarativeSlotProblems([file('slots/ThemeIllustration/1.svg'), file('slots/ThemeIllustration/2.svg')])).toEqual([])
    expect(declarativeSlotProblems([file('slots/ThemeIllustration/1.svg'), file('slots/ThemeIllustration/3.svg'), file('slots/ThemeIllustration/5.svg')])).toEqual([
      'slots/ThemeIllustration/: the illustrations are numbered with a gap (no 2, 4); number them from 1 without gaps',
    ])
    expect(declarativeSlotProblems([file('slots/ThemeIllustration/2.svg')])).toEqual([expect.stringMatching(/gap \(no 1\)/)])
  })

  it('refuses a set over the cap of a theme, though each file is under its own', () => {
    const big = `<svg ${NS}>${' '.repeat(MAX_SLOT_SVG_BYTES - 100)}</svg>`
    const files = Array.from({ length: Math.floor(MAX_SLOT_SVG_TOTAL_BYTES / MAX_SLOT_SVG_BYTES) + 1 }, (_, i) => file(`slots/ThemeIllustration/${i + 1}.svg`, big))
    expect(declarativeSlotProblems(files.slice(0, -1))).toEqual([])
    expect(declarativeSlotProblems(files)).toEqual([expect.stringMatching(/^slots: the declarative slot files total \d+ bytes; the cap of a theme is 32768$/)])
  })

  it('refuses a ThemeSupportArt.svg whose viewBox is not the cup\'s 0 0 120 100, naming the line of the root', () => {
    expect(declarativeSlotProblems([file('slots/ThemeSupportArt.svg', `<svg ${NS} viewBox="0 0 120 100"/>`)])).toEqual([])
    expect(declarativeSlotProblems([file('slots/ThemeSupportArt.svg', `<svg ${NS} viewBox="0,0,120,100"/>`)])).toEqual([])
    const message = 'the viewBox of the root <svg> must be "0 0 120 100", the grid of the cup it is drawn in'
    expect(declarativeSlotProblems([file('slots/ThemeSupportArt.svg', `<?xml version="1.0"?>\n<svg ${NS} viewBox="0 0 100 100"/>`)])).toEqual([`slots/ThemeSupportArt.svg:2: ${message}`])
    expect(declarativeSlotProblems([file('slots/ThemeSupportArt.svg', `<svg ${NS}/>`)])).toEqual([`slots/ThemeSupportArt.svg:1: ${message}`])
    expect(declarativeSlotProblems([file('slots/ThemeSupportArt.svg', `<svg ${NS} viewBox="0 0 120 100 5"/>`)])).toEqual([`slots/ThemeSupportArt.svg:1: ${message}`])
    expect(declarativeSlotProblems([file('slots/ThemeDivider.svg', `<svg ${NS} viewBox="0 0 100 100"/>`)])).toEqual([])
  })

  it('reports each file the parser refuses', () => {
    expect(declarativeSlotProblems([file('slots/ThemeDivider.svg', onLine3('<script/>'))])).toEqual(['slots/ThemeDivider.svg:3: the element <script> is not on the list of a declarative slot'])
  })
})

describe('the package allowlist', () => {
  it('accepts the declarative slot files and their folder, and nothing else new', () => {
    for (const path of ['slots/ThemeMark.svg', 'slots/ThemeHero.compact.svg', 'slots/ThemeIllustration/1.svg', 'slots/ThemeSupportArt.svg']) expect(isAllowedPath(path, 'file'), path).toBe(true)
    expect(isAllowedPath('slots/ThemeIllustration', 'directory')).toBe(true)
    for (const path of ['slots/ThemeFoo.svg', 'slots/ThemeIllustration/0.svg', 'slots/ThemeIllustration/a.css', 'slots/x.svg']) expect(isAllowedPath(path, 'file'), path).toBe(false)
    expect(isAllowedPath('slots/Other', 'directory')).toBe(false)
  })
})

describe('theme:check and theme:pack on a theme with declarative slots', () => {
  const scratch: string[] = []
  afterEach(() => {
    for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  /** A copy of the fixture with `slots/ThemeHero.svg` replaced, for one refused construct. */
  function withHero(source: string | Buffer): string {
    const dir = join(mkdtempSync(join(tmpdir(), 'slot-svg-')), 'declarative-slots')
    scratch.push(join(dir, '..'))
    cpSync(FIXTURE, dir, { recursive: true })
    writeFileSync(join(dir, 'slots/ThemeHero.svg'), source)
    return dir
  }

  function theme(dir: string): ReturnType<typeof discoverThemes>[number] {
    const [found] = discoverThemes([dir])
    if (!found) throw new Error(`no theme in ${dir}`)
    return found
  }

  it('checks and packs the fixture, with every declarative file in the package', () => {
    const fixture = theme(FIXTURE)
    expect(checkTheme(fixture, hooks).errors).toEqual([])
    const paths = buildPackage(fixture, hooks).manifest.files.map(entry => entry.path)
    expect(paths.filter(path => path.startsWith('slots/'))).toEqual([
      'slots/ThemeDivider.svg', 'slots/ThemeEmptyState.svg', 'slots/ThemeHero.compact.svg', 'slots/ThemeHero.svg', 'slots/ThemeIllustration/1.svg',
      'slots/ThemeIllustration/2.svg', 'slots/ThemeMark.svg', 'slots/ThemeProgressMarker.svg', 'slots/ThemeSupportArt.svg',
    ])
  })

  it.each(REFUSED)('fails both on $name, naming the file, the line and the construct', ({ source, line }) => {
    const copy = theme(withHero(source))
    const prefix = `theme "declarative-slots": slots/ThemeHero.svg:${line}: `
    const failure = refused(source)
    expect(checkTheme(copy, hooks).errors.map(issue => formatIssue(copy.id, issue))).toContain(`theme "declarative-slots": ${failure.message}`)
    expect(() => buildPackage(copy, hooks)).toThrow(PackError)
    try {
      buildPackage(copy, hooks)
    } catch (error) {
      expect((error as PackError).message).toContain(prefix)
    }
  })

  it('fails both on a component beside declarative files, a gap and a name outside SLOT_NAMES', () => {
    const dir = withHero(readFileSync(join(FIXTURE, 'slots/ThemeHero.svg')))
    writeFileSync(join(dir, 'slots/ThemeHero.vue'), '<template><div /></template>\n')
    writeFileSync(join(dir, 'slots/ThemeIllustration/4.svg'), `<svg ${NS}/>`)
    writeFileSync(join(dir, 'slots/ThemeCrest.svg'), `<svg ${NS}/>`)
    mkdirSync(join(dir, 'slots/ThemeIllustration'), { recursive: true })
    const copy = theme(dir)
    const errors = checkTheme(copy, hooks).errors.map(issue => issue.message)
    expect(errors).toEqual(expect.arrayContaining([
      'slots/ThemeHero.vue: the slot ThemeHero has a component and declarative files; keep one form',
      'slots/ThemeIllustration/: the illustrations are numbered with a gap (no 3); number them from 1 without gaps',
      expect.stringMatching(/^slots\/ThemeCrest\.svg: is not a declarative slot file/),
    ]))
    expect(() => buildPackage(copy, hooks)).toThrow(/keep one form[\s\S]*numbered with a gap|numbered with a gap[\s\S]*keep one form/)
  })

  it('fails both on a ThemeSupportArt.svg drawn on another grid than the cup\'s', () => {
    const dir = withHero(readFileSync(join(FIXTURE, 'slots/ThemeHero.svg')))
    writeFileSync(join(dir, 'slots/ThemeSupportArt.svg'), `<svg ${NS} viewBox="0 0 240 200">\n  <rect width="10" height="10"/>\n</svg>\n`)
    const copy = theme(dir)
    const problem = 'slots/ThemeSupportArt.svg:1: the viewBox of the root <svg> must be "0 0 120 100", the grid of the cup it is drawn in'
    expect(checkTheme(copy, hooks).errors.map(issue => issue.message)).toContain(problem)
    expect(() => buildPackage(copy, hooks)).toThrow(problem)
  })

  /** The fixture with `mark` set in theme.json and, when not `drawn`, without slots/ThemeMark.svg. */
  function withMark(mark: string, drawn = true): string {
    const dir = withHero(readFileSync(join(FIXTURE, 'slots/ThemeHero.svg')))
    const manifest = JSON.parse(readFileSync(join(dir, 'theme.json'), 'utf8')) as Record<string, unknown>
    writeFileSync(join(dir, 'theme.json'), JSON.stringify({ ...manifest, mark }))
    if (!drawn) rmSync(join(dir, 'slots/ThemeMark.svg'))
    return dir
  }

  /** `theme:check` reports the problem and `theme:pack` throws it. */
  function refusesMark(dir: string, problem: string): void {
    const copy = theme(dir)
    expect(checkTheme(copy, hooks).errors.map(issue => issue.message).join('\n')).toContain(problem)
    expect(() => buildPackage(copy, hooks)).toThrow(problem)
  }

  it('fails both on a mark outside symbol, name and both, and on a mark of symbol without slots/ThemeMark.svg', () => {
    refusesMark(withMark('logo'), 'mark "logo" must be one of symbol, name, both')
    refusesMark(withMark('symbol', false), 'mark "symbol" needs slots/ThemeMark.svg')
    // The three values pass with the drawing, and the name needs none
    for (const dir of [withMark('symbol'), withMark('name'), withMark('both'), withMark('name', false)]) expect(checkTheme(theme(dir), hooks).errors).toEqual([])
  })

  it('fails both on a mark of both without slots/ThemeMark.svg, and on a mark beside slots/ThemeMark.vue', () => {
    refusesMark(withMark('both', false), 'mark "both" needs slots/ThemeMark.svg')
    const dir = withMark('name', false)
    writeFileSync(join(dir, 'slots/ThemeMark.vue'), '<template><span /></template>\n')
    refusesMark(dir, 'mark "name" and slots/ThemeMark.vue are two forms of ThemeMark; keep one')
  })

  it('runs as the two commands: the fixture passes, a refused construct fails with its line', () => {
    const jiti = join(ROOT, 'node_modules/.bin/jiti')
    const env = { ...process.env, MICELIO_THEME_DIRS: FIXTURE }
    const check = spawnSync(jiti, [join(ROOT, 'scripts/theme-check.ts'), 'declarative-slots'], { encoding: 'utf8', cwd: ROOT, env })
    expect([check.status, check.stdout.trim()]).toEqual([0, 'declarative-slots: ok'])
    const bad = withHero(onLine3('<script>alert(1)</script>'))
    const badEnv = { ...process.env, MICELIO_THEME_DIRS: bad }
    const failed = spawnSync(jiti, [join(ROOT, 'scripts/theme-check.ts'), 'declarative-slots'], { encoding: 'utf8', cwd: ROOT, env: badEnv })
    expect(failed.status).toBe(1)
    expect(failed.stdout).toContain('slots/ThemeHero.svg:3: the element <script> is not on the list of a declarative slot')
    const pack = spawnSync(jiti, [join(ROOT, 'scripts/theme-pack.ts'), 'declarative-slots'], { encoding: 'utf8', cwd: ROOT, env: badEnv })
    expect(pack.status).toBe(1)
    expect(pack.stderr).toContain('slots/ThemeHero.svg:3: the element <script> is not on the list of a declarative slot')
  }, 60_000)
})
