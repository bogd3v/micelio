import { errorMessage } from '../../../modules/theme/fields'
import { InstallError } from '../../../modules/theme/install/error'
import { installedEntry, installedVersion } from '../../../modules/theme/install/installed'
import { parseRuntime } from '../../../modules/theme/install/runtime'
import { ENTRY_FILES } from '../../../modules/theme/install/constants'
import { loadEntry } from '../../../modules/theme/install/store'
import type { LoadedEntry } from '../../../modules/theme/install/types'
import { RegistryError } from '../../../modules/theme/registry/error'
import { pinProblem } from '../../../modules/theme/registry/pin'
import type { ThemePin } from '../../../modules/theme/registry/types'
import type { BuiltInTheme } from '../types'
import { DOWNLOAD_TIMEOUT_MS, MAX_REASON_LENGTH, PREVIOUS_SERVED, PREVIOUS_SERVED_MS } from './constants'
import { createInstallLimiter, storeFull } from './limits'
import type { InstallLimiter } from './limits'
import { pinListOf } from './pinList'
import type { ListedTheme, RequestedTheme, ThemeIdentity, ThemeStatus, ThemeSwitchFailure, ThemeSwitchRule } from '../../../app/interfaces/theme'
import type { PersistedPins, PreviewedTheme, SwitchDeps, ThemeSwitch } from './types'

// The active theme of the server: one state every reader uses, switched atomically and only to a theme that is already verified and in memory (ADR 0009, sections 3 to 6).
// Nothing here waits for the network inside a request: `observe` starts the work in the background and returns.

/** A switch or an install of the list that did not happen, with the rule that refused it. */
class SwitchError extends Error {
  readonly rule: ThemeSwitchRule
  readonly retryable: boolean
  /** The wait after an earlier failure of the same pin: where that failure is still shown, its reason stays and nothing is logged again. */
  readonly backoff: boolean

  constructor(rule: ThemeSwitchRule, message: string, retryable = false, backoff = false) {
    super(message)
    this.rule = rule
    this.retryable = retryable
    this.backoff = backoff
  }
}

type Wanted
  = | { kind: 'default' }
    | { kind: 'id', id: string }
    | { kind: 'pin', pin: ThemePin }

type Target = Wanted | { kind: 'invalid', requested: RequestedTheme, reason: string }

/** A pin of the site's list and how far its install is. `installing` is also a pin that waits for its turn. */
interface ListedPin {
  pin: ThemePin
  state: ListedTheme['state']
  /** The last failure, kept while the pin is tried again so the same one is not logged twice. */
  reason: string | null
  retryable: boolean
  retryAfter: number
  /** The number of its last download among all of this process, for this list or for the theme the settings name; 0 when none started. A try the limits refused is none. */
  lastTry: number
  /** Not in the store, and only remembered: it is downloaded once the site settings were read. */
  held: boolean
}

/** Milliseconds before the same request is tried again after a failure that may pass (a registry that was down). */
const RETRY_AFTER_MS = 60_000

/** How long `/_t/` serves the theme a preview named: the life of a preview grant (ADR 0019, section 3). */
const PREVIEW_SERVED_MS = 15 * 60_000

/** How many previewed themes `/_t/` serves at once; the oldest is forgotten first. */
const PREVIEW_SERVED = 4

/** The name of a file in one of a package's folders (`modules/theme/registry/paths.ts`), which a reason may show, or else a file system path, which it may not. */
const PACKAGE_FILE_OR_PATH = /(?<![\w./@~-])((?:\.\/)?(?:fonts|i18n|images|slots|templates)(?:\/[\w.-]+)+)|(?:\/[\w.@~-]+){2,}\/?/g

/** The text of a failure on one line, without a URL, a file system path or a control character, short enough for the status. */
function oneLine(text: string): string {
  const named = text.replace(/https?:\/\/\S+/gi, '<url>').replace(PACKAGE_FILE_OR_PATH, (_path, packageFile?: string) => packageFile ?? '<path>')
  const printable = [...named].map(char => (char.charCodeAt(0) < 32 || (char.charCodeAt(0) >= 127 && char.charCodeAt(0) <= 159) ? ' ' : char)).join('')
  return printable.replace(/ {2,}/g, ' ').trim().slice(0, MAX_REASON_LENGTH)
}

