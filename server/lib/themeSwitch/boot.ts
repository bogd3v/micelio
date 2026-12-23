import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { LAYOUT_REGIONS, SLOT_NAMES } from '../../../modules/theme/constants'
import { errorMessage } from '../../../modules/theme/fields'
import { parseRuntime } from '../../../modules/theme/install/runtime'
import { cleanTemporary } from '../../../modules/theme/install/store'
import { readInstallConfig } from '../../../modules/theme/install/config'
import { BUILT_WORKER, ENTRY_FILES } from '../../../modules/theme/install/constants'
import { installedPackages } from '../../../modules/theme/install/installed'
import { installIsolated } from '../../../modules/theme/install/isolated'
import { recompileStored } from '../../../modules/theme/install/recompile'
import { createRegistry } from '../../../modules/theme/registry/client'
import { DEFAULT_REGISTRY } from '../../../modules/theme/registry/constants'
import { identityFor } from '../../../modules/theme/registry/identity'
import { parseRegistry } from '../../../modules/theme/registry/oci'
import type { RuntimeData } from '../../../modules/theme/install/types'
import type { ThemePin, ThemeRegistry } from '../../../modules/theme/registry/types'
import { listBuiltInThemes, loadBuiltInTheme, loadDefaultTheme, readInstallInputs } from '../builtInStore'
import { createThemeCatalogue } from '../themeCatalogue'
import { shippedContents } from '../themeContents'
import type { CatalogueDeps, StoredTheme } from '../themeCatalogue'
import type { BuiltInTheme, ThemeCatalogueHolder } from '../types'
import { DOWNLOAD_TIMEOUT_MS } from './constants'
import { createGuardedFetch } from './guardedFetch'
import { createThemeSwitch } from './switch'
import { readPins, writePins } from './state'
import { readTiers } from './tiers'
import type { PersistedPins, SwitchDeps, SwitchInstall, ThemeSwitch } from './types'

/** What `startThemeSwitch` needs from the process. */
export interface StartOptions {
  /** The folder of the built-in store (`locateBuiltInStore`). */
  builtInDir: string
  /** The runtime value of `NUXT_PUBLIC_THEME`. */
  configured: unknown
  env: Record<string, string | undefined>
  onSwitch: SwitchDeps['onSwitch']
  warn: SwitchDeps['warn']
  /** Development reads a theme from the store again on each use, since the build installs an edited one under the same id. */
  reread?: boolean
  /**
   * The version of the core, so the registry client still offers a version the index marks `incompatible` only for newer cores (#314).
   * The server leaves it out, which refuses every such version; a static build passes its own, as `theme:pull` does.
   */
  core?: string
  /** The package digest of the theme the site is live on, which a yanked version may still install (`SwitchDeps.live`). A static build reads it from the site it published. */
  live?: string
}

/** The switch of this process and the boot work that must finish before the first request. */
export interface StartedSwitch {
  themeSwitch: ThemeSwitch
  /** Cleans the store, compiles the remembered pins again for this core and activates them; never rejects. */
  ready: Promise<void>
  /** Loads the default theme again (development: the build rewrote the store's index). */
  reload: () => void
  /** The theme catalogue of `GET /api/theme/catalogue`, not started: the server starts its background reads (`ThemeCatalogueHolder.start`). */
  catalogue: ThemeCatalogueHolder
}

/**
 * The registry the catalogue reads: the one of the server install, with its signer identity, guarded fetch and timeouts, also when there is no deployment store.
 *
 * @remarks
 * A registry address or identity that is not valid stops the boot only when a store is set (`installOf`); without one, the catalogue reads nothing and says why.
 */
function catalogueRegistry(options: StartOptions): Pick<CatalogueDeps, 'registry' | 'offReason'> {
  const address = options.env.MICELIO_THEME_REGISTRY?.trim() || DEFAULT_REGISTRY
  try {
    const registryHost = new URL(parseRegistry(address).origin).host
    const identity = identityFor(address, options.env)
    if (identity === null) return { registry: null, offReason: 'MICELIO_THEME_REGISTRY is not the default registry and MICELIO_THEME_REGISTRY_IDENTITY is not set: the registry is not read' }
    // One deadline per read of the catalogue: the index and the reports together
    return { registry: (): ThemeRegistry => createRegistry({ registry: address, identity, timeoutMs: DOWNLOAD_TIMEOUT_MS, fetch: createGuardedFetch({ registryHost, signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) }), ...(options.core && { core: options.core }) }) }
  } catch {
    return { registry: null, offReason: 'MICELIO_THEME_REGISTRY or MICELIO_THEME_REGISTRY_IDENTITY is not valid: the registry is not read' }
  }
}

