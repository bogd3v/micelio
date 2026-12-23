import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { brotliCompressSync, constants as zlib } from 'node:zlib'
import { bundleAsync } from 'lightningcss'
import { declarativeSlotFiles } from '../admission/plan'
import { withoutUndefined } from '../without-undefined'
import { DEFAULT_LAYOUT, FONT_ASSET_FILE, IMAGE_FILE, IMAGES_URL, SLOT_NAMES, URL_FUNCTIONS } from '../constants'
import { errorMessage } from '../fields'
import { cssUrls } from '../css-rules'
import { themeDisplay } from '../display-family'
import { readThemeFile } from '../files'
import { buildSegmentedCss } from '../modes'
import { buildContrastTable, buildPalette } from '../palette'
import { gzipDeterministic } from '../registry/gzip'
import { buildTokensCss } from '../tokens.mjs'
import { declarativeSlotOf, parseSlotSvg } from '../slot-svg'
import type { InstalledTheme, LayoutRegion } from '../types'
import { formatContractVersion, parseContractVersion } from '../version'
import { COMPILED_DIGEST, ENTRY_FILES, MAX_COMPILED_CSS_BYTES, MAX_MESSAGES_BYTES, PRECOMPRESSED, SERVE_PREFIX } from './constants'
import { InstallError } from './error'
import { LIGHTNINGCSS_TARGETS, compileKey, compiledDigest } from './key'
import { compileMessages, messageProblem } from './messages'
import type { LayoutCss, RuntimeData } from './types'

export { compileKey, compiledDigest } from './key'

/** A theme compiled in memory: the files of its store entry, before the integrity manifest. */
export interface CompiledTheme {
  /** The digest of the entry (`COMPILED_DIGEST`). */
  digest: string
  compileKey: string
  /** Every file by path under the entry, precompressed copies included, in a stable order. */
  files: Map<string, Buffer>
  /** Files skipped for not being a font or an image. */
  warnings: string[]
}

/** What `compileTheme` needs to know about the package behind the theme. */
export interface CompileInput {
  theme: InstalledTheme
  /** The digest of the package (or file tree) the theme was read from. */
  packageDigest: string
  /** Whether the theme ships code, as `runtime.json` says it. */
  code: boolean
  coreBuild: string
  /** The core's CSS of each layout variant; the stylesheet gets the ones the theme's `layout` chooses. */
  layoutCss?: LayoutCss
}

/** The layer each region's variant CSS goes in, in the order `main.css` imported them before the store carried them. */
const REGION_LAYERS: ReadonlyArray<readonly [LayoutRegion, string]> = [
  ['header', 'myc.layout'],
  ['footer', 'myc.layout'],
  ['home', 'myc.pages'],
  ['postList', 'myc.pages'],
  ['article', 'myc.pages'],
]

const LOCALE_FILE = /^([a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?)\.json$/
const VIRTUAL = { tokens: '.micelio-tokens.css', segmented: '.micelio-segmented.css', entry: '.micelio-entry.css' }

/** Every regular file under `dir` as a path with `/` separators, sorted; a symlink is an error and nothing is followed. */
function walk(dir: string, prefix = ''): string[] {
  const found: string[] = []
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const path = `${prefix}${entry.name}`
    if (entry.isSymbolicLink()) throw new Error(`${path} is a symlink; copy the file instead`)
    if (entry.isDirectory()) found.push(...walk(dir, `${path}/`))
    else if (entry.isFile()) found.push(path)
  }
  return found
}

/** Paths of a theme folder that a package would hold: fonts and images by their allowlists, in a stable order. */
function assetFiles(theme: InstalledTheme, folder: 'fonts' | 'images', pattern: RegExp, warnings: string[]): Array<[string, Buffer]> {
  const root = join(theme.dir, folder)
  if (!existsSync(root)) return []
  const files: Array<[string, Buffer]> = []
  for (const path of walk(root)) {
    if (!pattern.test(path)) {
      warnings.push(`${folder}/${path} is not ${folder === 'fonts' ? 'a font or a license (woff, woff2, txt)' : 'an image (png, jpg, webp, avif, gif, svg)'} and is not served`)
      continue
    }
    files.push([`${folder}/${path}`, readFileSync(join(root, path))])
  }
  return files
}

