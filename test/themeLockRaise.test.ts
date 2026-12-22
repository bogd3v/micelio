import { afterEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRegistry } from '../modules/theme/registry/client'
import { formatRaise, pullThemes, raiseThemes } from '../modules/theme/registry/commands'
import type { RegistryContext } from '../modules/theme/registry/commands'
import { formatLock, readLock, writeLock } from '../modules/theme/registry/lock'
import type { LockEntry, ThemeLock } from '../modules/theme/registry/types'
import { digestOf, startRegistry, stubVerifier, TEST_IDENTITY } from './fixtures/registry'
import type { FakeRegistry } from './fixtures/registry'
import { packageOf } from './fixtures/tar'

// `raiseThemes`, the weekly raise of themes.lock.json (#1022)
const ROOT = process.cwd()
const started: FakeRegistry[] = []
const dirs: string[] = []

function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'micelio-raise-'))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(started.splice(0).map(fake => fake.close()))
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** One version of a theme in the fake registry; `code` adds a slot component. */
interface Version {
  version: string
  code?: boolean
  status?: 'published' | 'yanked' | 'incompatible'
}

function theme(id: string, version: string, code: boolean): Buffer {
  return packageOf({ 'theme.json': JSON.stringify({ id, name: id, version, contract: 2 }), 'theme.css': `.${id}{}`, ...(code ? { 'slots/ThemeMark.vue': '<template />' } : {}) })
}

/** A registry holding `themes`, and a context whose configured registry is elsewhere, so only the one of each lock entry answers. */
async function setup(themes: Record<string, Version[]>) {
  const fake = await startRegistry()
  started.push(fake)
  const index: Record<string, unknown> = {}
  for (const [id, versions] of Object.entries(themes)) {
    index[id] = { versions: Object.fromEntries(versions.map(({ version, code = true, status = 'published' }) => [version, { digest: fake.publish(id, version, theme(id, version, code)), contract: '2.0', license: 'MIT', tier: 'official', distribution: 'public', status, code }])) }
  }
  fake.publishIndex({ version: 1, themes: index })
  const root = temp()
  const lines: string[] = []
  const context: RegistryContext = { root, registry: 'registry.example.test/elsewhere', registryFor: registry => createRegistry({ registry, identity: TEST_IDENTITY, verifier: stubVerifier }), cacheDir: temp(), log: line => lines.push(line) }
  const locked = (id: string, version: string, code = true): LockEntry => ({ version, digest: digestOf(theme(id, version, code)), contract: '2.0', tier: 'official', distribution: 'public', registry: fake.registry, code })
  return { fake, context, root, locked, lines }
}

function lockText(root: string): string {
  return readFileSync(join(root, 'themes.lock.json'), 'utf8')
}

