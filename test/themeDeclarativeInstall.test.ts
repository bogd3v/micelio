import { afterEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, sep } from 'node:path'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { CONTRACT_VERSION } from '../modules/theme/constants'
import { loadHooks } from '../modules/theme/hooks'
import { compileKey, compileTheme } from '../modules/theme/install/compile'
import { COMPILER_VERSION, STORE_VERSION } from '../modules/theme/install/constants'
import { installedEntry, installTheme } from '../modules/theme/install/install'
import { installIsolated } from '../modules/theme/install/isolated'
import { LIGHTNINGCSS_TARGETS } from '../modules/theme/install/key'
import { parseRuntime } from '../modules/theme/install/runtime'
import { loadEntry } from '../modules/theme/install/store'
import type { InstallOptions, InstallSource, LoadedEntry, RuntimeData } from '../modules/theme/install/types'
import { buildPackage } from '../modules/theme/registry/build'
import { MAX_SLOT_SVG_DEPTH, declarativeSlotOf, parseSlotSvg } from '../modules/theme/slot-svg'
import { discoverThemes } from '../modules/theme/themes'
import type { SlotSvgElement } from '../modules/theme/types'
import { themeDataOf } from '../server/lib/themeData'
import { readDrawings } from '../app/theme/drawingData'
import { packageOf as rawPackage } from './fixtures/tar'

// The install of a theme that fills its slots with files (bogd3v/micelio#1027; ADR 0005, section 4, amendment of 2026-12-01, point 4):
// it is data, and its entry holds the tree of each drawing, never the file

const ROOT = process.cwd()
const FIXTURE = join(ROOT, 'test/fixtures/declarative-slots')
const HOOKS = loadHooks(join(ROOT, 'app'))
const NS = 'xmlns="http://www.w3.org/2000/svg"'
const HERO = 'slots/ThemeHero.svg'
const temporary: string[] = []

function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'micelio-declarative-'))
  temporary.push(dir)
  return dir
}

/** A copy of the fixture with files written over it. */
function themeWith(files: Record<string, string> = {}): string {
  const dir = join(scratch(), 'declarative-slots')
  cpSync(FIXTURE, dir, { recursive: true })
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  return dir
}

function packageOf(dir: string): Extract<InstallSource, { kind: 'package' }> {
  const built = buildPackage(discoverThemes([dir])[0]!, HOOKS)
  return { kind: 'package', data: built.tgz, pin: { id: built.manifest.id, version: built.manifest.version, digest: built.digest } }
}

/** The options of a server install: no `allowCode`. */
function options(storeDir: string): InstallOptions {
  return { storeDir, hooks: HOOKS, coreBuild: 'declarative' }
}

/** Each drawing of a theme folder by package path, with the tree its parser returns. */
function treesOf(dir: string): Record<string, unknown> {
  const paths = readdirSync(join(dir, 'slots'), { recursive: true, encoding: 'utf8' }).map(path => `slots/${path}`).filter(path => declarativeSlotOf(path) !== undefined)
  return Object.fromEntries(paths.map((path) => {
    const result = parseSlotSvg(readFileSync(join(dir, path)), path)
    if (!result.ok) throw new Error(result.failure.message)
    return [path, result.tree]
  }))
}

function runtimeOf(entry: LoadedEntry): RuntimeData {
  return JSON.parse(entry.files.get('runtime.json')!.toString()) as RuntimeData
}

/** The bytes of an entry file, without its compression. */
function plain(path: string, data: Buffer): Buffer {
  return path.endsWith('.gz') ? gunzipSync(data) : path.endsWith('.br') ? brotliDecompressSync(data) : data
}

async function compiledSlots(dir: string): Promise<RuntimeData['declarativeSlots']> {
  const compiled = await compileTheme({ theme: discoverThemes([dir])[0]!, packageDigest: `sha256:${'a'.repeat(64)}`, code: false, coreBuild: 'declarative' })
  const runtime = parseRuntime(compiled.files.get('runtime.json')!, compiled.digest)
  expect(runtime).toHaveProperty('declarativeSlots')
  return runtime.declarativeSlots
}

