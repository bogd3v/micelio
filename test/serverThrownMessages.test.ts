// What the theme store and the theme switch say about a thrown value that is not an `Error`: it has no `message` to read.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SwitchDeps, SwitchInstall } from '../server/lib/themeSwitch/types'
import type { BuiltInTheme } from '../server/lib/types'

const MODULES = [
  '../modules/theme/install/config',
  '../modules/theme/install/installed',
  '../modules/theme/install/runtime',
  '../modules/theme/install/store',
  '../server/lib/builtInStore',
  '../server/lib/themeSwitch/switch',
]
const pin = { id: 'sample', version: '1.0.0', digest: `sha256:${'a'.repeat(64)}` }

function theme(id: string): BuiltInTheme {
  return { entry: {}, runtime: { id, digest: id, code: false } } as unknown as BuiltInTheme
}

function deps(overrides: Partial<SwitchDeps>): SwitchDeps {
  return {
    now: () => 0,
    defaultTheme: () => theme('minimal'),
    builtIn: () => undefined,
    builtInList: () => [],
    install: null,
    onSwitch: () => undefined,
    warn: () => undefined,
    ...overrides,
  }
}

const install = {
  storeDir: '/unused',
  options: { coreBuild: 'test' },
  registry: () => ({}),
} as unknown as SwitchInstall

afterEach(() => {
  for (const path of MODULES) vi.doUnmock(path)
  vi.resetModules()
})

describe('a thrown value that is not an Error', () => {
  it('is named when the theme of NUXT_PUBLIC_THEME cannot be loaded', async () => {
    vi.doMock('../modules/theme/install/store', async importOriginal => ({
      ...await importOriginal<object>(),
      loadEntrySync: () => {
        const thrown: unknown = 'the disk is full'
        throw thrown
      },
    }))
    const { loadDefaultTheme } = await import('../server/lib/builtInStore')
    const dir = mkdtempSync(join(tmpdir(), 'micelio-thrown-'))
    try {
      const listed = { digest: 'b'.repeat(64), version: '1.0.0', code: false }
      writeFileSync(join(dir, 'index.json'), JSON.stringify({ coreBuild: 'test', buildTheme: 'minimal', themes: { sample: listed } }))
      expect(() => loadDefaultTheme(dir, 'sample')).toThrow('NUXT_PUBLIC_THEME is "sample": the disk is full')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('is logged when the theme store cannot be prepared, and the boot goes on', async () => {
    vi.doMock('../modules/theme/install/config', async importOriginal => ({
      ...await importOriginal<object>(),
      readInstallConfig: () => ({ storeDir: '/unused', installEnabled: false, warnings: [] }),
    }))
    vi.doMock('../modules/theme/install/store', async importOriginal => ({
      ...await importOriginal<object>(),
      cleanTemporary: vi.fn().mockRejectedValue('the disk is full'),
    }))
    vi.doMock('../server/lib/builtInStore', () => ({
      listBuiltInThemes: () => [],
      loadBuiltInTheme: () => theme('minimal'),
      loadDefaultTheme: () => theme('minimal'),
      readInstallInputs: () => ({ coreBuild: 'test', hooks: {}, layoutCss: {} }),
    }))
    vi.doMock('../server/lib/themeSwitch/switch', () => ({ createThemeSwitch: () => ({ hold: () => undefined }) }))
    const { startThemeSwitch } = await import('../server/lib/themeSwitch/boot')
    const warn = vi.fn()
    await startThemeSwitch({ builtInDir: '/unused', configured: '', env: {}, onSwitch: () => undefined, warn }).ready
    expect(warn).toHaveBeenCalledWith('theme.boot', 'The theme store could not be prepared; the site starts on the default theme', 'the disk is full')
  })

  it('is logged when the pins cannot be saved', async () => {
    const { createThemeSwitch } = await import('../server/lib/themeSwitch/switch')
    const warn = vi.fn()
    const persist = vi.fn().mockRejectedValue('the disk is full')
    const themeSwitch = createThemeSwitch(deps({ builtIn: () => theme('starter'), persist, warn }))
    themeSwitch.observe({ themeId: 'starter' })
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith('theme.persist', expect.any(String), 'the disk is full'))
  })

  it('is logged when a remembered theme cannot be looked up', async () => {
    vi.doMock('../modules/theme/install/installed', async importOriginal => ({
      ...await importOriginal<object>(),
      installedEntry: vi.fn().mockRejectedValue('the disk is full'),
    }))
    const { createThemeSwitch } = await import('../server/lib/themeSwitch/switch')
    const warn = vi.fn()
    await createThemeSwitch(deps({ install, warn })).restore({ active: pin, lastGood: null })
    expect(warn).toHaveBeenCalledWith('theme.restore', 'A remembered theme could not be loaded', 'the disk is full')
  })

  it('is the reason when the runtime data of a remembered theme cannot be parsed', async () => {
    vi.doMock('../modules/theme/install/installed', async importOriginal => ({
      ...await importOriginal<object>(),
      installedEntry: () => Promise.resolve({ files: { get: () => new Uint8Array() }, manifest: { digest: 'c' } }),
    }))
    vi.doMock('../modules/theme/install/runtime', async importOriginal => ({
      ...await importOriginal<object>(),
      parseRuntime: () => {
        const thrown: unknown = 'the runtime data is cut short'
        throw thrown
      },
    }))
    const { createThemeSwitch } = await import('../server/lib/themeSwitch/switch')
    const warn = vi.fn()
    await createThemeSwitch(deps({ install, warn })).restore({ active: pin, lastGood: null })
    expect(warn).toHaveBeenCalledWith('theme.restore', 'A remembered theme could not be loaded', 'the runtime data is cut short')
  })
})
