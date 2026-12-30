import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { copyServed, setupAssets } from '../modules/theme/assets'
import { FONT_ASSET_FILE } from '../modules/theme/constants'
import type { ThemeContext } from '../modules/theme/types'

const ctx = { id: 'sample' } as unknown as ThemeContext

function fonts(files: string[]): { source: string, target: string } {
  const root = mkdtempSync(join(tmpdir(), 'myc-fonts-'))
  const source = join(root, 'fonts')
  mkdirSync(source)
  for (const file of files) writeFileSync(join(source, file), 'x')
  return { source, target: join(root, 'out', 'fonts') }
}

describe('serving a theme\'s fonts', () => {
  it('copies woff, woff2 and license (.txt) files only', () => {
    const { source, target } = fonts(['a.woff2', 'b.woff', 'OFL.txt', 'c.ttf', 'd.woff2.map', 'e.html', 'f.svg'])
    copyServed(ctx, source, target, 'fonts', FONT_ASSET_FILE, 'a font')
    expect(readdirSync(target).sort()).toEqual(['OFL.txt', 'a.woff2', 'b.woff'])
  })

  it('rejects a symlink, even to a font', () => {
    const { source, target } = fonts(['a.woff2'])
    symlinkSync(join(source, 'a.woff2'), join(source, 'link.woff2'))
    expect(() => copyServed(ctx, source, target, 'fonts', FONT_ASSET_FILE, 'a font')).toThrow('Theme "sample": sample/fonts/link.woff2 is a symlink; copy the file instead')
  })

  it('clears a previous copy, and serves nothing when the theme has no fonts folder', () => {
    const { source, target } = fonts(['a.woff2'])
    copyServed(ctx, source, target, 'fonts', FONT_ASSET_FILE, 'a font')
    copyServed(ctx, join(source, 'missing'), target, 'fonts', FONT_ASSET_FILE, 'a font')
    expect(existsSync(target)).toBe(false)
  })
})

describe('serving the images of a build', () => {
  /** Sets up a theme with one image, as a process that loads Nuxt does. `generate` is the hook the build calls after it empties the build folder. */
  function setUp(root: string, id: string, image: string, load: { buildId: string, _prepare?: boolean }): { dirs: string[], generate: (() => void) | undefined } {
    const dir = join(root, 'themes', id)
    mkdirSync(join(dir, 'images'), { recursive: true })
    writeFileSync(join(dir, 'images', image), 'x')
    const hooks: Record<string, () => void> = {}
    const options: { image?: { dirs: string[] } } = { rootDir: root, srcDir: root, buildDir: join(root, 'build'), ...load } as object
    function hook(name: string, run: () => void): void {
      hooks[name] = run
    }
    setupAssets({ id, dir, roots: [], nuxt: { options, hook } } as unknown as ThemeContext)
    return { dirs: options.image?.dirs ?? [], generate: hooks['app:templatesGenerated'] }
  }

  // Vitest loads Nuxt with the starter theme in the build folder of `nuxt build` (bogd3v/micelio#1223)
  it('keeps a build\'s images when another process sets up another theme in the same build folder', () => {
    const root = mkdtempSync(join(tmpdir(), 'myc-images-'))
    const build = setUp(root, 'first', 'bird.png', { buildId: 'build' })
    rmSync(join(root, 'build'), { recursive: true })
    build.generate?.()
    setUp(root, 'second', 'favicon.svg', { buildId: 'test' })
    expect(build.dirs.map(dir => existsSync(join(dir, 'theme/images/bird.png')))).toEqual([true])
  })

  it('copies no image for nuxt prepare and type checks', () => {
    const root = mkdtempSync(join(tmpdir(), 'myc-images-'))
    expect(setUp(root, 'first', 'bird.png', { buildId: 'types', _prepare: true }).dirs).toEqual([])
    expect(existsSync(join(root, 'build'))).toBe(false)
  })
})
