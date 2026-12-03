import type { BuiltInTheme } from '../types'
import type { ThemeStatus } from '../../../app/interfaces/theme'
import type { ThemePin, ThemeRegistry } from '../../../modules/theme/registry/types'
import type { InstallOptions, InstallResult, InstallSource } from '../../../modules/theme/install/types'

/** How a server install is wired; present only when `MICELIO_THEME_STORE` is set. */
export interface SwitchInstall {
  storeDir: string
  /** `MICELIO_THEME_INSTALL`. */
  enabled: boolean
  /** The tiers a package may have (`MICELIO_THEME_TIERS`). */
  tiers: ReadonlySet<string>
  /** What `installTheme` needs besides the source: hooks, the core build and the variant CSS, never `allowCode`. */
  options: InstallOptions
  /** A registry client for one attempt, whose requests stop with `signal` (the download deadline). */
  registry: (signal: AbortSignal) => ThemeRegistry
  /** Runs an install in the isolated process; tests run it in this one. */
  run: (source: InstallSource, options: InstallOptions) => Promise<InstallResult>
}

/** The pins a store remembers across restarts. */
export interface PersistedPins {
  active: ThemePin | null
  lastGood: ThemePin | null
}

/** What the switch needs from the process around it. */
export interface SwitchDeps {
  now: () => number
  /** The instance's default theme (`NUXT_PUBLIC_THEME`). */
  defaultTheme: () => BuiltInTheme
  /** A theme of the built-in store by id, or `undefined`. */
  builtIn: (id: string) => BuiltInTheme | undefined
  builtInList: () => Array<{ id: string, version: string, code: boolean }>
  install: SwitchInstall | null
  /**
   * The package digest of a theme this site is already live on, when the process did not run it itself (a static build reads it from the site it published last).
   * The index may have yanked that version since: it installs anyway, with a warning, as the active and last good themes do (ADR 0009, section 3(a)).
   */
  live?: string | undefined
  /** Called after a switch with the pins to remember; a failure is logged by the caller. */
  persist?: (pins: PersistedPins) => Promise<void>
  /** Called once per successful switch, before any request can see the new theme (the page cache and the site cache are dropped here). */
  onSwitch: (change: { from: BuiltInTheme, to: BuiltInTheme }) => void
  /** Logs a refused switch or a failed persist; `message` is fixed text and `cause` a reason already free of URLs and paths. */
  warn: (event: string, message: string, cause?: string) => void
}

/** A theme a preview grant names (ADR 0019, amendment of 2026-11-25), found in a store, for one draft response. */
export interface PreviewedTheme {
  theme: BuiltInTheme
  /** Whether it is a theme of the built-in store at that version: the image was built with it, so its own slot components are compiled in. Any other renders its drawings, and the core's default for every other slot. */
  builtIn: boolean
  /** Whether activating it needs an image built with it: a code theme the image was not built with (ADR 0009, section 4), which only the preview renders, from its data. */
  rebuildToActivate: boolean
}

/** The server's one source of truth for the theme every request renders. */
export interface ThemeSwitch {
  /** The theme new requests render. */
  active: () => BuiltInTheme
  /** The theme whose files `/_t/<digest>/` may serve, or `undefined`: the active, the last good, the ones retired in the last hour and the ones a preview named in the last 15 minutes. */
  served: (digest: string) => BuiltInTheme | undefined
  /**
   * The installed theme a preview grant names, for one draft response, or `null` when no store holds it; never the network.
   *
   * @remarks
   * Looks in the built-in store, then in the deployment store, and installs, activates and evicts nothing: the active theme, the last good one and the status stay as they are. `/_t/` serves the theme found for 15 minutes, the life of a grant.
   */
  preview: (wanted: { id: string, version: string }) => Promise<PreviewedTheme | null>
  /** Reads the theme the site settings name; never waits for the network, the switch happens in the background. */
  observe: (raw: { themeId?: string, themeVersion?: string, themeDigest?: string } | null | undefined) => void
  /** Holds the background work of `observe` until `until` settles (the boot work that restores the remembered themes); what the settings ask for is recorded meanwhile. `until` must not reject. */
  hold: (until: Promise<void>) => void
  /** Activates the pins a store remembered, from what is already on this machine. */
  restore: (pins: PersistedPins) => Promise<void>
  /** Development: the build installed a theme again, so start over from the default theme and read the site settings again. */
  reset: () => void
  /** Resolves when no switch is running, or after `timeoutMs`. */
  settled: (timeoutMs: number) => Promise<void>
  status: () => ThemeStatus
}