/** The entry stylesheet: each part in its named layer, in the order the Nuxt build imports them (ADR 0005, section 3). */
function themeEntry(theme: InstalledTheme, variants: string[]): string {
  const has = (file: string): boolean => existsSync(join(theme.dir, file))
  const slotsDir = join(theme.dir, 'slots')
  const slotFiles = existsSync(slotsDir) ? readdirSync(slotsDir).filter(file => file.endsWith('.css')).sort().map(file => `slots/${file}`) : []
  const layer = (file: string, name: string): string => `@import ${JSON.stringify(`./${file}`)} layer(${name});`
  return [
    ...['fonts.css', 'font-fallbacks.css'].filter(has).map(file => layer(file, 'myc.settings')),
    layer(VIRTUAL.tokens, 'myc.settings'),
    layer(VIRTUAL.segmented, 'myc.components'),
    ...variants,
    ...['theme.css', ...slotFiles].filter(has).map(file => layer(file, 'myc.theme')),
  ].join('\n')
}

/** Bundles a stylesheet's imports, lowers it for the core's targets and rewrites the theme's own URLs under `base`. */
async function bundleCss(theme: InstalledTheme, virtual: Map<string, string>, base: string): Promise<string> {
  const dir = resolve(theme.dir)
  const unrewritten = new Set<string>()
  // Fonts and images move under the entry; fragments stay; anything else is left and fails below
  const rewrite = (url: string): string => {
    if (url.startsWith('#')) return url
    if (url.startsWith('/fonts/')) return `${base}${url}`
    if (url.startsWith(`/${IMAGES_URL}/`)) return `${base}/images/${url.slice(IMAGES_URL.length + 2)}`
    unrewritten.add(url)
    return url
  }
  const result = await bundleAsync({
    filename: join(dir, VIRTUAL.entry),
    minify: true,
    targets: LIGHTNINGCSS_TARGETS,
    errorRecovery: false,
    resolver: {
      read(file) {
        const text = virtual.get(file)
        if (text !== undefined) return text
        const read = readThemeFile(dir, file)
        if ('problem' in read) throw new Error(read.problem)
        return read.text
      },
      resolve(specifier, from) {
        const target = resolve(dirname(from), specifier)
        if (target !== dir && !target.startsWith(dir + sep)) throw new Error(`@import "${specifier}" leaves the theme folder`)
        return target
      },
    },
    visitor: {
      Url: url => ({ ...url, url: rewrite(url.url) }),
      Image(image) {
        if (image.type !== 'image-set') return undefined
        return { ...image, value: { ...image.value, options: image.value.options.map(option => (option.image.type === 'url' ? { ...option, image: { ...option.image, value: { ...option.image.value, url: rewrite(option.image.value.url) } } } : option)) } }
      },
      // image-set() and similar inside custom properties are raw tokens: their strings are the URLs
      Function(fn) {
        if (!URL_FUNCTIONS.has(fn.name.toLowerCase())) return undefined
        return { type: 'function' as const, value: { ...fn, arguments: fn.arguments.map(token => (token.type === 'token' && token.value.type === 'string' ? { ...token, value: { ...token.value, value: rewrite(token.value.value) } } : token)) } }
      },
    },
  })
  const css = result.code.toString()
  const left = [...unrewritten, ...cssUrls(css, 'theme.css').filter(url => !url.startsWith('#') && !url.startsWith(`${base}/`))]
  if (left.length) throw new Error(`url(${left[0]}) is not under the theme's fonts/ or images/`)
  if (css.length > MAX_COMPILED_CSS_BYTES) throw new Error(`the stylesheet is ${css.length} bytes; the limit is ${MAX_COMPILED_CSS_BYTES}`)
  return css
}