describe('raiseThemes', () => {
  it('raises each locked registry theme to the newest version this core can install', async () => {
    const versions = [{ version: '1.0.0' }, { version: '1.1.0' }, { version: '1.2.0' }, { version: '1.3.0', status: 'yanked' as const }, { version: '1.4.0', status: 'incompatible' as const }]
    const { context, root, locked, lines } = await setup({ bogota: versions, sample: versions })
    writeLock(root, { bogota: locked('bogota', '1.0.0'), sample: locked('sample', '1.1.0') })
    const result = await raiseThemes(context)
    const digest = (id: string): string => digestOf(theme(id, '1.2.0', true))
    expect(result).toEqual({ moved: [{ id: 'bogota', from: '1.0.0', to: '1.2.0', digest: digest('bogota') }, { id: 'sample', from: '1.1.0', to: '1.2.0', digest: digest('sample') }], leftOut: [] })
    expect(lines).toContain('skipped bogota@1.4.0 is marked incompatible with this core')
    expect(lockText(root)).toBe(formatLock({ bogota: locked('bogota', '1.2.0'), sample: locked('sample', '1.2.0') }))
    await expect(pullThemes(context, { frozen: true })).resolves.toHaveLength(2)
    expect(formatRaise(result)).toBe(`## Raised\n\n- \`bogota\` 1.0.0 → 1.2.0 (\`${digest('bogota')}\`)\n- \`sample\` 1.1.0 → 1.2.0 (\`${digest('sample')}\`)\n`)
  })

  it('adds no theme, never lowers a version and leaves an entry from a file as it is', async () => {
    const { context, root, locked } = await setup({
      bogota: [{ version: '1.0.0' }, { version: '1.1.0' }],
      // The locked 1.2.0 was yanked, so the highest version the registry resolves is lower
      sample: [{ version: '1.1.0' }, { version: '1.2.0', status: 'yanked' }],
      // Only a pre-release is newer than the lock, and a resolve without a range does not take one
      early: [{ version: '1.0.0' }, { version: '1.1.0-rc.1' }],
      local: [{ version: '9.0.0' }],
      unlocked: [{ version: '1.0.0' }],
    })
    const file: LockEntry = { version: '0.1.0', digest: `sha256:${'a'.repeat(64)}`, contract: '2.0', tier: 'local', distribution: 'file', registry: null, code: true }
    const lock: ThemeLock = { bogota: locked('bogota', '1.0.0'), sample: locked('sample', '1.2.0'), early: locked('early', '1.0.0'), local: file }
    writeLock(root, lock)
    const result = await raiseThemes(context)
    expect(result.moved.map(item => item.id)).toEqual(['bogota'])
    expect(result.leftOut).toEqual([])
    expect(readLock(root)).toEqual({ ...lock, bogota: locked('bogota', '1.1.0') })
  })

  it('leaves out a theme other than the default whose newest version has no code, and says why', async () => {
    const versions = [{ version: '1.0.0' }, { version: '1.1.0', code: false }]
    const { context, root, locked } = await setup({ bogota: versions, sample: versions })
    writeLock(root, { bogota: locked('bogota', '1.0.0'), sample: locked('sample', '1.0.0') })
    const result = await raiseThemes(context)
    expect(result.moved.map(item => item.id)).toEqual(['bogota'])
    expect(result.leftOut).toEqual([{ id: 'sample', version: '1.1.0', reason: 'has no code, so ADR 0009 takes this theme out of the lock; a person does that' }])
    expect(readLock(root).sample).toEqual(locked('sample', '1.0.0'))
    expect(formatRaise(result)).toContain('## Left out\n\n- `sample` 1.1.0: has no code')
  })

  it('leaves the lock byte for byte when nothing is outdated or the registry cannot be read', async () => {
    const { fake, context, root, locked } = await setup({ bogota: [{ version: '1.0.0' }], sample: [{ version: '1.0.0', status: 'yanked' }] })
    // Not the form `formatLock` writes, so any write shows
    const text = JSON.stringify({ bogota: locked('bogota', '1.0.0'), sample: locked('sample', '1.0.0') })
    writeFileSync(join(root, 'themes.lock.json'), text)
    const result = await raiseThemes(context)
    expect(result).toEqual({ moved: [], leftOut: [] })
    expect(formatRaise(result)).toBe('## Raised\n\nNothing moved.\n')
    expect(lockText(root)).toBe(text)
    await fake.close()
    await expect(raiseThemes(context)).rejects.toThrow(/network/)
    expect(lockText(root)).toBe(text)
  })

  it('writes no part of the lock when a later package does not verify', async () => {
    const versions = [{ version: '1.0.0' }, { version: '1.1.0' }]
    const { fake, context, root, locked } = await setup({ bogota: versions, sample: versions })
    writeLock(root, { bogota: locked('bogota', '1.0.0'), sample: locked('sample', '1.0.0') })
    const before = lockText(root)
    fake.tamper(digestOf(theme('sample', '1.1.0', true)), theme('sample', '1.0.0', true))
    await expect(raiseThemes(context)).rejects.toThrow(/sample@1\.1\.0/)
    expect(lockText(root)).toBe(before)
  })

  it('refuses a new package whose code differs from what the index says', async () => {
    const { fake, context, root, locked } = await setup({ bogota: [{ version: '1.0.0' }] })
    const data = theme('bogota', '1.1.0', false)
    const listed = { contract: '2.0', license: 'MIT', tier: 'official', distribution: 'public', status: 'published', code: true }
    fake.publishIndex({ version: 1, themes: { bogota: { versions: { '1.1.0': { ...listed, digest: fake.publish('bogota', '1.1.0', data) } } } } })
    writeLock(root, { bogota: locked('bogota', '1.0.0') })
    await expect(raiseThemes(context)).rejects.toThrow(/the index says code is true/)
    expect(readLock(root).bogota?.version).toBe('1.0.0')
  })
})

describe('scripts/ci/raise-theme-lock.ts', () => {
  /** Runs the script from a scratch repository that holds `lock`; its `modules/` and `node_modules/` are the real ones. */
  function run(lock: ThemeLock) {
    const root = temp()
    mkdirSync(join(root, 'scripts/ci'), { recursive: true })
    cpSync(join(ROOT, 'scripts/ci/raise-theme-lock.ts'), join(root, 'scripts/ci/raise-theme-lock.ts'))
    symlinkSync(join(ROOT, 'modules'), join(root, 'modules'))
    symlinkSync(join(ROOT, 'node_modules'), join(root, 'node_modules'))
    writeLock(root, lock)
    return spawnSync(join(ROOT, 'node_modules/.bin/jiti'), [join(root, 'scripts/ci/raise-theme-lock.ts')], { encoding: 'utf8', cwd: root })
  }

  it('prints the Markdown of the raise and exits 0 when nothing moved', () => {
    const result = run({})
    expect(result.stderr).toBe('')
    expect(result.stdout).toBe('## Raised\n\nNothing moved.\n')
    expect(result.status).toBe(0)
  })

  it('exits 1 with the reason on stderr and no body when the registry cannot be read', () => {
    // Port 1 of the loopback: nothing listens there
    const result = run({ bogota: { version: '1.0.0', digest: `sha256:${'a'.repeat(64)}`, contract: '2.0', tier: 'official', distribution: 'public', registry: '127.0.0.1:1/themes', code: true } })
    expect(result.stderr).toMatch(/network|signer/)
    expect(result.stdout).toBe('')
    expect(result.status).toBe(1)
  })
})
