import { afterEach, describe, expect, it, vi } from 'vitest'
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { InstallError } from '../modules/theme/install/error'
import { installTheme } from '../modules/theme/install/install'
import { createRegistry } from '../modules/theme/registry/client'
import { RegistryError } from '../modules/theme/registry/error'
import { installIsolated } from '../modules/theme/install/isolated'
import { loadBuiltInTheme } from '../server/lib/builtInStore'
import { readTiers } from '../server/lib/themeSwitch/tiers'
import { PREVIOUS_SERVED_MS } from '../server/lib/themeSwitch/constants'
import { digestOf, startRegistry, stubVerifier, TEST_IDENTITY } from './fixtures/registry'
import type { FakeRegistry } from './fixtures/registry'
import { noise } from './fixtures/tar'
import type { ThemePin } from '../modules/theme/registry/types'
import { cleanup, installFor, packaged, publishAll, repacked, rig, ROOT, STARTER_PINNED } from './fixtures/themeSwitch'
import type { Rig } from './fixtures/themeSwitch'

const registries: FakeRegistry[] = []

async function registry(): Promise<FakeRegistry> {
  const fake = await startRegistry()
  registries.push(fake)
  return fake
}

afterEach(async () => {
  await Promise.all(registries.splice(0).map(fake => fake.close()))
  cleanup()
})

/** Whether the fake registry was asked for a package (a blob or a manifest of a theme), not only the index. */
function downloaded(fake: FakeRegistry): boolean {
  // A package's tag is its semver; the index is `v1`
  return fake.seen.some(request => /\/manifests\/\d/.test(request.path))
}

async function observed(r: Rig, raw: Parameters<Rig['themeSwitch']['observe']>[0]): Promise<void> {
  r.themeSwitch.observe(raw)
  await r.settle()
}

describe('the theme the site settings name', () => {
  it('switches to a theme built into the image by its id, and back to the default when the settings name none', async () => {
    const r = await rig({ install: null })
    const first = r.themeSwitch.active()
    expect(first.runtime.id).toBe('minimal')
    await observed(r, { themeId: 'starter' })
    expect(r.themeSwitch.active().runtime.id).toBe('starter')
    expect(r.switches).toHaveLength(1)
    expect(r.switches[0]).toEqual({ from: first.runtime.digest, to: r.themeSwitch.active().runtime.digest })
    await observed(r, {})
    expect(r.themeSwitch.active()).toBe(first)
    expect(r.themeSwitch.status().requested).toBeNull()
    expect(r.themeSwitch.status().error).toBeNull()
  })

  it('serves the digest of the theme it replaced for an hour, then drops it, and keeps the last good one and only the last two retired', async () => {
    const fake = await registry()
    const [one, two, three] = [packaged('one'), packaged('two'), packaged('three')] as const
    publishAll(fake, [one, two, three])
    const r = await rig({ registry: fake })
    const digests: string[] = [r.themeSwitch.active().runtime.digest]
    for (const { pin } of [one, two, three]) {
      await observed(r, { themeId: pin.id, themeVersion: pin.version, themeDigest: pin.digest })
      digests.push(r.themeSwitch.active().runtime.digest)
    }
    const [minimal, first, second, third] = digests as [string, string, string, string]
    expect(r.themeSwitch.served(third)?.runtime.id).toBe('three')
    expect(r.themeSwitch.served(second)?.runtime.id).toBe('two')
    expect(r.themeSwitch.served(first)?.runtime.id).toBe('one')
    // Only the last two are retired, and the digest that is not served is the one that went first
    expect(r.themeSwitch.served(minimal)).toBeUndefined()
    expect(r.themeSwitch.served('0'.repeat(64))).toBeUndefined()
    expect(r.themeSwitch.status().lastGood?.id).toBe('two')
    r.clock.now += PREVIOUS_SERVED_MS - 1
    expect(r.themeSwitch.served(first)?.runtime.id).toBe('one')
    r.clock.now += 2
    // Past the hour the retired digests go; the last good one stays
    expect(r.themeSwitch.served(first)).toBeUndefined()
    expect(r.themeSwitch.served(second)?.runtime.id).toBe('two')
    expect(r.themeSwitch.served(third)?.runtime.id).toBe('three')
  })

  it('reports an id the image does not have and keeps the current theme', async () => {
    const r = await rig({ install: null })
    const before = r.themeSwitch.active()
    await observed(r, { themeId: 'nope' })
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.switches).toEqual([])
    expect(r.themeSwitch.status().requested).toEqual({ id: 'nope' })
    expect(r.themeSwitch.status().error).toMatchObject({ rule: 'unknown', message: expect.stringContaining('"nope" is not built into this image') })
    expect(r.warnings).toHaveLength(1)
  })

  it('logs an invalid pin once and ignores it, whatever its shape, without a request or a path', async () => {
    const fake = await registry()
    const r = await rig({ registry: fake })
    const before = r.themeSwitch.active()
    const digest = `sha256:${'a'.repeat(64)}`
    const invalid = [
      { themeId: '../etc', themeVersion: '1.0.0', themeDigest: digest },
      { themeId: 'UPPER', themeVersion: '1.0.0', themeDigest: digest },
      { themeId: 'good', themeVersion: 'latest', themeDigest: digest },
      { themeId: 'good', themeVersion: '1.0.0', themeDigest: 'sha256:xyz' },
      { themeId: 'good', themeVersion: '1.0.0+build', themeDigest: digest },
      { themeId: 'good', themeVersion: '1.0.0' },
      { themeId: 'good', themeDigest: digest },
      { themeVersion: '1.0.0', themeDigest: digest },
    ]
    for (const raw of invalid) {
      await observed(r, raw)
      expect(r.themeSwitch.active(), JSON.stringify(raw)).toBe(before)
      expect(r.themeSwitch.status().error?.rule, JSON.stringify(raw)).toBe('pin')
    }
    expect(r.warnings).toHaveLength(invalid.length)
    // The same invalid pin again is not logged again
    await observed(r, invalid.at(-1)!)
    expect(r.warnings).toHaveLength(invalid.length)
    expect(fake.seen).toEqual([])
    expect(r.switches).toEqual([])
    expect(r.persisted).toEqual([])
  })

  it('is one state: the status, the active theme and the served digests agree during and after a switch', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample])
    const r = await rig({ registry: fake })
    const before = r.themeSwitch.active()
    r.themeSwitch.observe({ themeId: sample.pin.id, themeVersion: sample.pin.version, themeDigest: sample.pin.digest })
    // Not waited for: the request path sees the old theme in full until the new one is complete
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.themeSwitch.status().active.digest).toBe(before.runtime.digest)
    expect(r.themeSwitch.status().requested).toEqual(sample.pin)
    await r.settle()
    const after = r.themeSwitch.active()
    expect(after.runtime.id).toBe('sample')
    expect(r.themeSwitch.status().active).toMatchObject({ id: 'sample', digest: after.runtime.digest, packageDigest: sample.pin.digest })
    expect(r.themeSwitch.served(before.runtime.digest)).toBe(before)
    expect(r.switches).toEqual([{ from: before.runtime.digest, to: after.runtime.digest }])
    expect(r.persisted).toEqual([{ active: sample.pin, lastGood: null }])
  })
})

