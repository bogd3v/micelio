import { cpSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ThemeContents } from '../app/interfaces/theme'
import { installTheme } from '../modules/theme/install/install'
import { parseRuntime } from '../modules/theme/install/runtime'
import { loadEntrySync } from '../modules/theme/install/store'
import type { RuntimeData } from '../modules/theme/install/types'
import { buildPackage } from '../modules/theme/registry/build'
import { parseSlotSvg } from '../modules/theme/slot-svg'
import { discoverThemes } from '../modules/theme/themes'
import { startThemeSwitch } from '../server/lib/themeSwitch/boot'
import type { StartedSwitch } from '../server/lib/themeSwitch/boot'
import { shippedContents } from '../server/lib/themeContents'
import { setThemeCatalogue, themeContents } from '../server/utils/activeTheme'
import { startRegistry, stubBundle, TEST_IDENTITY } from './fixtures/registry'
import type { FakeRegistry } from './fixtures/registry'
import { builtInStore, cleanup, CORE, HOOKS, packaged, ROOT, scratch } from './fixtures/themeSwitch'

// What `GET /api/theme/contents` answers, over the server's own wiring (boot.ts) and a deployment store; the stand-in bundles replace Sigstore's offline verification.
vi.mock('../modules/theme/registry/attestation', async (original) => {
  const actual = await original<typeof import('../modules/theme/registry/attestation')>()
  const { stubVerifier } = await import('./fixtures/registry')
  return { ...actual, verifyBundle: stubVerifier }
})

const IDENTITY = `issuer=${TEST_IDENTITY.issuer},package=${TEST_IDENTITY.packages},index=${TEST_IDENTITY.index}`
const DRAWN = join(ROOT, 'test/fixtures/declarative-slots')
/** `ink` of the one mode of the fixture. */
const INK = '#2b1a13'
const registries: FakeRegistry[] = []

afterEach(async () => {
  await Promise.all(registries.splice(0).map(fake => fake.close()))
  cleanup()
})

function write(dir: string, path: string, text: string): void {
  mkdirSync(join(dir, path, '..'), { recursive: true })
  writeFileSync(join(dir, path), text)
}

/** The fixture with a file per slot, copied, changed by `edit`, packed and installed into `store` as a server install leaves it. */
async function install(store: string, edit?: (dir: string) => void): Promise<{ digest: string, entry: string }> {
  const dir = join(scratch(), 'declarative-slots')
  cpSync(DRAWN, dir, { recursive: true })
  edit?.(dir)
  const built = buildPackage(discoverThemes([dir])[0]!, HOOKS)
  const pin = { id: built.manifest.id, version: built.manifest.version, digest: built.digest }
  const result = await installTheme({ kind: 'package', data: built.tgz, pin, attestation: stubBundle(TEST_IDENTITY.packages, built.digest.slice(7)) }, { storeDir: store, hooks: HOOKS, coreBuild: CORE, layoutCss: {} })
  return { digest: built.digest, entry: result.digest }
}

/** The server's switch over the test image's built-in store and the deployment store `store`, with its catalogue refreshed once. */
async function boot(store: string): Promise<StartedSwitch> {
  const fake = await startRegistry()
  registries.push(fake)
  const started = startThemeSwitch({
    builtInDir: await builtInStore(),
    configured: '',
    env: { MICELIO_THEME_INSTALL: 'false', MICELIO_THEME_STORE: store, MICELIO_THEME_REGISTRY: fake.registry, MICELIO_THEME_REGISTRY_IDENTITY: IDENTITY },
    onSwitch: () => undefined,
    warn: () => undefined,
  })
  await started.ready
  await started.catalogue.refresh()
  return started
}

/** The contents of the fixture installed after `edit`. */
async function contentsOf(edit?: (dir: string) => void): Promise<ThemeContents> {
  const store = scratch()
  await install(store, edit)
  return (await boot(store)).catalogue.contents('declarative-slots', '1.0.0')!
}

/** The SVG source of a `data:` URL of an image. */
function decoded(image: string): string {
  const prefix = 'data:image/svg+xml;base64,'
  expect(image.startsWith(prefix)).toBe(true)
  return Buffer.from(image.slice(prefix.length), 'base64').toString('utf8')
}

