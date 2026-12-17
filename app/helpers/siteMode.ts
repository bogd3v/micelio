import type { SiteMode } from '../interfaces/site'

/** The site modes (ADR 0006, section 1). */
export const SITE_MODES = ['dynamic', 'static', 'landing'] as const satisfies readonly SiteMode[]

const DEFAULT_SITE_MODE: SiteMode = 'dynamic'

/** The mode for a `NUXT_PUBLIC_SITE_MODE` value: empty is `dynamic`, anything unknown throws. */
export function parseSiteMode(value: unknown): SiteMode {
  if (value === undefined || value === null) return DEFAULT_SITE_MODE
  // eslint-disable-next-line @typescript-eslint/no-base-to-string -- the setting may not be text; `String` keeps main's reading (`['static']` is `static`); empty text is `dynamic`, and any other text that is not a mode is refused below
  const mode = String(value).trim()
  if (mode === '') return DEFAULT_SITE_MODE
  const known = SITE_MODES.find(candidate => candidate === mode)
  if (known) return known
  throw new Error(`NUXT_PUBLIC_SITE_MODE is "${mode}" but it must be one of: ${SITE_MODES.join(', ')}.`)
}

/** Static and landing sites are prerendered: no server at runtime. */
export function isStaticMode(mode: SiteMode): boolean {
  return mode === 'static' || mode === 'landing'
}

/** The value of `runtimeConfig.public.blogEnabled`: only an explicit false turns the blog off (a landing build with no articles; dynamic and static builds never set it). */
export function isBlogEnabled(value: unknown): boolean {
  return value !== false
}