/** How a theme fills each slot, in the order of `SLOT_NAMES`, from the files `runtime.json` lists. */
function slotsOf({ slotFiles }: RuntimeData): StoredTheme['slots'] {
  const filled = Object.entries(slotFiles).sort(([a], [b]) => (a < b ? -1 : 1))
  return SLOT_NAMES.map((slot) => {
    const files = filled.filter(([, entry]) => entry.slot === slot).map(([file, { bytes }]) => ({ file, bytes }))
    return { slot, form: formOf(slot, files.map(({ file }) => file)), files }
  })
}

function formOf(slot: StoredTheme['slots'][number]['slot'], files: string[]): StoredTheme['slots'][number]['form'] {
  if (files.length === 0) return 'default'
  if (files.some(file => file.endsWith('.vue'))) return 'component'
  if (files.some(file => file.endsWith('.css'))) return 'css'
  return slot === 'ThemeIllustration' ? 'set' : 'drawing'
}

/**
 * The name, the modes, the layout, the slots and what a theme ships, from the `runtime.json` the store compiled from its `theme.json`.
 *
 * @remarks
 * The compiler already filled the core's first variant into a region the theme omits (`compileTheme`); the parser held the text to short
 * strings with no tag, and the slot files to package paths that fill their slot; nothing here is a path of the machine.
 */
function described(runtime: RuntimeData): Pick<StoredTheme, 'name' | 'modes' | 'layout' | 'slots' | 'ships'> {
  return {
    name: runtime.name ?? null,
    modes: runtime.modes.map(({ id, scheme, name }) => ({ id, scheme, ...(name !== undefined && { name }) })),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- `fromEntries` cannot say that its keys are `LAYOUT_REGIONS`
    layout: Object.fromEntries(LAYOUT_REGIONS.map(region => [region, runtime.layout[region]])) as StoredTheme['layout'],
    slots: slotsOf(runtime),
    ships: shippedContents(runtime),
  }
}

function installOf(options: StartOptions): SwitchInstall | null {
  const config = readInstallConfig(options.env)
  for (const line of config.warnings) options.warn('theme.store', line)
  if (config.storeDir === null) return null
  const address = options.env.MICELIO_THEME_REGISTRY?.trim() || DEFAULT_REGISTRY
  const registryHost = new URL(parseRegistry(address).origin).host
  const identity = identityFor(address, options.env)
  if (config.installEnabled && identity === null) options.warn('theme.registry', 'MICELIO_THEME_REGISTRY is not the default registry and MICELIO_THEME_REGISTRY_IDENTITY is not set: the server installs nothing from it')
  const inputs = readInstallInputs(options.builtInDir)
  const worker = join(dirname(options.builtInDir), BUILT_WORKER)
  const isolation = existsSync(worker) ? { worker } : {}
  const registry = (signal: AbortSignal): ThemeRegistry => createRegistry({ registry: address, identity, timeoutMs: DOWNLOAD_TIMEOUT_MS, fetch: createGuardedFetch({ registryHost, signal }), ...(options.core && { core: options.core }) })
  // Verifies the attestation of a kept package; every request of it is stopped
  const offline = registry(AbortSignal.abort())
  return {
    storeDir: config.storeDir,
    enabled: config.installEnabled,
    tiers: readTiers(options.env.MICELIO_THEME_TIERS),
    options: { storeDir: config.storeDir, hooks: inputs.hooks, coreBuild: inputs.coreBuild, layoutCss: inputs.layoutCss },
    registry,
    run: (source, installOptions) => installIsolated(source, installOptions, isolation),
    async recompile(pin, installOptions) {
      // One pin at a time: the attestation of a kept package is checked against that package's digest
      const [outcome] = await recompileStored([pin], installOptions, isolation, bundle => offline.verify(pin, bundle))
      return outcome!
    },
  }
}

/**
 * Builds the server's theme switch from the environment (ADR 0009) and starts its boot work.
 *
 * @remarks
 * Reading `MICELIO_THEME_STORE`, `MICELIO_THEME_INSTALL`, `MICELIO_THEME_REGISTRY`, its identity and `MICELIO_THEME_TIERS` happens here, synchronously,
 * so a bad value stops the boot with a message that names the variable. `ready` then removes what an interrupted install left, compiles the
 * remembered active and last good themes again for this core (from their kept packages, with no request to a registry, and not counted
 * toward the install limits), and activates them, so the first request does not render the default theme. The themes of the remembered list are
 * compiled again the same way after `ready`, in the background.
 *
 * @throws `Error` naming the variable when one of them is invalid, or `NUXT_PUBLIC_THEME` names a theme the image lacks.
 */
