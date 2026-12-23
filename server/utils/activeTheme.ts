import type { BuiltInTheme, ThemeCatalogueHolder } from '../lib/types'
import type { PreviewedTheme, ThemeSwitch } from '../lib/themeSwitch/types'
import type { ThemeCatalogue, ThemeContents, ThemeStatus } from '~/interfaces/theme'

// The theme this process renders and serves: one switch every reader asks (ADR 0009, section 6). Created once at boot by server/plugins/builtInTheme.ts.

let current: ThemeSwitch | undefined
let catalogue: ThemeCatalogueHolder | undefined

/** Records the switch of this process; called at boot. */
export function setThemeSwitch(themeSwitch: ThemeSwitch): void {
  current = themeSwitch
}

function themeSwitch(): ThemeSwitch {
  if (current === undefined) throw new Error('The active theme is not loaded: the built-in theme plugin has not run')
  return current
}

/** The theme the server renders now, with its verified bytes. A request keeps the one it saw first in `event.context.activeTheme`. */
export function activeTheme(): BuiltInTheme {
  return themeSwitch().active()
}

/** The theme whose files `/_t/<digest>/` may serve, or `undefined` for any other digest: the active, the last good and the ones retired within the last hour. */
export function servedTheme(digest: string): BuiltInTheme | undefined {
  return current?.served(digest)
}

/** The installed theme a preview grant names, or `null` when no store holds it; activates and installs nothing (`ThemeSwitch.preview`). */
export function previewTheme(wanted: { id: string, version: string }): Promise<PreviewedTheme | null> {
  return themeSwitch().preview(wanted)
}

/** Tells the switch the theme and the list of installed themes that the site settings of the default language hold; it switches and installs in the background, so this never waits. */
export function observeTheme(raw: Parameters<ThemeSwitch['observe']>[0]): void {
  current?.observe(raw)
}

/** What `GET /api/theme/status` answers. */
export function themeStatus(): ThemeStatus {
  return themeSwitch().status()
}

/** Records the theme catalogue of this process; called at boot. */
export function setThemeCatalogue(holder: ThemeCatalogueHolder): void {
  catalogue = holder
}

/** What `GET /api/theme/catalogue` answers: the catalogue last built in the background, with no I/O. */
export function themeCatalogue(): ThemeCatalogue {
  if (catalogue === undefined) throw new Error('The theme catalogue is not loaded: the built-in theme plugin has not run')
  return catalogue.current()
}

/** What `GET /api/theme/contents` answers, from the catalogue last built, with no I/O; `null` when it lists no theme `id` at `version`. */
export function themeContents(id: string, version: string): ThemeContents | null {
  if (catalogue === undefined) throw new Error('The theme catalogue is not loaded: the built-in theme plugin has not run')
  return catalogue.contents(id, version)
}