/** The target the site settings name. A partial pin is invalid; an invalid pin never reaches a request or a path. */
function targetOf(raw: { themeId?: string, themeVersion?: string, themeDigest?: string } | null | undefined): Target {
  const id = raw?.themeId?.trim() ?? ''
  const version = raw?.themeVersion?.trim() ?? ''
  const digest = raw?.themeDigest?.trim() ?? ''
  if (id === '' && version === '' && digest === '') return { kind: 'default' }
  const requested: RequestedTheme = { id, ...(version && { version }), ...(digest && { digest }) }
  if (id === '') return { kind: 'invalid', requested, reason: 'themeVersion and themeDigest need a themeId' }
  if (version === '' && digest === '') {
    const problem = pinProblem({ id, version: '0.0.0', digest: `sha256:${'0'.repeat(64)}` })
    return problem === null ? { kind: 'id', id } : { kind: 'invalid', requested, reason: oneLine(problem) }
  }
  const pin = { id, version, digest }
  const problem = pinProblem(pin)
  return problem === null ? { kind: 'pin', pin } : { kind: 'invalid', requested, reason: oneLine(problem) }
}

/** What the site settings ask for, as the status shows it; `null` for the default theme. */
function requestedOf(target: Target): RequestedTheme | null {
  return target.kind === 'default' ? null : target.kind === 'invalid' ? target.requested : target.kind === 'id' ? { id: target.id } : { ...target.pin }
}

function identityOf(theme: BuiltInTheme): ThemeIdentity {
  const { runtime, entry } = theme
  return { id: runtime.id, ...(runtime.version && { version: runtime.version }), digest: runtime.digest, packageDigest: theme.pinned ?? entry.manifest.packageDigest }
}

/** Whether a built-in theme is the package a pin names: by the digest of its entry's package, or by the digest the image's lock pins for it. */
function isPackage(theme: BuiltInTheme, pin: ThemePin): boolean {
  return theme.entry.manifest.packageDigest === pin.digest || theme.pinned === pin.digest
}

function samePin(a: ThemePin | null, b: ThemePin): boolean {
  return a !== null && a.id === b.id && a.version === b.version && a.digest === b.digest
}

/** The package an entry of the deployment store was compiled from. */
function packageOf({ entry: { manifest } }: BuiltInTheme): ThemePin {
  return { id: manifest.id, version: manifest.version, digest: manifest.packageDigest }
}

/** What an attempt failed with, as a refusal: a registry that failed may answer later, and so may a compile that ran out of time or a lock another install holds. */
function refusalOf(cause: unknown): SwitchError {
  if (cause instanceof SwitchError) return cause
  if (cause instanceof RegistryError) return new SwitchError('registry', cause.detail, true)
  if (cause instanceof InstallError) return new SwitchError(cause.rule === 'code' ? 'code' : 'install', cause.detail, cause.rule === 'compile' || cause.rule === 'busy')
  return new SwitchError('install', 'the install failed unexpectedly', true)
}

/** The theme of a verified entry of the deployment store for a preview, code or not, or `null` when its runtime data does not parse. */
function previewOfEntry(entry: LoadedEntry): BuiltInTheme | null {
  const file = entry.files.get(ENTRY_FILES.runtime)
  if (file === undefined) return null
  try {
    return { entry, runtime: parseRuntime(file, entry.manifest.digest) }
  } catch {
    // An entry that is not whole is never used in part (ADR 0009, section 6): the preview answers that no store holds the theme
    return null
  }
}

/** The theme of a verified entry of a package, or throws: it must be the pinned data-only package. */
function themeOfEntry(entry: LoadedEntry, pin: ThemePin): BuiltInTheme {
  const file = entry.files.get(ENTRY_FILES.runtime)
  if (file === undefined) throw new SwitchError('integrity', 'the installed entry has no runtime data')
  let runtime
  try {
    runtime = parseRuntime(file, entry.manifest.digest)
  } catch (error) {
    throw new SwitchError('integrity', oneLine(errorMessage(error)))
  }
  if (entry.manifest.packageDigest !== pin.digest || runtime.id !== pin.id || entry.manifest.id !== pin.id) throw new SwitchError('integrity', 'the installed entry is not the pinned package')
  if (entry.manifest.code || runtime.code) throw new SwitchError('code', 'the theme ships code, which only an image built with it can run')
  return { entry, runtime }
}