export function startThemeSwitch(options: StartOptions): StartedSwitch {
  const install = installOf(options)
  const loaded = new Map<string, BuiltInTheme>()
  const builtIn = (id: string): BuiltInTheme | undefined => {
    if (!options.reread && loaded.has(id)) return loaded.get(id)
    if (!listBuiltInThemes(options.builtInDir).some(listed => listed.id === id)) return undefined
    const theme = loadBuiltInTheme(options.builtInDir, id)
    loaded.set(id, theme)
    return theme
  }
  let listed: ReturnType<typeof listBuiltInThemes> | undefined
  let defaultTheme = loadDefaultTheme(options.builtInDir, options.configured)
  const themeSwitch = createThemeSwitch({
    now: Date.now,
    defaultTheme: () => defaultTheme,
    builtIn,
    builtInList: () => (options.reread ? listBuiltInThemes(options.builtInDir) : (listed ??= listBuiltInThemes(options.builtInDir))),
    install,
    live: options.live,
    ...(install && { persist: (pins: PersistedPins) => writePins(install.storeDir, pins) }),
    onSwitch: options.onSwitch,
    // The catalogue lists the stores again, without the registry, when the site's list or what is installed of it changes
    onList: () => void catalogue.relist(),
    warn: options.warn,
  })
  async function boot(): Promise<void> {
    if (!install) return
    try {
      await cleanTemporary(install.storeDir)
      const pins = await readPins(install.storeDir)
      const remembered = [pins.active, pins.lastGood].filter((pin): pin is ThemePin => pin !== null)
      for (const pin of remembered) {
        const outcome = await install.recompile(pin, install.options)
        if (outcome.status === 'failed') options.warn('theme.recompile', `The remembered theme ${pin.id}@${pin.version} could not be compiled again for this core`, outcome.error)
      }
      await themeSwitch.restore(pins)
    } catch (error) {
      options.warn('theme.boot', 'The theme store could not be prepared; the site starts on the default theme', errorMessage(error).slice(0, 300))
    }
  }
  const ready = boot()
  async function stored(): Promise<StoredTheme[]> {
    const builtInThemes = listBuiltInThemes(options.builtInDir).flatMap(({ id, version, code }): StoredTheme[] => {
      const theme = builtIn(id)
      return theme ? [{ id, version: theme.runtime.version ?? version, packageDigest: theme.pinned ?? theme.entry.manifest.packageDigest, contract: theme.runtime.contract, code, store: 'built-in', ...described(theme.runtime) }] : []
    })
    if (!install) return builtInThemes
    const registry = install.registry(AbortSignal.abort())
    const deployment = await installedPackages(install.storeDir, install.options.coreBuild, (pin, bundle) => registry.verify(pin, bundle))
    return [...builtInThemes, ...deployment.flatMap(({ manifest, files }): StoredTheme[] => {
      // A theme the site's list no longer holds is not offered; its files go at the next `theme:prune`
      if (!themeSwitch.keeps({ id: manifest.id, version: manifest.version, digest: manifest.packageDigest })) return []
      try {
        // A runtime.json the parser refuses (a `name` with a tag, longer than its cap) leaves this theme out, never the whole listing
        const runtime = parseRuntime(files.get(ENTRY_FILES.runtime) ?? new Uint8Array(), manifest.digest)
        return [{ id: manifest.id, version: manifest.version, packageDigest: manifest.packageDigest, contract: manifest.contract, code: manifest.code, store: 'deployment', ...described(runtime) }]
      } catch {
        options.warn('theme.catalogue', `The theme ${manifest.id}@${manifest.version} of the deployment store is left out of the catalogue: its runtime data does not parse`)
        return []
      }
    })]
  }
  const catalogue = createThemeCatalogue({ stored, ...catalogueRegistry(options), ...(options.core && { core: options.core }), warn: options.warn })
  // A read of the site settings that comes before the boot work ends (the config check does) is resolved after it
  themeSwitch.hold(ready)
  return {
    themeSwitch,
    ready,
    catalogue,
    reload() {
      loaded.clear()
      listed = undefined
      defaultTheme = loadDefaultTheme(options.builtInDir, options.configured)
      themeSwitch.reset()
    },
  }
}