describe('a theme from the registry', () => {
  it('installs a data-only package of an allowed tier, checks its attestation and activates it', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample])
    const r = await rig({ registry: fake })
    await observed(r, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    expect(r.themeSwitch.active().runtime.id).toBe('sample')
    expect(r.themeSwitch.status().error).toBeNull()
    expect(existsSync(join(r.deployment, 'v1/entries', r.themeSwitch.active().runtime.digest))).toBe(true)
    expect(existsSync(join(r.deployment, 'v1/packages', sample.pin.digest.slice(7), 'attestation.json')) || readdirSync(join(r.deployment, 'v1/packages', sample.pin.digest.slice(7))).length > 1).toBe(true)
  })

  it('keeps the current theme and says so when the digest in the settings is not the one the registry lists', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample])
    const r = await rig({ registry: fake })
    const before = r.themeSwitch.active()
    await observed(r, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: `sha256:${'b'.repeat(64)}` })
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.themeSwitch.status().error).toMatchObject({ rule: 'registry', message: expect.stringContaining('does not list this version with this digest') })
    expect(downloaded(fake)).toBe(false)
    expect(readdirSync(r.deployment)).toEqual([])
  })

  it('keeps the current theme when the bytes the registry serves do not hash to the pinned digest', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample])
    fake.tamper(sample.pin.digest, Buffer.from('not the package'))
    const r = await rig({ registry: fake })
    const before = r.themeSwitch.active()
    await observed(r, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.themeSwitch.status().error?.rule).toBe('registry')
    expect(existsSync(join(r.deployment, 'v1/entries'))).toBe(false)
  })

  it('refuses a package whose attestation is not from the expected signer', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    fake.publish('sample', '1.0.0', sample.data, undefined, 'https://evil.example.test/publish.yml@refs/heads/main')
    fake.publishIndex({ version: 1, themes: { sample: { versions: { '1.0.0': { digest: digestOf(sample.data), contract: '2.0', license: 'MIT', tier: 'official', distribution: 'public', status: 'published', code: false } } } } })
    const r = await rig({ registry: fake })
    const before = r.themeSwitch.active()
    await observed(r, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.themeSwitch.status().error).toMatchObject({ rule: 'registry' })
    expect(existsSync(join(r.deployment, 'v1/entries'))).toBe(false)
  })

  it('refuses a registry it has no signer identity for, before any request to it', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample])
    const r = await rig({ registry: fake, install: { registry: () => createRegistry({ registry: fake.registry, identity: null }) } })
    const before = r.themeSwitch.active()
    await observed(r, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.themeSwitch.status().error).toMatchObject({ rule: 'registry', message: expect.stringContaining('MICELIO_THEME_REGISTRY_IDENTITY') })
    expect(fake.seen).toEqual([])
  })

  it('refuses a yanked version, except one that was this site\'s own', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    const other = packaged('other')
    publishAll(fake, [sample, other], { sample: { status: 'yanked' } })
    const strangers = await rig({ registry: fake })
    await observed(strangers, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    expect(strangers.themeSwitch.active().runtime.id).toBe('minimal')
    expect(strangers.themeSwitch.status().error).toMatchObject({ rule: 'registry', message: expect.stringContaining('yanked') })
    // The theme the site had before the last switch may come back after it was yanked, even if the store lost it
    publishAll(fake, [sample, other])
    const r = await rig({ registry: fake })
    await observed(r, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    await observed(r, { themeId: 'other', themeVersion: '1.0.0', themeDigest: other.pin.digest })
    expect(r.themeSwitch.active().runtime.id).toBe('other')
    rmSync(join(r.deployment, 'v1'), { recursive: true, force: true })
    publishAll(fake, [sample, other], { sample: { status: 'yanked' } })
    await observed(r, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    expect(r.themeSwitch.status().error).toBeNull()
    expect(r.themeSwitch.active().runtime.id).toBe('sample')
  })

  it('refuses a package over the size cap', async () => {
    const fake = await registry()
    const big = noise(3 * 1024 * 1024)
    fake.publish('big', '1.0.0', big)
    fake.publishIndex({ version: 1, themes: { big: { versions: { '1.0.0': { digest: digestOf(big), contract: '2.0', license: 'MIT', tier: 'official', distribution: 'public', status: 'published', code: false } } } } })
    const r = await rig({ registry: fake })
    const before = r.themeSwitch.active()
    await observed(r, { themeId: 'big', themeVersion: '1.0.0', themeDigest: digestOf(big) })
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.themeSwitch.status().error).toMatchObject({ rule: 'registry', message: expect.stringContaining('limit is') })
    expect(r.persisted).toEqual([])
  })

  it('refuses a tier the server does not install, naming it, and installs it once MICELIO_THEME_TIERS allows it', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample], { sample: { tier: 'community' } })
    const pin = { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest }
    const refused = await rig({ registry: fake })
    const before = refused.themeSwitch.active()
    await observed(refused, pin)
    expect(refused.themeSwitch.active()).toBe(before)
    expect(refused.themeSwitch.status().error).toMatchObject({ rule: 'tier', message: expect.stringContaining('"community"') })
    expect(downloaded(fake)).toBe(false)
    const allowed = await rig({ registry: fake, install: { tiers: readTiers('official,verified,community') } })
    await observed(allowed, pin)
    expect(allowed.themeSwitch.active().runtime.id).toBe('sample')
  })

  it('refuses a code theme the image was not built with, before downloading it', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample], { sample: { code: true } })
    const r = await rig({ registry: fake })
    const before = r.themeSwitch.active()
    await observed(r, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.themeSwitch.status().error).toMatchObject({ rule: 'code', message: expect.stringContaining('only an image built with it') })
    expect(downloaded(fake)).toBe(false)
  })

  it('refuses a package that ships code even when the index says it does not', async () => {
    const fake = await registry()
    const withCode = packaged('sneaky', (dir) => {
      // Slot components make the package a code theme, whatever the index lists
      cpSync(join(ROOT, 'themes/starter/slots'), join(dir, 'slots'), { recursive: true })
    })
    publishAll(fake, [withCode])
    const r = await rig({ registry: fake })
    const before = r.themeSwitch.active()
    await observed(r, { themeId: 'sneaky', themeVersion: '1.0.0', themeDigest: withCode.pin.digest })
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.themeSwitch.status().error?.rule).toBe('code')
    expect(existsSync(join(r.deployment, 'v1/entries'))).toBe(false)
  })

  /** A packed copy of the starter whose slots are the declarative files of the fixture. */
  function withDrawings(version: string): ReturnType<typeof packaged> {
    return packaged('drawn', dir => cpSync(join(ROOT, 'test/fixtures/declarative-slots/slots'), join(dir, 'slots'), { recursive: true }), version)
  }

  it('activates a package with declarative slots, and refuses it with a one-line reason when its hero holds script, foreignObject, an on* attribute or an external href', async () => {
    const fake = await registry()
    const refused: Array<[construct: string, reason: string]> = [
      ['<script>alert(1)</script>', 'the element <script> is not on the list of a declarative slot'],
      ['<foreignObject/>', 'the element <foreignObject> is not on the list of a declarative slot'],
      ['<rect onclick="alert(1)"/>', 'the attribute onclick is not on the list of a declarative slot'],
      ['<use href="https://example.com/a.svg#x"/>', 'the attribute href points outside the file; only #id of the same file is accepted'],
    ]
    const clean = withDrawings('1.0.0')
    const hostile = refused.map(([construct], i) => repacked(withDrawings(`1.0.${i + 1}`), files => files.set('slots/ThemeHero.svg', Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg">\n${construct}\n</svg>`))))
    publishAll(fake, [clean, ...hostile])
    const r = await rig({ registry: fake })
    await observed(r, { themeId: 'drawn', themeVersion: '1.0.0', themeDigest: clean.pin.digest })
    expect(r.themeSwitch.status().error).toBeNull()
    const active = r.themeSwitch.active()
    expect(active.runtime).toMatchObject({ id: 'drawn', code: false, declarativeSlots: { ThemeHero: { 'slots/ThemeHero.svg': { name: 'svg' } } } })
    for (const [i, { pin }] of hostile.entries()) {
      await observed(r, { themeId: 'drawn', themeVersion: pin.version, themeDigest: pin.digest })
      const { message } = r.themeSwitch.status().error!
      expect(message).toContain(`svg: slots/ThemeHero.svg: line 2: ${refused[i]![1]}`)
      expect(message).not.toContain('\n')
      expect(r.themeSwitch.active()).toBe(active)
    }
    expect(readdirSync(join(r.deployment, 'v1/entries'))).toEqual([active.runtime.digest])
  })

  it('refuses as code a package with slots/ThemeHero.vue, slots/helper.ts or templates/page.html beside its declarative slots, and activates it without that file', async () => {
    const fake = await registry()
    const clean = withDrawings('1.0.0')
    const withCode = ['slots/ThemeHero.vue', 'slots/helper.ts', 'templates/page.html'].map((path, i) => repacked(withDrawings(`1.0.${i + 1}`), files => files.set(path, Buffer.from('x'))))
    publishAll(fake, [clean, ...withCode])
    const r = await rig({ registry: fake })
    const before = r.themeSwitch.active()
    for (const { pin } of withCode) {
      await observed(r, { themeId: 'drawn', themeVersion: pin.version, themeDigest: pin.digest })
      expect(r.themeSwitch.active()).toBe(before)
      expect(r.themeSwitch.status().error).toMatchObject({ rule: 'code', message: 'the theme ships code (a slot component or templates/), which only an image built with it can run' })
    }
    expect(existsSync(join(r.deployment, 'v1/entries'))).toBe(false)
    await observed(r, { themeId: 'drawn', themeVersion: '1.0.0', themeDigest: clean.pin.digest })
    expect(r.themeSwitch.status().error).toBeNull()
    expect(r.themeSwitch.active().runtime.id).toBe('drawn')
  })

  it('refuses a theme that fails the contract checks and leaves nothing in the store', async () => {
    const fake = await registry()
    // Every color the same: it passes the packer only if the packer's own contrast check is skipped, as a registry without admission could
    const bad = repacked(packaged('bad'), (files) => {
      const manifest = JSON.parse(Buffer.from(files.get('theme.json')!).toString('utf8')) as { color: { tokens: Array<{ value: string | Record<string, string> }> } }
      for (const token of manifest.color.tokens) token.value = typeof token.value === 'string' ? '#777777' : Object.fromEntries(Object.keys(token.value).map(mode => [mode, '#777777']))
      files.set('theme.json', Buffer.from(JSON.stringify(manifest)))
    })
    publishAll(fake, [bad])
    const r = await rig({ registry: fake })
    const before = r.themeSwitch.active()
    await observed(r, { themeId: 'bad', themeVersion: '1.0.0', themeDigest: bad.pin.digest })
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.themeSwitch.status().error).toMatchObject({ rule: 'install', message: expect.stringMatching(/needs 4\.5:1/) })
    expect(existsSync(join(r.deployment, 'v1/entries'))).toBe(false)
  })

  it('refuses a data-only theme whose id is a compiled-in code theme\'s, since the slots are chosen by id', async () => {
    const fake = await registry()
    const impostor = packaged('starter')
    publishAll(fake, [impostor])
    const r = await rig({ registry: fake })
    const before = r.themeSwitch.active()
    await observed(r, { themeId: 'starter', themeVersion: '1.0.0', themeDigest: impostor.pin.digest })
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.themeSwitch.status().error).toMatchObject({ rule: 'code', message: expect.stringContaining('another version of it') })
    expect(fake.seen).toEqual([])
  })

  it('activates a code theme at the package digest the image was built with, and not at any other', async () => {
    const r = await rig({ install: null })
    const built = r.themeSwitch.status().available.builtIn.find(theme => theme.id === 'starter')!
    expect(built.code).toBe(true)
    const packageDigest = loadBuiltInTheme(r.builtIn, 'starter').entry.manifest.packageDigest
    await observed(r, { themeId: 'starter', themeVersion: built.version!, themeDigest: packageDigest })
    expect(r.themeSwitch.active().runtime.id).toBe('starter')
    // The digest a site stores is the one the image's lock pins: the registry's package, not the file tree the build installed
    await observed(r, {})
    expect(r.themeSwitch.active().runtime.id).toBe('minimal')
    await observed(r, { themeId: 'starter', themeVersion: built.version!, themeDigest: STARTER_PINNED })
    expect(r.themeSwitch.active().runtime.id).toBe('starter')
    expect(r.themeSwitch.status().active.packageDigest).toBe(STARTER_PINNED)
    await observed(r, { themeId: 'starter', themeVersion: built.version!, themeDigest: `sha256:${'c'.repeat(64)}` })
    expect(r.themeSwitch.active().runtime.id).toBe('starter')
    expect(r.themeSwitch.status().error).toMatchObject({ rule: 'code' })
  })
})