/**
 * Creates the server's theme switch around the instance's default theme.
 *
 * @remarks
 * `observe` reads what the site settings ask for and, in the background and one at a time (the latest request wins), resolves it:
 * a theme of the built-in store, an entry the deployment store already holds, or, when installing is on, a download. Only a theme that
 * is complete in memory becomes active, so a failed check, a download or an unknown theme leaves the current one and records the
 * reason. The pin is checked first; a code theme activates only from the built-in store at the digest the image was built with; a
 * data-only theme whose id is a compiled-in code theme's is refused, since the slots are chosen by id (ADR 0009, amendment of 2026-10-23).
 *
 * The pins of the site's list (ADR 0009, amendment of 2026-12-01) are installed by the same steps and limits, one at a time and after the
 * theme the settings name. Each is in the status; none is ever activated here, and a failure of one changes no other state. Only data-only
 * themes may be listed, so a code theme is refused also when the image was built with it.
 *
 * @param limiter - The install rate and backoff; one per process by default.
 */
export function createThemeSwitch(deps: SwitchDeps, limiter: InstallLimiter = createInstallLimiter(deps.now)): ThemeSwitch {
  let active = deps.defaultTheme()
  let activePin: ThemePin | null = null
  let lastGood: BuiltInTheme | null = null
  let lastGoodPin: ThemePin | null = null
  let retired: Array<{ theme: BuiltInTheme, until: number }> = []
  let previewed: Array<{ found: PreviewedTheme, until: number }> = []
  let requested: RequestedTheme | null = null
  let error: ThemeSwitchFailure | null = null
  let retryAfter = 0
  let seen = ''
  let queued: Wanted | null = null
  let running: Promise<void> | null = null
  let list: ListedPin[] | null = null
  let downloads = 0
  let refusedList = ''
  let settingsRead = false
  let listDecided = false
  let saving: Promise<void> = Promise.resolve()
  // `observe` records what the site settings ask for at once, but resolves it only after the boot work, which decides what the remembered themes are
  let gate: Promise<void> = Promise.resolve()

  function fail(rule: ThemeSwitchRule, message: string, asked: RequestedTheme | null = requested): void {
    error = { rule, message: oneLine(message), at: new Date(deps.now()).toISOString(), requested: asked }
    deps.warn('theme.switch', 'The theme the site settings name was not activated; the current theme stays', `${rule}: ${error.message}`)
  }

  function activate(theme: BuiltInTheme, pin: ThemePin | null): void {
    error = null
    if (theme === active) {
      activePin = pin
      return
    }
    const from = active
    retired = [{ theme: from, until: deps.now() + PREVIOUS_SERVED_MS }, ...retired.filter(old => old.theme !== theme)].slice(0, PREVIOUS_SERVED)
    lastGood = from
    lastGoodPin = activePin
    active = theme
    activePin = pin
    deps.onSwitch({ from, to: theme })
    remember()
  }

  /** Saves the pins after the boot work, which reads the saved ones, and one write after another: a switch and a change of the list may come together. */
  function remember(): void {
    const { persist } = deps
    if (!persist) return
    const before = saving
    saving = (async (): Promise<void> => {
      await gate
      await before
      const pins: PersistedPins = { active: activePin, lastGood: lastGoodPin, ...(list && { installed: list.map(({ pin }) => pin) }) }
      try {
        await persist(pins)
      } catch (cause) {
        deps.warn('theme.persist', 'The active theme and the list of installed themes could not be saved; a restart starts on the default theme until the site settings are read', oneLine(errorMessage(cause)))
      }
    })()
  }

  function keeps(pin: ThemePin): boolean {
    return list === null || samePin(activePin, pin) || samePin(lastGoodPin, pin) || list.some(listed => samePin(listed.pin, pin))
  }

  /** The previewed themes `/_t/` may serve: within the life of a grant, and still offered by the site's list. */
  function stillPreviewed(): typeof previewed {
    const now = deps.now()
    return previewed.filter(({ found, until }) => until > now && (found.builtIn || keeps(packageOf(found.theme))))
  }

  /** What is already on this machine for `pin`: a built-in theme at that package digest, or an entry the store holds as installed. Never the network. */
  async function local(pin: ThemePin): Promise<BuiltInTheme | null> {
    const built = deps.builtIn(pin.id)
    if (built && isPackage(built, pin)) return built
    const { install } = deps
    if (!install || built?.runtime.code) return null
    const registry = install.registry(AbortSignal.abort())
    const entry = await installedEntry(install.storeDir, pin, install.options.coreBuild, bundle => registry.verify(pin, bundle))
    return entry === null ? null : themeOfEntry(entry, pin)
  }

  async function download(pin: ThemePin): Promise<BuiltInTheme> {
    const { install } = deps
    if (!install?.enabled) throw new SwitchError('off', install ? 'the theme is not in the theme store and installing themes is off (MICELIO_THEME_INSTALL)' : 'the theme is not built into this image and no theme store is set (MICELIO_THEME_STORE)')
    const refusal = limiter.refusal(pin)
    if (refusal) throw new SwitchError('limit', refusal.message, true, refusal.kind === 'backoff')
    const full = await storeFull(install.storeDir)
    if (full) throw new SwitchError('limit', full, true)
    limiter.begin()
    const wanted = list?.find(item => samePin(item.pin, pin))
    if (wanted) wanted.lastTry = ++downloads
    const deadline = new AbortController()
    const timer = setTimeout(() => deadline.abort(), DOWNLOAD_TIMEOUT_MS)
    try {
      const registry = install.registry(deadline.signal)
      const listed = await registry.listed(pin)
      if (listed === undefined) throw new SwitchError('registry', 'the registry index does not list this version with this digest', true)
      if (!install.tiers.has(listed.tier)) throw new SwitchError('tier', `the tier "${listed.tier}" of this theme is not installed here; this instance installs: ${[...install.tiers].join(', ')} (MICELIO_THEME_TIERS)`)
      if (listed.code) throw new SwitchError('code', 'the theme ships code, which only an image built with it can run')
      if (listed.distribution !== 'public') throw new SwitchError('registry', 'only public themes are installed by a server')
      // Only a yank is let through for the theme the site is live on; a version marked incompatible with this core stays refused
      const live = listed.status === 'yanked' && deps.live === pin.digest
      if (live) deps.warn('theme.switch', `The theme the site is live on, ${pin.id}@${pin.version}, was yanked from the registry; it is installed again so content can still be published; pick another version when you can`)
      const fetched = await registry.fetch(pin, { locked: samePin(activePin, pin) || samePin(lastGoodPin, pin) || live })
      clearTimeout(timer)
      const result = await install.run({ kind: 'package', data: fetched.data, pin, attestation: fetched.bundle }, install.options)
      const entry = await loadEntry(install.storeDir, result.digest)
      if (entry === null) throw new SwitchError('integrity', 'the installed entry is not in the store')
      const theme = themeOfEntry(entry, pin)
      limiter.succeed(pin)
      return theme
    } catch (cause) {
      limiter.fail(pin)
      throw refusalOf(cause)
    } finally {
      clearTimeout(timer)
    }
  }

  async function resolve(target: Wanted): Promise<{ theme: BuiltInTheme, pin: ThemePin | null }> {
    if (target.kind === 'default') return { theme: deps.defaultTheme(), pin: null }
    if (target.kind === 'id') {
      const built = deps.builtIn(target.id)
      if (!built) throw new SwitchError('unknown', `theme "${target.id}" is not built into this image; the site settings must name its version and digest to install it`)
      return { theme: built, pin: null }
    }
    const { pin } = target
    if (samePin(activePin, pin)) return { theme: active, pin }
    const found = await local(pin)
    if (found) return { theme: found, pin }
    const built = deps.builtIn(pin.id)
    if (built?.runtime.code) throw new SwitchError('code', `theme "${pin.id}" ships code and this image was built with another version of it: a code theme runs only on an image built with its exact package`)
    return { theme: await download(pin), pin }
  }

  async function attempt(target: Wanted): Promise<void> {
    try {
      const { theme, pin } = await resolve(target)
      activate(theme, pin)
      retryAfter = 0
    } catch (cause) {
      const failure = cause instanceof SwitchError ? cause : new SwitchError('install', 'the theme could not be activated', true)
      const pin = target.kind === 'pin' ? target.pin : null
      // A pin in backoff keeps the reason it failed with; only a new refusal is news
      if (!(failure.backoff && error?.requested?.digest === pin?.digest && error?.requested?.id === pin?.id)) fail(failure.rule, failure.message, requestedOf(target))
      retryAfter = failure.retryable ? deps.now() + RETRY_AFTER_MS : 0
      // The same package is not tried a second time for the list
      const listed = pin && list?.find(item => samePin(item.pin, pin))
      if (listed?.state === 'installing') failListed(listed, failure)
    }
  }

  function failListed(listed: ListedPin, failure: SwitchError): void {
    listed.state = 'failed'
    listed.retryAfter = deps.now() + RETRY_AFTER_MS
    if (failure.backoff && listed.reason !== null) return
    const reason = oneLine(failure.message)
    listed.retryable = failure.retryable
    if (reason === listed.reason) return
    listed.reason = reason
    deps.warn('theme.installed', 'A theme of the site\'s list was not installed; the active theme and the other themes of the list stay', `${listed.pin.id}@${listed.pin.version}: ${failure.rule}: ${reason}`)
  }

  /** Brings a pin of the list into the store: what is there, its kept package compiled again for this core, or a download. Leaves it `held` when only a download is left and the site settings were not read yet. */
  async function installListed(listed: ListedPin): Promise<void> {
    const { pin } = listed
    const { install } = deps
    if (deps.builtIn(pin.id)?.runtime.code) throw new SwitchError('code', `theme "${pin.id}" ships code in this image; the list of installed themes holds only themes without code`)
    if (await local(pin) === null) {
      if (install) {
        // The kept package compiles with no request and outside the hourly rate, but a compile that failed waits out its backoff too
        const refusal = limiter.refusal(pin)
        if (refusal?.kind === 'backoff') throw new SwitchError('limit', refusal.message, true, true)
        const outcome = await install.recompile(pin, install.options)
        if (outcome.refusal) {
          limiter.fail(pin)
          throw refusalOf(outcome.refusal)
        }
      }
      if (await local(pin) === null) {
        if (install?.enabled && !settingsRead) {
          listed.held = true
          return
        }
        await download(pin)
      }
    }
    listed.state = 'installed'
    listed.reason = null
    // Also for one found in the store: another server that shares it may have installed it
    deps.onList?.()
  }

  /** Reads the list of the site settings. A list that breaks its grammar is logged once and ignored whole: the last valid one stays. */
  function readList(raw: unknown): void {
    settingsRead = true
    const read = pinListOf(raw)
    if (read && 'problem' in read) {
      const key = JSON.stringify(raw)
      if (key !== refusedList) deps.warn('theme.installed', 'The list of installed themes in the site settings is not valid and is ignored whole; the last valid list stays', read.problem)
      refusedList = key
    } else {
      refusedList = ''
      listDecided = true
      if (takeList(read?.pins ?? null)) {
        remember()
        deps.onList?.()
      }
    }
    for (const listed of list ?? []) {
      listed.held = false
      if (listed.state === 'failed' && listed.retryable && deps.now() >= listed.retryAfter) listed.state = 'installing'
    }
  }

  /** Follows `pins` from now on, keeping what is known of the ones already followed; `false` when they are the same. */
  function takeList(pins: ThemePin[] | null): boolean {
    const before = list
    if (JSON.stringify(before?.map(({ pin }) => pin) ?? null) === JSON.stringify(pins)) return false
    list = pins && pins.map(pin => before?.find(listed => samePin(listed.pin, pin)) ?? { pin, state: 'installing', reason: null, retryable: false, retryAfter: 0, lastTry: 0, held: false })
    return true
  }

  /** The next pin of the list to install: the one whose last download is the oldest, one never tried first, so pins that keep failing cannot keep the other listed pins from an install. */
  function waiting(): ListedPin | undefined {
    return list?.filter(({ state, held }) => state === 'installing' && !held).sort((a, b) => a.lastTry - b.lastTry)[0]
  }

  async function drain(): Promise<void> {
    try {
      await gate
      for (;;) {
        await saving
        const next = queued
        const listed = waiting()
        if (next) {
          queued = null
          await attempt(next)
        } else if (listed) {
          try {
            await installListed(listed)
          } catch (cause) {
            failListed(listed, refusalOf(cause))
          }
        } else {
          return
        }
      }
    } finally {
      running = null
    }
  }

  /** Starts the background work when there is any. */
  function wake(): void {
    if (queued || waiting()) running ??= drain()
  }

  /** Queues the theme the site settings name, unless it is the one named last and its failure may not pass yet. */
  function ask(raw: Parameters<typeof targetOf>[0]): void {
    const target = targetOf(raw)
    const key = JSON.stringify(target)
    // The same request again: try once more only when the last failure may pass (a registry that was down)
    if (key === seen && (retryAfter === 0 || deps.now() < retryAfter || target.kind === 'invalid')) return
    retryAfter = 0
    seen = key
    requested = requestedOf(target)
    if (target.kind === 'invalid') {
      fail('pin', `the pin in the site settings is not valid: ${target.reason}`)
      return
    }
    queued = target
  }

  return {
    active: () => active,
    served(digest) {
      const now = deps.now()
      if (active.runtime.digest === digest) return active
      if (lastGood?.runtime.digest === digest) return lastGood
      return retired.find(old => old.until > now && old.theme.runtime.digest === digest)?.theme
        ?? stillPreviewed().find(seen => seen.found.theme.runtime.digest === digest)?.found.theme
    },
    keeps,
    async preview({ id, version }) {
      const now = deps.now()
      previewed = stillPreviewed()
      let found = previewed.find(seen => seen.found.theme.runtime.id === id && seen.found.theme.runtime.version === version)?.found ?? null
      if (found === null) {
        const built = deps.builtIn(id)
        if (built?.runtime.version === version) {
          found = { theme: built, builtIn: true, rebuildToActivate: false }
        } else if (deps.install) {
          const { install } = deps
          const registry = install.registry(AbortSignal.abort())
          const entry = await installedVersion(install.storeDir, id, version, install.options.coreBuild, (pin, bundle) => {
            if (!keeps(pin)) throw new SwitchError('unknown', 'the site\'s list no longer holds this theme')
            registry.verify(pin, bundle)
          })
          const theme = entry === null ? null : previewOfEntry(entry)
          if (theme !== null) found = { theme, builtIn: false, rebuildToActivate: entry!.manifest.code || theme.runtime.code }
        }
      }
      if (found === null) return null
      const theme = found.theme
      previewed = [{ found, until: now + PREVIEW_SERVED_MS }, ...previewed.filter(seen => seen.found.theme !== theme)].slice(0, PREVIEW_SERVED)
      return found
    },
    observe(raw) {
      ask(raw)
      readList(raw?.installed)
      wake()
    },
    hold(until) {
      gate = until
    },
    async restore(pins) {
      for (const [pin, role] of [[pins.lastGood, 'lastGood'], [pins.active, 'active']] as const) {
        if (pin === null) continue
        let found: BuiltInTheme | null = null
        try {
          found = await local(pin)
        } catch (cause) {
          deps.warn('theme.restore', 'A remembered theme could not be loaded', oneLine(errorMessage(cause)))
        }
        if (found === null) continue
        if (role === 'lastGood') {
          lastGood = found
          lastGoodPin = pin
        } else {
          active = found
          activePin = pin
        }
      }
      if (!listDecided) {
        // Also when the settings were read first and their list is not valid: the saved one is the last valid one
        if (pins.installed) takeList(pins.installed)
        wake()
      } else if (pins.installed && list === null) {
        // The settings read before this have no list, so the saved one is out of date
        remember()
      }
    },
    reset() {
      active = deps.defaultTheme()
      activePin = null
      lastGood = null
      lastGoodPin = null
      retired = []
      requested = null
      error = null
      retryAfter = 0
      seen = ''
      list = null
      refusedList = ''
      settingsRead = false
      listDecided = false
    },
    async settled(timeoutMs) {
      if (!running) return
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([running, new Promise<void>((done) => {
        timer = setTimeout(done, timeoutMs)
      })])
      clearTimeout(timer)
    },
    status(): ThemeStatus {
      const { install } = deps
      return {
        active: identityOf(active),
        requested,
        lastGood: lastGood ? identityOf(lastGood) : null,
        error,
        pins: (list ?? []).map(({ pin, state, reason, retryable }) => ({ ...pin, state, reason: state === 'failed' ? reason : null, retryable: state === 'failed' && retryable })),
        available: {
          builtIn: deps.builtInList().map(({ id, version, code }) => ({ id, version, code })),
          registry: { install: install?.enabled === true, tiers: install ? [...install.tiers] : [] },
        },
      }
    },
  }
}