/** Reads `i18n/<locale>.json`, checks the namespace and compiles the messages; returns them by locale. */
function themeMessages(theme: InstalledTheme): RuntimeData['messages'] {
  const dir = join(theme.dir, 'i18n')
  if (!existsSync(dir)) return {}
  const messages: RuntimeData['messages'] = {}
  for (const file of readdirSync(dir).sort()) {
    const locale = LOCALE_FILE.exec(file)?.[1]
    if (locale === undefined) throw new Error(`i18n/${file} is not a locale file (en.json, es.json, pt-BR.json…)`)
    const read = readThemeFile(theme.dir, join(dir, file))
    if ('problem' in read) throw new Error(read.problem)
    let parsed: unknown
    try {
      parsed = JSON.parse(read.text)
    } catch {
      throw new Error(`i18n/${file} is not valid JSON`)
    }
    const problem = messageProblem(parsed)
    if (problem !== null) throw new Error(`i18n/${file}: ${problem}`)
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- `messageProblem` answered null: an object whose values are strings or objects of the same kind
    messages[locale] = compileMessages(parsed as Parameters<typeof compileMessages>[0])
  }
  if (JSON.stringify(messages).length > MAX_MESSAGES_BYTES) throw new Error(`the messages are larger than ${MAX_MESSAGES_BYTES} bytes once compiled`)
  return messages
}

/** The slots the theme fills with files: the validated tree of each drawing, never its source. */
function declarativeSlots(theme: InstalledTheme): RuntimeData['declarativeSlots'] {
  const slots: RuntimeData['declarativeSlots'] = {}
  if (!existsSync(join(theme.dir, 'slots'))) return slots
  const paths = walk(join(theme.dir, 'slots')).map(path => `slots/${path}`)
  for (const path of paths) {
    const owner = declarativeSlotOf(path)
    const slot = SLOT_NAMES.find(name => name === owner)
    if (slot === undefined) continue
    const result = parseSlotSvg(readFileSync(join(theme.dir, path)), path)
    if (!result.ok) throw new Error(result.failure.message)
    slots[slot] = { ...slots[slot], [path]: result.tree }
  }
  // The one slot CSS alone can fill; beside a component the same file is the component's
  if (paths.includes('slots/ThemeProgressMarker.css') && !paths.includes('slots/ThemeProgressMarker.vue')) slots.ThemeProgressMarker ??= {}
  return slots
}

/** Every file that fills a slot, by path, with its size: the ones the admission report lists (`declarativeSlotFiles`) and the components. */
function slotFiles(theme: InstalledTheme): RuntimeData['slotFiles'] {
  const declarative = declarativeSlotFiles(theme)
  const entries = SLOT_NAMES.flatMap((slot) => {
    const component = `slots/${slot}.vue`
    return [
      ...declarative.filter(entry => entry.slot === slot).map(({ file, bytes }) => [file, { slot, bytes }] as const),
      ...(existsSync(join(theme.dir, component)) ? [[component, { slot, bytes: statSync(join(theme.dir, component)).size }] as const] : []),
    ]
  })
  return Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1)))
}

/** Adds `<path>.gz` and `<path>.br` for each text file; gzip has no timestamp and brotli fixed parameters, so the bytes are stable. */
function precompressed(files: Map<string, Buffer>): Map<string, Buffer> {
  const all = new Map(files)
  for (const [path, data] of files) {
    if (!PRECOMPRESSED.test(path)) continue
    all.set(`${path}.gz`, gzipDeterministic(data))
    all.set(`${path}.br`, brotliCompressSync(data, { params: { [zlib.BROTLI_PARAM_QUALITY]: 11, [zlib.BROTLI_PARAM_SIZE_HINT]: data.length } }))
  }
  return new Map([...all].sort(([a], [b]) => (a < b ? -1 : 1)))
}

/**
 * Compiles a validated theme into the files of a store entry: `theme.css`, `sections.css`, `runtime.json`, `fonts/` and `images/`, with gzip and brotli copies of each text file.
 *
 * @remarks
 * Nothing from the theme is executed or imported: its CSS is parsed, its messages compiled to an AST and its fonts and images copied
 * as bytes. The result depends only on the theme's bytes, the core build and the compiler (`compileKey`), so compiling twice gives
 * the same bytes. A declarative slot file is stored as the tree its parser returns. The `url()` of the theme's CSS are rewritten under
 * `/_t/<digest>/` on the parsed tree, and one that is left over fails the compile.
 *
 * @throws `InstallError` with the rule `css`, `url`, `messages`, `assets` or `validation` naming what failed.
 */
