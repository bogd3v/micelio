import { afterEach, describe, expect, it } from 'vitest'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkTheme } from '../modules/theme/check'
import { loadHooks } from '../modules/theme/hooks'
import { buildPackage } from '../modules/theme/registry/build'
import { UnpackError } from '../modules/theme/registry/error'
import { unpackOwnTheme, unpackTheme } from '../modules/theme/registry/unpack'
import { discoverThemes } from '../modules/theme/themes'
import { packageOf } from './fixtures/tar'

// The unpack reads a declarative slot file with its own parser and every other .svg with the package SVG check
// (bogd3v/micelio#1068; ADR 0005, section 4, amendment of 2026-12-01, point 3)

const ROOT = process.cwd()
const NS = 'xmlns="http://www.w3.org/2000/svg"'
const HERO = 'slots/ThemeHero.svg'

/** The structure of the hero of `cartel`: shapes colored by class, and a pattern fill inside a group with a clip path. */
const CLIPPED_HERO = `<svg ${NS} class="hero-art" viewBox="0 0 600 600" role="img" aria-label="Sunset">
  <defs>
    <pattern id="tone" class="hero-tone" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="7" cy="7" r="1.8"/></pattern>
    <clipPath id="sun"><circle cx="340" cy="270" r="200"/></clipPath>
  </defs>
  <g clip-path="url(#sun)"><rect x="140" y="70" width="400" height="70" fill="url(#tone)"/></g>
  <circle class="hero-disc" cx="196" cy="372" r="118" aria-hidden="true"/>
</svg>
`

/** The message of the `UnpackError` a package made by hand, without the packer, fails with. */
function refusal(path: string, source: string): string {
  try {
    unpackOwnTheme(packageOf({ [path]: source }))
  } catch (error) {
    if (!(error instanceof UnpackError)) throw error
    expect({ rule: error.rule, path: error.path }).toEqual({ rule: 'svg', path })
    return error.message
  }
  throw new Error('the package was accepted')
}

describe('the SVG files of a package', () => {
  const scratch: string[] = []
  afterEach(() => {
    for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  it('packs and unpacks a declarative slot with class, role, aria-* and a pattern fill inside a clipped group', () => {
    const parent = mkdtempSync(join(tmpdir(), 'slot-svg-package-'))
    scratch.push(parent)
    const dir = join(parent, 'declarative-slots')
    cpSync(join(ROOT, 'test/fixtures/declarative-slots'), dir, { recursive: true })
    writeFileSync(join(dir, HERO), CLIPPED_HERO)
    const [theme] = discoverThemes([dir])
    if (!theme) throw new Error(`no theme in ${dir}`)
    const hooks = loadHooks(join(ROOT, 'app'))
    expect(checkTheme(theme, hooks).errors).toEqual([])
    const built = buildPackage(theme, hooks)
    const unpacked = unpackTheme(built.tgz, { digest: built.digest, manifest: JSON.stringify(built.manifest) })
    expect(Buffer.from(unpacked.files.get(HERO) ?? []).toString()).toBe(CLIPPED_HERO)
  })

  it('refuses in the unpack a declarative slot with a refused construct, naming the file, the line and the construct', () => {
    const onLine3 = (body: string): string => `<svg ${NS}>\n  <g>\n  ${body}\n  </g>\n</svg>\n`
    for (const path of [HERO, 'slots/ThemeHero.compact.svg', 'slots/ThemeIllustration/1.svg']) {
      expect(refusal(path, onLine3('<script>alert(1)</script>'))).toBe(`svg: ${path}: line 3: the element <script> is not on the list of a declarative slot`)
      expect(refusal(path, onLine3('<foreignObject/>'))).toBe(`svg: ${path}: line 3: the element <foreignObject> is not on the list of a declarative slot`)
      expect(refusal(path, onLine3('<rect onclick="alert(1)"/>'))).toBe(`svg: ${path}: line 3: the attribute onclick is not on the list of a declarative slot`)
      expect(refusal(path, onLine3('<use href="https://example.com/a.svg#x"/>'))).toBe(`svg: ${path}: line 3: the attribute href points outside the file; only #id of the same file is accepted`)
    }
  })

  it('keeps an image with a class attribute refused', () => {
    const source = `<svg ${NS}><rect class="disc" width="1" height="1"/></svg>`
    expect(unpackOwnTheme(packageOf({ [HERO]: source })).files.has(HERO)).toBe(true)
    for (const path of ['images/a.svg', 'images/ThemeHero.svg', 'images/slots/ThemeHero.svg']) {
      expect(refusal(path, source)).toBe(`svg: ${path}: has the attribute class, which is not on the list`)
    }
  })
})