/** The attributes of the root of the image of `file`, as `parseSlotSvg` reads them. */
function rootOf(contents: ThemeContents, file: string): Record<string, string> {
  const drawing = contents.drawings.find(found => found.file === file)!
  const result = parseSlotSvg(Buffer.from(decoded(drawing.image)), file)
  if (!result.ok) throw new Error(result.failure.message)
  return result.tree.attributes
}

const FILES: Array<[slot: string, file: string]> = [
  ['ThemeMark', 'slots/ThemeMark.svg'],
  ['ThemeHero', 'slots/ThemeHero.compact.svg'],
  ['ThemeHero', 'slots/ThemeHero.svg'],
  ['ThemeDivider', 'slots/ThemeDivider.svg'],
  ['ThemeEmptyState', 'slots/ThemeEmptyState.svg'],
  ['ThemeIllustration', 'slots/ThemeIllustration/1.svg'],
  ['ThemeIllustration', 'slots/ThemeIllustration/2.svg'],
  ['ThemeProgressMarker', 'slots/ThemeProgressMarker.svg'],
  ['ThemeSupportArt', 'slots/ThemeSupportArt.svg'],
]

describe('what an installed theme ships', () => {
  it('answers each drawing as an SVG image written from its tree', async () => {
    const store = scratch()
    const { digest } = await install(store, (dir) => {
      const mark = join(dir, 'slots/ThemeMark.svg')
      writeFileSync(mark, readFileSync(mark, 'utf8').replace('<circle', '<!-- a comment of the file --><circle'))
    })
    const contents = (await boot(store)).catalogue.contents('declarative-slots', '1.0.0')!
    expect(contents).toMatchObject({ id: 'declarative-slots', version: '1.0.0', packageDigest: digest })
    expect(contents.drawings.map(({ slot, file }) => [slot, file])).toEqual(FILES)
    for (const [, file] of FILES) expect(rootOf(contents, file).color, file).toBe(INK)
    const mark = decoded(contents.drawings[0]!.image)
    expect(mark).toContain('<circle')
    expect(mark).not.toContain('a comment of the file')
  })

  it('answers the font families and the languages of the theme', async () => {
    const contents = await contentsOf((dir) => {
      const manifest = JSON.parse(readFileSync(join(dir, 'theme.json'), 'utf8')) as Record<string, unknown>
      const fonts = [{ family: 'Fraunces', file: 'one.woff2' }, { family: 'Fraunces', file: 'two.woff2' }, { family: 'Bitter', file: 'three.woff2' }]
      writeFileSync(join(dir, 'theme.json'), JSON.stringify({ ...manifest, fonts }))
      for (const { file } of fonts) cpSync(join(ROOT, 'themes/starter/fonts/fraunces-latin-var.woff2'), join(dir, 'fonts', file))
      for (const locale of ['es', 'en']) write(dir, `i18n/${locale}.json`, JSON.stringify({ theme: { greeting: 'a' } }))
    })
    expect(contents.fonts).toEqual(['Fraunces', 'Bitter'])
    expect(contents.languages).toEqual(['en', 'es'])
  })

  it('adds the SVG namespace to a drawing that declares none', async () => {
    const contents = await contentsOf((dir) => {
      write(dir, 'slots/ThemeDivider.svg', '<svg viewBox="0 0 120 8"><path d="M0 4h120"/></svg>')
    })
    expect(rootOf(contents, 'slots/ThemeDivider.svg').xmlns).toBe('http://www.w3.org/2000/svg')
  })

  it('keeps a colour the file sets on its root, and gives the theme\'s colour to currentColor', async () => {
    const contents = await contentsOf((dir) => {
      const svg = (color: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 8" color="${color}"><path d="M0 4h120"/></svg>`
      write(dir, 'slots/ThemeDivider.svg', svg('#ff0000'))
      write(dir, 'slots/ThemeMark.svg', svg('currentColor'))
      write(dir, 'slots/ThemeEmptyState.svg', svg('currentcolor'))
      write(dir, 'slots/ThemeSupportArt.svg', svg('inherit').replace('0 0 120 8', '0 0 120 100'))
      write(dir, 'slots/ThemeHero.svg', svg('Unset'))
    })
    expect(rootOf(contents, 'slots/ThemeDivider.svg').color).toBe('#ff0000')
    expect(rootOf(contents, 'slots/ThemeMark.svg').color).toBe(INK)
    expect(rootOf(contents, 'slots/ThemeEmptyState.svg').color).toBe(INK)
    expect(rootOf(contents, 'slots/ThemeSupportArt.svg').color).toBe(INK)
    expect(rootOf(contents, 'slots/ThemeHero.svg').color).toBe(INK)
  })

  it('answers no image for a marker of CSS alone or for a slot component', async () => {
    const store = scratch()
    await install(store, (dir) => {
      rmSync(join(dir, 'slots/ThemeProgressMarker.svg'))
      write(dir, 'slots/ThemeProgressMarker.css', '.marker { color: red }\n')
    })
    const { catalogue } = await boot(store)
    expect(catalogue.contents('declarative-slots', '1.0.0')!.drawings.map(drawing => drawing.slot)).not.toContain('ThemeProgressMarker')
    // The starter's mark is a component; its empty state is a drawing
    const starter = catalogue.contents('starter', '0.1.0')!
    expect(starter.drawings.map(drawing => drawing.file)).toEqual(['slots/ThemeEmptyState.svg'])
  })

  /** The parsed `runtime.json` of the fixture as the store compiles it. */
  async function compiled(): Promise<RuntimeData> {
    const store = scratch()
    const { entry } = await install(store)
    return parseRuntime(loadEntrySync(store, entry)!.files.get('runtime.json')!, entry)
  }

  it('lists the drawings of a slot by path, whatever the order of the entry', async () => {
    const runtime = await compiled()
    const reversed = Object.fromEntries(Object.entries(runtime.declarativeSlots).map(([slot, drawings]) => [slot, Object.fromEntries(Object.entries(drawings).reverse())]))
    expect(shippedContents({ ...runtime, declarativeSlots: reversed }).drawings.map(({ slot, file }) => [slot, file])).toEqual(FILES)
  })

  it('sets no colour when the palette has no first mode', async () => {
    const runtime = await compiled()
    const images = shippedContents({ ...runtime, palette: { ...runtime.palette, modes: {} } }).drawings
    expect(images).toHaveLength(FILES.length)
    for (const { image } of images) expect(decoded(image)).not.toContain(' color=')
  })

  it('answers the built-in theme when both stores hold the same id and version', async () => {
    const store = scratch()
    const pkg = packaged('starter', undefined, '0.1.0')
    await installTheme({ kind: 'package', data: pkg.data, pin: pkg.pin, attestation: stubBundle(TEST_IDENTITY.packages, pkg.pin.digest.slice(7)) }, { storeDir: store, hooks: HOOKS, coreBuild: CORE, layoutCss: {} })
    const { catalogue } = await boot(store)
    const listed = catalogue.current().installed.filter(theme => theme.id === 'starter')
    expect(listed.map(theme => theme.store)).toEqual(['built-in', 'deployment'])
    const contents = catalogue.contents('starter', '0.1.0')!
    expect(contents.packageDigest).toBe(listed[0]!.packageDigest)
    // The copy in the deployment store has no slots, so no drawing
    expect(contents.drawings.map(drawing => drawing.file)).toEqual(['slots/ThemeEmptyState.svg'])
  })

  it('answers from the catalogue of the process, and throws before the plugin has recorded one', async () => {
    expect(() => themeContents('starter', '0.1.0')).toThrow('The theme catalogue is not loaded')
    const { catalogue } = await boot(scratch())
    setThemeCatalogue(catalogue)
    expect(themeContents('starter', '0.1.0')).toEqual(catalogue.contents('starter', '0.1.0'))
    expect(themeContents('starter', '0.1.0')).not.toBeNull()
  })

  it('answers nothing for a theme the catalogue does not list', async () => {
    const store = scratch()
    const { digest } = await install(store)
    const { catalogue, themeSwitch } = await boot(store)
    expect(catalogue.contents('nothing', '1.0.0')).toBeNull()
    expect(catalogue.contents('declarative-slots', '1.0.1')).toBeNull()
    expect(catalogue.contents('declarative-slots', '1.0.0')?.packageDigest).toBe(digest)
    // A list of installed themes without it takes it out of the catalogue
    themeSwitch.observe({ installed: [] })
    await vi.waitFor(() => expect(catalogue.contents('declarative-slots', '1.0.0')).toBeNull(), { timeout: 10_000 })
  })
})