describe('what an entry in the store may be', () => {
  it('never activates a code theme, even when the installer let one through and the index said it had none', async () => {
    const fake = await registry()
    const withCode = packaged('sneaky', (dir) => {
      cpSync(join(ROOT, 'themes/starter/slots'), join(dir, 'slots'), { recursive: true })
    })
    publishAll(fake, [withCode])
    // An installer that allows code, as the image build does: the check of the switch is the last one
    const r = await rig({ registry: fake, install: { run: (source, options) => installTheme(source, { ...options, allowCode: true }) } })
    const before = r.themeSwitch.active()
    await observed(r, { themeId: 'sneaky', themeVersion: '1.0.0', themeDigest: withCode.pin.digest })
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.themeSwitch.status().error).toMatchObject({ rule: 'code' })
    expect(r.persisted).toEqual([])
  })

  it('never shows a URL, a control character or more than 300 characters of a failure to the CMS', async () => {
    const fake = await registry()
    const text = `failed at https://user:secret@registry.example.test/v2/x?token=abc#frag, wrote /tmp/micelio-install-k3j/entries/abc\nsecond line\u0007 ${'long '.repeat(200)}`
    const r = await rig({ registry: fake, install: { registry: () => ({ listed: () => Promise.reject(new RegistryError('registry', text)) }) as never } })
    await observed(r, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: `sha256:${'a'.repeat(64)}` })
    const message = r.themeSwitch.status().error!.message
    expect(message).toContain('failed at <url>')
    expect(message).toContain('wrote <path>')
    expect(message).not.toMatch(/secret|token|https?:|micelio-install/)
    expect([...message].every(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127)).toBe(true)
    expect(message.length).toBeLessThanOrEqual(300)
    expect(r.warnings.join('')).not.toContain('secret')
  })
})