export async function compileTheme({ theme, packageDigest, code, coreBuild, layoutCss = {} }: CompileInput): Promise<CompiledTheme> {
  const subject = withoutUndefined({ id: theme.id, version: theme.manifest.version, digest: packageDigest })
  const key = compileKey(coreBuild)
  const digest = compiledDigest(packageDigest, key)
  if (!COMPILED_DIGEST.test(digest)) throw new InstallError('compile', subject, 'the digest of the entry is malformed')
  const base = `${SERVE_PREFIX}/${digest}`
  const dir = resolve(theme.dir)
  const virtual = new Map([
    [join(dir, VIRTUAL.tokens), buildTokensCss(theme.manifest)],
    [join(dir, VIRTUAL.segmented), buildSegmentedCss(theme.manifest.modes)],
  ])
  // The variant each region uses, from the theme's `layout` (the first variant of a region when it names none)
  const variants = REGION_LAYERS.flatMap(([region, layerName]) => {
    const name = theme.manifest.layout?.[region] ?? DEFAULT_LAYOUT[region]
    const css = layoutCss[region]?.[name]
    if (css === undefined) return []
    const file = `.micelio-layout-${region}-${name}.css`
    virtual.set(join(dir, file), css)
    return [`@import ${JSON.stringify(`./${file}`)} layer(${layerName});`]
  })
  const files = new Map<string, Buffer>()
  const warnings: string[] = []
  const stylesheet = async (entry: string, name: string): Promise<Buffer> => {
    virtual.set(join(dir, VIRTUAL.entry), entry)
    try {
      return Buffer.from(await bundleCss(theme, virtual, base))
    } catch (error) {
      const message = errorMessage(error)
      throw new InstallError(message.startsWith('url(') ? 'url' : 'css', subject, `${name}: ${message.replaceAll(dir, '.')}`, { cause: error })
    }
  }
  files.set(ENTRY_FILES.theme, await stylesheet(themeEntry(theme, variants), ENTRY_FILES.theme))
  if (existsSync(join(dir, 'sections.css'))) files.set(ENTRY_FILES.sections, await stylesheet('@import "./sections.css" layer(myc.theme);', ENTRY_FILES.sections))
  let messages: RuntimeData['messages']
  try {
    messages = themeMessages(theme)
  } catch (error) {
    throw new InstallError('messages', subject, errorMessage(error).replaceAll(dir, '.'), { cause: error })
  }
  try {
    for (const [path, data] of [...assetFiles(theme, 'fonts', FONT_ASSET_FILE, warnings), ...assetFiles(theme, 'images', IMAGE_FILE, warnings)]) files.set(path, data)
  } catch (error) {
    throw new InstallError('assets', subject, errorMessage(error), { cause: error })
  }
  let drawings: RuntimeData['declarativeSlots']
  let filled: RuntimeData['slotFiles']
  try {
    drawings = declarativeSlots(theme)
    filled = slotFiles(theme)
  } catch (error) {
    throw new InstallError('validation', subject, errorMessage(error), { cause: error })
  }
  const { manifest } = theme
  const palette = buildPalette(manifest)
  for (const { mode, reason } of palette.skipped) warnings.push(`mode "${mode}" is left out of the palette (${reason})`)
  const runtime: RuntimeData = withoutUndefined({
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    digest,
    packageDigest,
    contract: formatContractVersion(parseContractVersion(manifest.contract)!),
    code,
    modes: manifest.modes.map(({ id, scheme, name }) => withoutUndefined({ id, scheme, name })),
    fonts: (manifest.fonts ?? []).map(font => ({ ...font, url: `${base}/fonts/${font.file}` })),
    images: Object.fromEntries(Object.entries(manifest.images ?? {}).map(([role, file]) => [role, `${base}/images/${file}`])),
    layout: { ...DEFAULT_LAYOUT, ...manifest.layout },
    slots: manifest.slots ?? {},
    declarativeSlots: drawings,
    slotFiles: filled,
    mark: manifest.mark,
    mermaid: manifest.mermaid ?? {},
    display: themeDisplay(manifest),
    palette: { modes: palette.modes, rules: palette.rules },
    contrast: buildContrastTable(manifest),
    messages,
  })
  files.set(ENTRY_FILES.runtime, Buffer.from(JSON.stringify(runtime)))
  return { digest, compileKey: key, files: precompressed(files), warnings }
}