afterEach(() => {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('installing a theme with declarative slots', () => {
  it('installs a package with declarative slots as data-only and stores the tree of each file in runtime.json, which the entry\'s manifest lists', async () => {
    const store = scratch()
    const result = await installIsolated(packageOf(themeWith({ 'slots/hero.css': '.drawn-hero { color: red }' })), options(store))
    expect(result.manifest.code).toBe(false)
    const entry = (await loadEntry(store, result.digest))!
    const bytes = entry.files.get('runtime.json')!
    expect(entry.manifest.files['runtime.json']).toEqual({ size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') })
    const runtime = runtimeOf(entry)
    expect(runtime.code).toBe(false)
    expect(Object.keys(runtime.declarativeSlots).sort()).toEqual(['ThemeDivider', 'ThemeEmptyState', 'ThemeHero', 'ThemeIllustration', 'ThemeMark', 'ThemeProgressMarker', 'ThemeSupportArt'])
    const expected = treesOf(FIXTURE)
    expect(Object.keys(expected)).toHaveLength(9)
    for (const [slot, drawings] of Object.entries(runtime.declarativeSlots)) expect(Object.keys(drawings).every(path => declarativeSlotOf(path) === slot), slot).toBe(true)
    expect(Object.assign({}, ...Object.values(runtime.declarativeSlots))).toEqual(expected)
    expect(parseRuntime(bytes, result.digest).declarativeSlots).toEqual(runtime.declarativeSlots)
    expect(entry.files.get('theme.css')!.toString()).toMatch(/@layer myc\.theme\{[^@]*\.drawn-hero\{color:red\}/)
  }, 60_000)

  it('refuses a package with a drawing that declares contract 2.5, and names 2.6', async () => {
    const store = scratch()
    const manifest = JSON.parse(readFileSync(join(FIXTURE, 'theme.json'), 'utf8')) as Record<string, unknown>
    const under = themeWith({ 'theme.json': JSON.stringify({ ...manifest, contract: '2.5' }) })
    expect(() => packageOf(under)).toThrow(/declares contract 2\.5 but uses 2\.6/)
    // The package of a creator whose tools do not ask: the server checks it on its own
    const files = readdirSync(under, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name))
    const data = rawPackage(Object.fromEntries(files.map(file => [relative(under, file).split(sep).join('/'), readFileSync(file)])))
    const source: InstallSource = { kind: 'package', data, pin: { id: 'declarative-slots', version: String(manifest.version), digest: `sha256:${createHash('sha256').update(data).digest('hex')}` } }
    await expect(installTheme(source, options(store))).rejects.toMatchObject({ rule: 'validation', detail: expect.stringMatching(/declares contract 2\.5 but uses 2\.6 .*declarative slot ThemeHero in 2\.6/) as unknown })
    expect(existsSync(join(store, 'v1/entries'))).toBe(false)
  })

  it('stores the tree and never the bytes of the file', async () => {
    const store = scratch()
    const source = `\uFEFF<svg ${NS} viewBox="0 0 10 10">\n  <!--> a note: an HTML parser ends the comment at its first > <script>alert(1)</script> -->\n  <rect width="10" height="10"/>\n</svg>\n`
    const dir = themeWith({ [HERO]: source })
    const result = await installTheme(packageOf(dir), options(store))
    const entry = (await loadEntry(store, result.digest))!
    expect(runtimeOf(entry).declarativeSlots.ThemeHero?.[HERO]).toEqual({
      name: 'svg',
      attributes: { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 10 10' },
      children: [{ name: 'rect', attributes: { width: '10', height: '10' }, children: [] }],
    })
    const sources = Object.keys(treesOf(dir)).map(path => readFileSync(join(dir, path)))
    for (const [path, data] of entry.files) {
      const bytes = plain(path, data)
      expect(path).not.toMatch(/^slots/)
      expect(bytes.includes('\uFEFF'), path).toBe(false)
      expect(bytes.includes('a note'), path).toBe(false)
      expect(sources.some(drawing => bytes.includes(drawing)), path).toBe(false)
    }
  })

  it('gives the page the drawings of a package installed on a server', async () => {
    const store = scratch()
    const { digest } = await installTheme(packageOf(themeWith()), options(store))
    const entry = (await loadEntry(store, digest))!
    const data = themeDataOf(parseRuntime(entry.files.get('runtime.json')!, digest))
    expect(data).toMatchObject({ id: 'declarative-slots', digest })
    const drawings = readDrawings(data)!
    expect(Object.keys(drawings).sort()).toEqual(['ThemeDivider', 'ThemeEmptyState', 'ThemeHero', 'ThemeIllustration', 'ThemeMark', 'ThemeProgressMarker', 'ThemeSupportArt'])
    expect(Object.assign({}, ...Object.values(drawings))).toEqual(treesOf(FIXTURE))
  })

  it('stores the mark of theme.json, and refuses a stored one outside the three values', async () => {
    const manifest = JSON.parse(readFileSync(join(FIXTURE, 'theme.json'), 'utf8')) as Record<string, unknown>
    const compile = (dir: string): ReturnType<typeof compileTheme> => compileTheme({ theme: discoverThemes([dir])[0]!, packageDigest: `sha256:${'a'.repeat(64)}`, code: false, coreBuild: 'declarative' })
    for (const mark of ['symbol', 'name', 'both']) {
      const compiled = await compile(themeWith({ 'theme.json': JSON.stringify({ ...manifest, mark }) }))
      const parsed = parseRuntime(compiled.files.get('runtime.json')!, compiled.digest)
      expect(parsed.mark).toBe(mark)
      expect(themeDataOf(parsed).mark).toBe(mark)
    }
    const compiled = await compile(FIXTURE)
    const runtime = JSON.parse(compiled.files.get('runtime.json')!.toString()) as RuntimeData
    expect(runtime).not.toHaveProperty('mark')
    expect(themeDataOf(parseRuntime(compiled.files.get('runtime.json')!, compiled.digest))).not.toHaveProperty('mark')
    for (const mark of ['logo', '', null, 1]) {
      expect(() => parseRuntime(Buffer.from(JSON.stringify({ ...runtime, mark })), compiled.digest), String(mark)).toThrow(/^runtime\.json: mark/)
    }
  })

  it('does not use an entry whose stored tree was changed on disk', async () => {
    const store = scratch()
    const source = packageOf(themeWith())
    const { digest } = await installTheme(source, options(store))
    expect(runtimeOf((await installedEntry(store, source.pin, 'declarative'))!).declarativeSlots.ThemeHero?.[HERO]?.name).toBe('svg')
    const file = join(store, 'v1/entries', digest, 'runtime.json')
    const runtime = JSON.parse(readFileSync(file, 'utf8')) as RuntimeData
    runtime.declarativeSlots.ThemeHero![HERO]!.children = [{ name: 'script', attributes: {}, children: ['alert(1)'] }]
    writeFileSync(file, JSON.stringify(runtime))
    await expect(loadEntry(store, digest)).rejects.toMatchObject({ rule: 'integrity', detail: 'runtime.json does not match its manifest' })
    expect(await installedEntry(store, source.pin, 'declarative')).toBeNull()
  })

  it('leaves no entry when one drawing of a folder fails, and names the file, the line and the construct', async () => {
    const store = scratch()
    const dir = themeWith({ 'slots/ThemeIllustration/2.svg': `<svg ${NS}>\n<script/>\n</svg>` })
    const reason = 'slots/ThemeIllustration/2.svg:2: the element <script> is not on the list of a declarative slot'
    await expect(installTheme({ kind: 'folder', dir }, options(store))).rejects.toMatchObject({ rule: 'validation', detail: reason })
    expect(existsSync(join(store, 'v1/entries'))).toBe(false)
    // The compiler does not rely on the validator having run
    await expect(compiledSlots(dir)).rejects.toMatchObject({ rule: 'validation', detail: reason })
  })

  it('names a ThemeProgressMarker drawn by its CSS alone as declarative, with no drawing, and not one that has a component', async () => {
    const dir = themeWith({ 'slots/ThemeProgressMarker.css': '.marker { color: red }', 'slots/ThemeMark.css': '.mark { color: red }' })
    expect(Object.keys((await compiledSlots(dir)).ThemeProgressMarker ?? {})).toEqual(['slots/ThemeProgressMarker.svg'])
    rmSync(join(dir, 'slots/ThemeProgressMarker.svg'))
    rmSync(join(dir, 'slots/ThemeMark.svg'))
    const slots = await compiledSlots(dir)
    expect(slots.ThemeProgressMarker).toEqual({})
    expect(slots.ThemeMark).toBeUndefined()
    writeFileSync(join(dir, 'slots/ThemeProgressMarker.vue'), '<template><div /></template>')
    expect((await compiledSlots(dir)).ThemeProgressMarker).toBeUndefined()
  })

  it('stores the slot and the size of each file that fills a slot, a component among them', async () => {
    const component = '<template><div /></template>\n'
    const dir = themeWith({ 'slots/ThemeProgressMarker.vue': component, 'slots/ThemeProgressMarker.css': '.marker { color: red }', 'slots/mark.css': '.mark { color: red }' })
    rmSync(join(dir, 'slots/ThemeProgressMarker.svg'))
    const compiled = await compileTheme({ theme: discoverThemes([dir])[0]!, packageDigest: `sha256:${'a'.repeat(64)}`, code: true, coreBuild: 'declarative' })
    const drawings = Object.keys(treesOf(dir)).map(path => [path, { slot: declarativeSlotOf(path), bytes: readFileSync(join(dir, path)).length }])
    expect(drawings).toHaveLength(8)
    expect(parseRuntime(compiled.files.get('runtime.json')!, compiled.digest).slotFiles).toEqual({ ...Object.fromEntries(drawings), 'slots/ThemeProgressMarker.vue': { slot: 'ThemeProgressMarker', bytes: component.length } })
  })

  it('compiles again an entry made before the trees were stored: the compile key is another', () => {
    const version = (name: string): string => (JSON.parse(readFileSync(join(ROOT, 'node_modules', name, 'package.json'), 'utf8')) as { version: string }).version
    const keyOf = (compiler: number): string => createHash('sha256').update(JSON.stringify({
      compiler, store: STORE_VERSION, core: 'declarative', contract: CONTRACT_VERSION, lightningcss: version('lightningcss'), messageCompiler: version('@intlify/message-compiler'), targets: LIGHTNINGCSS_TARGETS,
    })).digest('hex')
    expect(compileKey('declarative')).toBe(keyOf(COMPILER_VERSION))
    expect(compileKey('declarative')).not.toBe(keyOf(1))
    // Version 2 stored no mark
    expect(compileKey('declarative')).not.toBe(keyOf(2))
    // Version 3 stored no slot files
    expect(compileKey('declarative')).not.toBe(keyOf(3))
  })
})

describe('the drawings parseRuntime reads', () => {
  it('accepts a drawing nested as deep as the parser allows, and refuses what is not a tree of elements', async () => {
    const dir = themeWith({ [HERO]: `<svg ${NS}>${'<g>'.repeat(MAX_SLOT_SVG_DEPTH - 1)}${'</g>'.repeat(MAX_SLOT_SVG_DEPTH - 1)}</svg>` })
    const compiled = await compileTheme({ theme: discoverThemes([dir])[0]!, packageDigest: `sha256:${'a'.repeat(64)}`, code: false, coreBuild: 'declarative' })
    const runtime = JSON.parse(compiled.files.get('runtime.json')!.toString()) as RuntimeData
    const parse = (declarativeSlots: unknown): RuntimeData => parseRuntime(Buffer.from(JSON.stringify({ ...runtime, declarativeSlots })), compiled.digest)
    expect(runtime).toHaveProperty('declarativeSlots')
    const hero = runtime.declarativeSlots.ThemeHero![HERO]!
    expect(parse(runtime.declarativeSlots).declarativeSlots).toEqual(runtime.declarativeSlots)
    const refused: Array<[string, unknown]> = [
      ['no list of slots', undefined],
      ['a slot that is not one', { ThemeFoo: {} }],
      ['a path that is not a drawing', { ThemeHero: { '../ThemeHero.svg': hero } }],
      ['markup instead of a tree', { ThemeHero: { [HERO]: '<svg/>' } }],
      ['an element one level deeper', { ThemeHero: { [HERO]: { name: 'svg', attributes: {}, children: [hero] } } }],
      ['an extra field', { ThemeHero: { [HERO]: { ...hero, innerHTML: 'x' } } }],
      ['a value that is not text', { ThemeHero: { [HERO]: { ...hero, attributes: { width: 1 } } } }],
      ['a child that is not an element', { ThemeHero: { [HERO]: { ...hero, children: [null] } } }],
    ]
    for (const [name, slots] of refused) expect(() => parse(slots), name).toThrow(/^runtime\.json: declarativeSlots/)
  })
  /** Reads the fixture's `runtime.json` with other drawings in it. */
  async function reader(): Promise<(declarativeSlots: unknown) => RuntimeData> {
    const compiled = await compileTheme({ theme: discoverThemes([themeWith()])[0]!, packageDigest: `sha256:${'a'.repeat(64)}`, code: false, coreBuild: 'declarative' })
    const runtime = JSON.parse(compiled.files.get('runtime.json')!.toString()) as RuntimeData
    return declarativeSlots => parseRuntime(Buffer.from(JSON.stringify({ ...runtime, declarativeSlots })), compiled.digest)
  }

  it('refuses a stored drawing that the lists refuse, and one stored under another slot', async () => {
    const parse = await reader()
    const element = (name: string, attributes: Record<string, string> = {}, children: SlotSvgElement['children'] = []): SlotSvgElement => ({ name, attributes, children })
    const svg = (...children: SlotSvgElement['children']): SlotSvgElement => element('svg', { viewBox: '0 0 1 1' }, children)
    const SECRET = 'hostile-value'
    const refused: Array<[string, SlotSvgElement]> = [
      ['an element that is not listed', svg(element('script', {}, [SECRET]))],
      ['a name that is markup', svg(element(`g><script>${SECRET}</script><g`))],
      ['an attribute that is not listed', svg(element('rect', { onclick: SECRET }))],
      ['a key of the renderer', svg(element('rect', { innerHTML: SECRET }))],
      ['an attribute name that is two', svg(element('rect', { 'x="1" y': '1' }))],
      ['a value of another shape', svg(element('rect', { fill: `url(https://example.com/${SECRET})` }))],
      ['a value that ends its attribute', svg(element('rect', { 'aria-label': `"'/><script>${SECRET}</script>` }))],
      ['a value that adds an attribute', svg(element('rect', { 'aria-label': `"' class='${SECRET}` }))],
      ['a reference that leaves the file', svg(element('use', { href: `https://example.com/#${SECRET}` }))],
      ['a reference to an id it does not have', svg(element('use', { href: `#${SECRET}` }))],
      ['a reference to an element that holds one', svg(element('g', { id: 'a', fill: 'url(#b)' }), element('linearGradient', { id: 'b' }), element('use', { href: '#a' }))],
      ['an id twice', svg(element('g', { id: 'a' }), element('g', { id: 'a' }))],
      ['text outside title and desc', svg(SECRET)],
      ['text that is markup', svg(element('title', {}, [`</title><script>${SECRET}</script><title>`]))],
      ['a root that is not svg', element('g')],
      ['a second svg', svg(svg())],
      ['more elements than a file may hold', svg(...Array.from({ length: 2000 }, () => element('g')))],
    ]
    for (const [name, tree] of refused) {
      expect(() => parse({ ThemeHero: { [HERO]: tree } }), name).toThrow(/^runtime\.json: declarativeSlots/)
      expect(() => parse({ ThemeHero: { [HERO]: tree } }), name).not.toThrow(SECRET)
    }
    const drawing = svg(element('path', { d: 'M0 0' }))
    expect(parse({ ThemeHero: { [HERO]: drawing } }).declarativeSlots).toEqual({ ThemeHero: { [HERO]: drawing } })
    for (const [slot, path] of [['ThemeDivider', HERO], ['ThemeMark', 'slots/ThemeIllustration/1.svg'], ['ThemeIllustration', 'slots/ThemeIllustration.svg'], ['ThemeHero', `slots/${SECRET}.svg`]] as const) {
      expect(() => parse({ [slot]: { [path]: drawing } }), slot).toThrow(/^runtime\.json: declarativeSlots/)
      expect(() => parse({ [slot]: { [path]: drawing } }), slot).not.toThrow(SECRET)
    }
  })

  it('accepts every tree the parser returns: both quotes, a byte order mark, an XML declaration, and text a comment splits', async () => {
    const parse = await reader()
    const sources = [
      `\uFEFF<?xml version="1.0"?>\r\n<svg ${NS}\r\n  aria-label='a "b"' aria-description="it's">\r\n<title>One<!--x-->two<!--x--> three > 2 \uFFFD</title><g></g><g/></svg>`,
      `<svg ${NS}><desc>${'a<!--x-->'.repeat(800)}</desc></svg>`,
    ]
    for (const source of sources) {
      const result = parseSlotSvg(Buffer.from(source), HERO)
      const stored = { ThemeHero: { [HERO]: result.ok && result.tree } }
      expect(parse(stored).declarativeSlots).toEqual(stored)
    }
  })
})