describe('the off switch and the store', () => {
  it('reports a theme missing from the store when installing is off, and downloads nothing', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample])
    const r = await rig({ registry: fake, install: { enabled: false } })
    const before = r.themeSwitch.active()
    await observed(r, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.themeSwitch.status().error).toMatchObject({ rule: 'off', message: expect.stringContaining('MICELIO_THEME_INSTALL') })
    expect(r.themeSwitch.status().available.registry).toEqual({ install: false, tiers: ['official', 'verified'] })
    expect(fake.seen).toEqual([])
  })

  it('reports it also when there is no store at all', async () => {
    const r = await rig({ install: null })
    await observed(r, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: `sha256:${'d'.repeat(64)}` })
    expect(r.themeSwitch.status().error).toMatchObject({ rule: 'off', message: expect.stringContaining('MICELIO_THEME_STORE') })
    expect(r.themeSwitch.status().available.registry).toEqual({ install: false, tiers: [] })
  })

  it('activates a theme the store already holds when installing is off', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample])
    const first = await rig({ registry: fake })
    await observed(first, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    expect(first.themeSwitch.active().runtime.id).toBe('sample')
    const second = await rig({ registry: fake, builtIn: first.builtIn, deployment: first.deployment, install: { enabled: false } })
    const requests = fake.seen.length
    await observed(second, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    expect(second.themeSwitch.active().runtime.id).toBe('sample')
    expect(second.themeSwitch.status().error).toBeNull()
    expect(fake.seen.length).toBe(requests)
  })

  it('keeps serving the installed theme when the registry is unreachable', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    const other = packaged('other')
    publishAll(fake, [sample, other])
    const r = await rig({ registry: fake })
    await observed(r, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    const installed = r.themeSwitch.active()
    await fake.close()
    registries.splice(registries.indexOf(fake), 1)
    await observed(r, { themeId: 'other', themeVersion: '1.0.0', themeDigest: other.pin.digest })
    expect(r.themeSwitch.active()).toBe(installed)
    expect(r.themeSwitch.status().error).toMatchObject({ rule: 'registry' })
    expect(r.themeSwitch.status().active.id).toBe('sample')
    // A restart with the registry still down serves the installed theme from the store alone
    const restarted = await rig({ registry: fake, builtIn: r.builtIn, deployment: r.deployment })
    await restarted.themeSwitch.restore({ active: sample.pin, lastGood: null })
    expect(restarted.themeSwitch.active().runtime.id).toBe('sample')
  })

  it('refuses an install when the store is full, and a request evicts nothing', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample])
    const r = await rig({ registry: fake })
    const entries = join(r.deployment, 'v1/entries')
    for (let index = 0; index < 50; index++) mkdirSync(join(entries, index.toString(16).padStart(64, '0')), { recursive: true })
    const before = r.themeSwitch.active()
    await observed(r, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.themeSwitch.status().error).toMatchObject({ rule: 'limit', message: expect.stringContaining('50 entries') })
    expect(readdirSync(entries)).toHaveLength(50)
    expect(downloaded(fake)).toBe(false)
  })

  it('stops starting installs after six in an hour and waits out a failed pin with a doubling backoff', async () => {
    const fake = await registry()
    const missing = packaged('missing')
    publishAll(fake, [packaged('sample')])
    const r = await rig({ registry: fake })
    const raw = { themeId: 'missing', themeVersion: '1.0.0', themeDigest: missing.pin.digest }
    await observed(r, raw)
    expect(r.themeSwitch.status().error?.rule).toBe('registry')
    const first = fake.seen.length
    // Inside the first minute the same request is not tried again
    r.clock.now += 30_000
    await observed(r, raw)
    expect(fake.seen.length).toBe(first)
    r.clock.now += 31_000
    await observed(r, raw)
    expect(fake.seen.length).toBeGreaterThan(first)
    // The wait doubled: two minutes now
    const second = fake.seen.length
    r.clock.now += 61_000
    await observed(r, raw)
    expect(fake.seen.length).toBe(second)
    // Six installs an hour, whatever pins they were for
    const many = await rig({ registry: fake })
    for (let index = 0; index < 7; index++) {
      const digest = `sha256:${index.toString(16).repeat(64).slice(0, 64)}`
      await observed(many, { themeId: `t${index}`, themeVersion: '1.0.0', themeDigest: digest })
    }
    expect(many.themeSwitch.status().error).toMatchObject({ rule: 'limit', message: expect.stringContaining('6 installs') })
  })

  it('stops an attempt after 60 seconds when the registry never answers, and keeps the current theme', async () => {
    const sample = packaged('sample')
    let asked: () => void = () => undefined
    const reached = new Promise<void>((done) => {
      asked = done
    })
    const silent = ((_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      asked()
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
    })) as unknown as typeof fetch
    const base = await rig()
    const r = await rig({ builtIn: base.builtIn, install: { registry: signal => createRegistry({ registry: base.registry.registry, identity: TEST_IDENTITY, verifier: stubVerifier, fetch: ((url, init) => silent(url, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, signal]) : signal })) as typeof fetch }) } })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const before = r.themeSwitch.active()
      r.themeSwitch.observe({ themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
      await reached
      await vi.advanceTimersByTimeAsync(59_000)
      expect(r.themeSwitch.status().error).toBeNull()
      await vi.advanceTimersByTimeAsync(1_000)
      expect(r.themeSwitch.status().error).toMatchObject({ rule: 'registry' })
      expect(r.themeSwitch.active()).toBe(before)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('boot', () => {
  it('compiles a remembered theme again for a new core without a request to the registry, and does not count it toward the install limit', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample])
    const first = await rig({ registry: fake })
    await observed(first, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    const upgraded = await rig({ registry: fake, builtIn: first.builtIn, deployment: first.deployment, install: { options: { ...installFor(fake, first.deployment).options, coreBuild: 'upgraded' } } })
    const requests = fake.seen.length
    await upgraded.themeSwitch.restore({ active: sample.pin, lastGood: null })
    // Not yet compiled for the new core: nothing is active from the store
    expect(upgraded.themeSwitch.active().runtime.id).toBe('minimal')
    const { recompileStored } = await import('../modules/theme/install/recompile')
    const options = installFor(fake, first.deployment).options
    const [outcome] = await recompileStored([sample.pin], { ...options, coreBuild: 'upgraded' }, {}, bundle => installFor(fake, first.deployment).registry(AbortSignal.abort()).verify(sample.pin, bundle))
    expect(outcome?.status).toBe('recompiled')
    await upgraded.themeSwitch.restore({ active: sample.pin, lastGood: null })
    expect(upgraded.themeSwitch.active().runtime.id).toBe('sample')
    expect(fake.seen.length).toBe(requests)
    expect(upgraded.persisted).toEqual([])
  })

  it('resolves a read of the site settings made before the boot work ends only after it, without a download', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample])
    const first = await rig({ registry: fake })
    await observed(first, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    const upgraded = await rig({ registry: fake, builtIn: first.builtIn, deployment: first.deployment, install: { options: { ...installFor(fake, first.deployment).options, coreBuild: 'upgraded' } } })
    const requests = fake.seen.length
    let finish: () => void = () => undefined
    upgraded.themeSwitch.hold(new Promise<void>((done) => {
      finish = done
    }))
    // The config check reads the settings while the remembered theme is still being compiled for the new core
    upgraded.themeSwitch.observe({ themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    await new Promise(done => setTimeout(done, 50))
    expect(upgraded.themeSwitch.status().requested).toMatchObject({ id: 'sample' })
    expect(upgraded.themeSwitch.status().error).toBeNull()
    expect(fake.seen.length).toBe(requests)
    const { recompileStored } = await import('../modules/theme/install/recompile')
    const options = installFor(fake, first.deployment).options
    await recompileStored([sample.pin], { ...options, coreBuild: 'upgraded' }, {}, bundle => installFor(fake, first.deployment).registry(AbortSignal.abort()).verify(sample.pin, bundle))
    await upgraded.themeSwitch.restore({ active: sample.pin, lastGood: null })
    finish()
    await upgraded.settle()
    expect(upgraded.themeSwitch.active().runtime.id).toBe('sample')
    expect(upgraded.themeSwitch.status().error).toBeNull()
    expect(fake.seen.length).toBe(requests)
  })

  it('tries a new theme named while the server was down after the remembered one is restored, not before', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample])
    const first = await rig({ registry: fake })
    await observed(first, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    const restarted = await rig({ registry: fake, builtIn: first.builtIn, deployment: first.deployment })
    let finish: () => void = () => undefined
    restarted.themeSwitch.hold(new Promise<void>((done) => {
      finish = done
    }))
    restarted.themeSwitch.observe({ themeId: 'starter' })
    await restarted.themeSwitch.restore({ active: sample.pin, lastGood: null })
    finish()
    await restarted.settle()
    expect(restarted.themeSwitch.active().runtime.id).toBe('starter')
    expect(restarted.themeSwitch.status().error).toBeNull()
  })
})

/** A pin as the CMS stores it in `site.theme.installed`, a repeatable component with its row id. */
function listed(pin: ThemePin): Record<string, unknown> {
  return { id: 7, themeId: pin.id, themeVersion: pin.version, themeDigest: pin.digest }
}

/** A pin of the status that is in the store. */
function inStore(pin: ThemePin): Record<string, unknown> {
  return { ...pin, state: 'installed', reason: null, retryable: false }
}

/** A valid pin no registry of these tests has. */
function unknownPin(n: number): ThemePin {
  return { id: `t${n}`, version: '1.0.0', digest: `sha256:${n.toString(16).repeat(64).slice(0, 64)}` }
}

describe('the site\'s list of installed themes', () => {
  /** A package whose first illustration holds a script, which the packer would have refused. */
  function badDrawing(): ReturnType<typeof packaged> {
    const drawn = packaged('drawn', dir => cpSync(join(ROOT, 'test/fixtures/declarative-slots/slots'), join(dir, 'slots'), { recursive: true }))
    return repacked(drawn, files => files.set('slots/ThemeIllustration/1.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">\n<script>alert(1)</script>\n</svg>')))
  }

  /** An `install.registry` over the fake registry that nothing answers while `down`. */
  function cuttable(fake: FakeRegistry): { down: boolean, registry: ReturnType<typeof installFor>['registry'] } {
    const cut = {
      down: false,
      registry: () => createRegistry({ registry: fake.registry, identity: TEST_IDENTITY, verifier: stubVerifier, fetch: (input, init) => (cut.down ? Promise.reject(new TypeError('fetch failed')) : fetch(input, init)) }),
    }
    return cut
  }

  it('installs each pin of the list in the background, reports both as installed and activates neither', async () => {
    const fake = await registry()
    const [one, two] = [packaged('one'), packaged('two')] as const
    publishAll(fake, [one, two])
    const r = await rig({ registry: fake })
    const before = r.themeSwitch.active()
    expect(r.themeSwitch.status().pins).toEqual([])
    r.themeSwitch.observe({ installed: [listed(one.pin), listed(two.pin)] })
    // Not waited for: a pin that waits for its turn is being installed
    expect(r.themeSwitch.status().pins).toEqual([one.pin, two.pin].map(pin => ({ ...pin, state: 'installing', reason: null, retryable: false })))
    await r.settle()
    expect(r.themeSwitch.status().pins).toEqual([inStore(one.pin), inStore(two.pin)])
    expect(readdirSync(join(r.deployment, 'v1/entries'))).toHaveLength(2)
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.switches).toEqual([])
    expect(r.themeSwitch.status()).toMatchObject({ requested: null, lastGood: null, error: null })
    expect(r.persisted).toEqual([{ active: null, lastGood: null, installed: [one.pin, two.pin] }])
    // Activating one of them needs nothing from the registry
    const requests = fake.seen.length
    await observed(r, { themeId: 'two', themeVersion: '1.0.0', themeDigest: two.pin.digest, installed: [listed(one.pin), listed(two.pin)] })
    expect(r.themeSwitch.active().runtime.id).toBe('two')
    expect(fake.seen.length).toBe(requests)
    expect(r.persisted.at(-1)).toEqual({ active: two.pin, lastGood: null, installed: [one.pin, two.pin] })
  })

  it('reports a listed pin refused for its drawing as failed, with the reason, and does not try it again', async () => {
    const fake = await registry()
    const bad = badDrawing()
    const good = packaged('good')
    publishAll(fake, [bad, good])
    const r = await rig({ registry: fake })
    const before = r.themeSwitch.active()
    const raw = { installed: [listed(bad.pin), listed(good.pin)] }
    await observed(r, raw)
    const refused = { ...bad.pin, state: 'failed', reason: expect.stringContaining('svg: slots/ThemeIllustration/1.svg: line 2: the element <script> is not on the list of a declarative slot') as string, retryable: false }
    // The other pin of the list, the active theme and the error of the switch are not touched by it
    expect(r.themeSwitch.status().pins).toEqual([refused, inStore(good.pin)])
    expect(r.themeSwitch.active()).toBe(before)
    expect(r.themeSwitch.status().error).toBeNull()
    const requests = fake.seen.length
    r.clock.now += 2 * 60 * 60_000
    await observed(r, raw)
    expect(r.themeSwitch.status().pins).toEqual([refused, inStore(good.pin)])
    expect(fake.seen.length).toBe(requests)
    expect(r.warnings).toHaveLength(1)
    expect(r.warnings[0]).toContain('drawn@1.0.0: install: ')
  })

  it('reports a listed pin as failed and retryable while the registry is unreachable, and installs it when the registry answers', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample])
    const cut = cuttable(fake)
    cut.down = true
    const r = await rig({ registry: fake, install: { registry: cut.registry } })
    const raw = { installed: [listed(sample.pin)] }
    await observed(r, raw)
    const waiting = { ...sample.pin, state: 'failed', reason: expect.stringContaining('fetch failed') as string, retryable: true }
    expect(r.themeSwitch.status().pins).toEqual([waiting])
    expect(r.themeSwitch.status().pins[0]!.reason).not.toMatch(/https?:|127\.0\.0\.1/)
    cut.down = false
    // On the schedule of the switch: not inside the first minute
    r.clock.now += 59_000
    r.themeSwitch.observe(raw)
    expect(r.themeSwitch.status().pins).toEqual([waiting])
    await r.settle()
    expect(r.themeSwitch.status().pins).toEqual([waiting])
    expect(fake.seen).toEqual([])
    r.clock.now += 1_000
    r.themeSwitch.observe(raw)
    expect(r.themeSwitch.status().pins).toEqual([{ ...sample.pin, state: 'installing', reason: null, retryable: false }])
    await r.settle()
    expect(r.themeSwitch.status().pins).toEqual([inStore(sample.pin)])
  })

  it('keeps the reason of a pin while it waits out its backoff', async () => {
    const r = await rig({ install: { registry: () => ({ listed: () => Promise.reject(new RegistryError('network', 'nothing answered')) }) as never } })
    const raw = { installed: [listed(unknownPin(1))] }
    const reasons: Array<[string | null, boolean]> = []
    // Tries at 0 s and 60 s; the wait is then 120 s, so the one at 120 s is refused by the backoff, and the one at 180 s is a try again
    for (const step of [0, 60_000, 60_000, 60_000]) {
      r.clock.now += step
      await observed(r, raw)
      const [pin] = r.themeSwitch.status().pins
      reasons.push([pin!.reason, pin!.retryable])
    }
    expect(reasons).toEqual(Array.from({ length: 4 }, () => ['nothing answered', true]))
    expect(r.warnings).toHaveLength(1)
  })

  it('names the illustration file a package is refused for, and still hides a URL and a file system path', async () => {
    const fake = await registry()
    const bad = badDrawing()
    publishAll(fake, [bad])
    const r = await rig({ registry: fake })
    await observed(r, { themeId: bad.pin.id, themeVersion: bad.pin.version, themeDigest: bad.pin.digest, installed: [listed(bad.pin)] })
    const shown = 'svg: slots/ThemeIllustration/1.svg: line 2: the element <script>'
    expect(r.themeSwitch.status().error!.message).toContain(shown)
    expect(r.themeSwitch.status().pins[0]!.reason).toContain(shown)
    const detail = 'slots/ThemeIllustration/2.svg and ./images/deep/er/a.svg from https://user:secret@registry.example.test/slots/a/b.svg, in /srv/themes/slots/a/b.svg, ../srv/slots/a.svg, ~/slots/a/b.svg, ../slots/a/b.svg, my-slots/a/b.svg and registry.example.test/themes/x/y'
    const told = await rig({ registry: fake, install: { run: () => Promise.reject(new InstallError('validation', {}, detail)) } })
    await observed(told, { installed: [listed(bad.pin)] })
    expect(told.themeSwitch.status().pins[0]!.reason).toBe('slots/ThemeIllustration/2.svg and ./images/deep/er/a.svg from <url> in <path>, ..<path>, ~<path>, ..<path>, my-slots<path> and registry.example.test<path>')
  })

  it('ignores a whole list with nine pins, a range or a missing digest, and logs the rule once', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample])
    const r = await rig({ registry: fake })
    await observed(r, { installed: [listed(sample.pin)] })
    const requests = fake.seen.length
    const bad: Array<[unknown, string]> = [
      [Array.from({ length: 9 }, (_, n) => listed(unknownPin(n))), 'it holds 9 pins and the limit is 8'],
      [[listed(unknownPin(1)), listed({ ...unknownPin(2), version: '^1.0.0' })], 'pin 2: the version is not an exact semantic version'],
      [[{ id: 7, themeId: 'sample', themeVersion: '1.0.0' }], 'pin 1: the digest is not sha256:'],
      [[null], 'pin 1: the theme id'],
      ['all of them', 'it is not a list'],
    ]
    for (const [installed, rule] of bad) {
      r.warnings.length = 0
      for (let read = 0; read < 3; read++) await observed(r, { installed })
      expect(r.warnings, rule).toHaveLength(1)
      expect(r.warnings[0]).toContain(rule)
      // The last valid list stays, and nothing of the bad one was asked for
      expect(r.themeSwitch.status().pins, rule).toEqual([inStore(sample.pin)])
    }
    expect(fake.seen.length).toBe(requests)
    expect(r.persisted).toEqual([{ active: null, lastGood: null, installed: [sample.pin] }])
    // A valid list in between makes the same bad one news again
    await observed(r, { installed: [listed(sample.pin)] })
    await observed(r, { installed: 'all of them' })
    expect(r.warnings).toHaveLength(2)
  })

  it('refuses a listed code theme from its files, and one the image was built with, with a reason', async () => {
    const fake = await registry()
    const sneaky = packaged('sneaky', dir => cpSync(join(ROOT, 'themes/starter/slots'), join(dir, 'slots'), { recursive: true }))
    publishAll(fake, [sneaky])
    const r = await rig({ registry: fake })
    const builtIn = { id: 'starter', version: '0.1.0', digest: STARTER_PINNED }
    await observed(r, { themeId: 'starter', installed: [listed(builtIn), listed(sneaky.pin)] })
    expect(r.themeSwitch.status().pins).toEqual([
      { ...builtIn, state: 'failed', reason: 'theme "starter" ships code in this image; the list of installed themes holds only themes without code', retryable: false },
      { ...sneaky.pin, state: 'failed', reason: 'the theme ships code (a slot component or templates/), which only an image built with it can run', retryable: false },
    ])
    // The site still renders the code theme of its image
    expect(r.themeSwitch.active().runtime.id).toBe('starter')
    expect(r.themeSwitch.status().error).toBeNull()
  })

  it('reports a pin the limits hold back as failed and retryable, and one that installing off leaves out as failed for good', async () => {
    const fake = await registry()
    publishAll(fake, [])
    const pins = Array.from({ length: 8 }, (_, n) => unknownPin(n))
    const many = await rig({ registry: fake })
    await observed(many, { installed: pins.map(listed) })
    const states = many.themeSwitch.status().pins
    expect(states.map(pin => [pin.state, pin.retryable])).toEqual(pins.map(() => ['failed', true]))
    expect(states.map(pin => pin.reason!.includes('6 installs in the last hour'))).toEqual([false, false, false, false, false, false, true, true])
    const full = await rig({ registry: fake })
    for (let index = 0; index < 50; index++) mkdirSync(join(full.deployment, 'v1/entries', index.toString(16).padStart(64, '0')), { recursive: true })
    await observed(full, { installed: [listed(unknownPin(1))] })
    expect(full.themeSwitch.status().pins).toEqual([{ ...unknownPin(1), state: 'failed', reason: expect.stringContaining('50 entries') as string, retryable: true }])
    const requests = fake.seen.length
    for (const [install, variable] of [[{ enabled: false }, 'MICELIO_THEME_INSTALL'], [null, 'MICELIO_THEME_STORE']] as const) {
      const off = await rig({ registry: fake, install })
      await observed(off, { installed: [listed(unknownPin(1))] })
      expect(off.themeSwitch.status().pins).toEqual([{ ...unknownPin(1), state: 'failed', reason: expect.stringContaining(variable) as string, retryable: false }])
    }
    expect(fake.seen.length).toBe(requests)
  })

  it('gives each pin of the list its turn while the hourly rate is full, so pins the registry withdrew do not hold back the others', async () => {
    const fake = await registry()
    const good = [packaged('one'), packaged('two')]
    publishAll(fake, good)
    const gone = Array.from({ length: 6 }, (_, n) => unknownPin(n))
    const r = await rig({ registry: fake })
    const raw = { installed: [...gone, ...good.map(({ pin }) => pin)].map(listed) }
    const states = (): string[] => r.themeSwitch.status().pins.slice(6).map(pin => pin.state)
    await observed(r, raw)
    for (let minute = 1; minute < 60; minute++) {
      r.clock.now += 60_000
      await observed(r, raw)
    }
    expect(states()).toEqual(['failed', 'failed'])
    r.clock.now += 60_000
    await observed(r, raw)
    expect(states()).toEqual(['installed', 'installed'])

    // Eight that all fail, over 12 hours with the rate full: each is asked for as often as the others
    const asked = new Map<string, number>()
    const failing = await rig({ registry: fake, install: { registry: () => ({
      verify: () => undefined,
      listed: (pin: ThemePin) => {
        asked.set(pin.id, (asked.get(pin.id) ?? 0) + 1)
        return Promise.resolve(undefined)
      },
    }) as never } })
    const eight = { installed: Array.from({ length: 8 }, (_, n) => listed(unknownPin(n))) }
    for (let minute = 0; minute < 12 * 60; minute++) {
      await observed(failing, eight)
      failing.clock.now += 60_000
    }
    expect([...asked.values()]).toEqual(Array.from({ length: 8 }, () => 9))
  }, 60_000)

  it('tries a package once for the site\'s theme and the list, and the list does not hold back the next try of the theme', async () => {
    const asked: string[] = []
    let release: () => void = () => undefined
    const slow = new Promise<void>((done) => {
      release = done
    })
    const named = unknownPin(1)
    const r = await rig({
      install: {
        registry: () => ({
          verify: () => undefined,
          listed: async (pin: ThemePin) => {
            asked.push(pin.id)
            if (pin.id !== named.id) await slow
            throw new RegistryError('network', 'nothing answered')
          },
        }) as never,
      },
    })
    const raw = { themeId: named.id, themeVersion: named.version, themeDigest: named.digest, installed: [listed(named), listed(unknownPin(2)), listed(unknownPin(3))] }
    r.themeSwitch.observe(raw)
    await vi.waitFor(() => expect(asked).toEqual(['t1', 't2']))
    expect(r.themeSwitch.status().pins.map(pin => pin.state)).toEqual(['failed', 'installing', 'installing'])
    expect(r.themeSwitch.status().pins[0]).toEqual({ ...named, state: 'failed', reason: 'nothing answered', retryable: true })
    // The theme is due again while the list is still installing: it goes before the rest of the list, which no longer holds it
    r.clock.now += 60_000
    r.themeSwitch.observe({ ...raw, installed: raw.installed.slice(1) })
    release()
    await r.settle()
    expect(asked).toEqual(['t1', 't2', 't1', 't3'])
  })

  it('stops previewing a theme the list no longer holds, and keeps the active and the last good one', async () => {
    const fake = await registry()
    const [one, two, three] = [packaged('one'), packaged('two'), packaged('three')] as const
    publishAll(fake, [one, two, three])
    const r = await rig({ registry: fake })
    const pinOf = ({ pin }: typeof one): Record<string, string> => ({ themeId: pin.id, themeVersion: pin.version, themeDigest: pin.digest })
    const all = [one, two, three].map(({ pin }) => listed(pin))
    await observed(r, { ...pinOf(one), installed: all })
    await observed(r, { ...pinOf(two), installed: all })
    const previewed = await r.themeSwitch.preview({ id: 'three', version: '1.0.0' })
    const digest = previewed!.theme.runtime.digest
    expect(r.themeSwitch.served(digest)).toBe(previewed!.theme)
    await observed(r, { ...pinOf(two), installed: [] })
    expect(r.themeSwitch.status().pins).toEqual([])
    expect(r.themeSwitch.served(digest)).toBeUndefined()
    expect(await r.themeSwitch.preview({ id: 'three', version: '1.0.0' })).toBeNull()
    expect([one, two, three].map(({ pin }) => r.themeSwitch.keeps(pin))).toEqual([true, true, false])
    expect((await r.themeSwitch.preview({ id: 'one', version: '1.0.0' }))?.theme.runtime.id).toBe('one')
    // A theme of the image is never filtered, and neither are its files
    const ofImage = await r.themeSwitch.preview({ id: 'starter', version: '0.1.0' })
    expect(ofImage?.builtIn).toBe(true)
    expect(r.themeSwitch.served(ofImage!.theme.runtime.digest)).toBe(ofImage!.theme)
    // Its files stay until `theme:prune`
    expect(readdirSync(join(r.deployment, 'v1/entries'))).toHaveLength(3)
    // A site whose CMS has no such field any more behaves as before the list
    await observed(r, pinOf(two))
    expect(r.persisted.at(-1)).toEqual({ active: two.pin, lastGood: one.pin })
    expect(r.themeSwitch.keeps(three.pin)).toBe(true)
  })

  describe('at boot', () => {
    /** A server of a new core over the store of one that installed `sample`. */
    async function upgraded(): Promise<{ fake: FakeRegistry, sample: ReturnType<typeof packaged>, other: ReturnType<typeof packaged>, r: Rig, calls: () => number }> {
      const fake = await registry()
      const [sample, other] = [packaged('sample'), packaged('other')] as const
      publishAll(fake, [sample, other])
      const first = await rig({ registry: fake })
      await observed(first, { installed: [listed(sample.pin)] })
      const requests = fake.seen.length
      const r = await rig({ registry: fake, builtIn: first.builtIn, deployment: first.deployment, install: { options: { ...installFor(fake, first.deployment).options, coreBuild: 'upgraded' } } })
      return { fake, sample, other, r, calls: () => fake.seen.length - requests }
    }

    it('compiles the kept packages of the remembered list again in the background, without the registry or the install limit, and downloads the others only once the settings were read', async () => {
      const { sample, other, r, calls } = await upgraded()
      await r.themeSwitch.restore({ active: null, lastGood: null, installed: [sample.pin, other.pin] })
      expect(r.themeSwitch.status().pins.map(pin => pin.state)).toEqual(['installing', 'installing'])
      await r.settle()
      expect(r.themeSwitch.status().pins.map(pin => pin.state)).toEqual(['installed', 'installing'])
      expect(calls()).toBe(0)
      expect(r.persisted).toEqual([])
      // All 6 installs of the hour are left: the recompile did not count
      const rest = Array.from({ length: 5 }, (_, n) => unknownPin(n))
      await observed(r, { installed: [sample.pin, other.pin, ...rest].map(listed) })
      expect(r.themeSwitch.status().pins.map(pin => pin.state)).toEqual(['installed', 'installed', ...rest.map(() => 'failed')])
      expect(r.themeSwitch.status().pins.filter(pin => pin.reason?.includes('6 installs'))).toEqual([])
    }, 30_000)

    it('reports a kept package the new core refuses, without the registry, and waits out the backoff of one whose compile was stopped', async () => {
      const { sample, r, calls } = await upgraded()
      const refusals = [new InstallError('compile', {}, 'the install ran past 60000 ms and was stopped'), new InstallError('validation', {}, 'the role "ink" is missing')]
      let compiles = 0
      const failing = await rig({ registry: r.registry, builtIn: r.builtIn, deployment: r.deployment, install: {
        options: { ...installFor(r.registry, r.deployment).options, coreBuild: 'upgraded' },
        recompile: pin => Promise.resolve({ pin, status: 'failed', error: 'refused', refusal: refusals[compiles++]! }),
      } })
      await failing.themeSwitch.restore({ active: null, lastGood: null, installed: [sample.pin] })
      await failing.settle()
      expect(failing.themeSwitch.status().pins).toEqual([{ ...sample.pin, state: 'failed', reason: refusals[0]!.detail, retryable: true }])
      const raw = { installed: [listed(sample.pin)] }
      failing.clock.now += 59_000
      await observed(failing, raw)
      expect(compiles).toBe(1)
      failing.clock.now += 1_000
      await observed(failing, raw)
      expect(failing.themeSwitch.status().pins).toEqual([{ ...sample.pin, state: 'failed', reason: refusals[1]!.detail, retryable: false }])
      expect(compiles).toBe(2)
      // A pin that left the list and came back is a new request, but its failure is still waited out
      await observed(failing, { installed: [] })
      await observed(failing, raw)
      expect(failing.themeSwitch.status().pins[0]!.reason).toContain('the next try is in')
      expect(compiles).toBe(2)
      expect(calls()).toBe(0)
    })

    it('saves the list of the settings only after the boot work, which reads the saved one', async () => {
      const { sample, r } = await upgraded()
      let booted: () => void = () => undefined
      r.themeSwitch.hold(new Promise<void>((done) => {
        booted = done
      }))
      r.themeSwitch.observe({ installed: [listed(sample.pin)] })
      await new Promise(resolve => setTimeout(resolve, 20))
      expect(r.persisted).toEqual([])
      booted()
      await r.settle()
      expect(r.persisted).toEqual([{ active: null, lastGood: null, installed: [sample.pin] }])
    }, 30_000)

    it('takes up the remembered list when the settings read first have one that is not valid, and forgets it when they have none', async () => {
      const { sample, r } = await upgraded()
      const pins = { active: null, lastGood: null, installed: [sample.pin] }
      r.themeSwitch.observe({ installed: 'all of them' })
      await r.themeSwitch.restore(pins)
      await r.settle()
      expect(r.themeSwitch.status().pins).toEqual([inStore(sample.pin)])
      const none = await rig({ registry: r.registry, builtIn: r.builtIn, deployment: r.deployment })
      none.themeSwitch.observe({})
      await none.themeSwitch.restore(pins)
      await none.settle()
      await vi.waitFor(() => expect(none.persisted).toEqual([{ active: null, lastGood: null }]))
      expect(none.themeSwitch.status().pins).toEqual([])
    }, 30_000)
  })
})

describe('the isolated install of the server', () => {
  it('installs through the child process and activates the theme', async () => {
    const fake = await registry()
    const sample = packaged('sample')
    publishAll(fake, [sample])
    const r = await rig({ registry: fake, install: { run: (source, options) => installIsolated(source, options) } })
    await observed(r, { themeId: 'sample', themeVersion: '1.0.0', themeDigest: sample.pin.digest })
    expect(r.themeSwitch.status().error).toBeNull()
    expect(r.themeSwitch.active().runtime.id).toBe('sample')
  }, 60_000)
})
