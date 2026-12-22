import type { Nuxt } from '@nuxt/schema'
import type { ThemeData } from './tokens.mjs'
import type { LAYOUT_REGIONS, MarkForm, SLOT_NAMES } from './constants'

/** A region of the page whose layout variant a theme can choose. */
export type LayoutRegion = typeof LAYOUT_REGIONS[number]

/** A slot a theme can fill with its own component. */
export type SlotName = typeof SLOT_NAMES[number]

/** How a slot component is rendered. */
export interface SlotOptions {
  /** Render the component as a client island instead of static markup. */
  island?: boolean
}

/** A mode as the theme declares it (the module's own type; the app's `ThemeMode` is a mode id). */
export interface ModeDefinition {
  id: string
  scheme: 'dark' | 'light'
  name?: string
}

/** A font file a theme ships and the family it provides. */
export interface ThemeFont {
  family: string
  file: string
  preload?: boolean
}

/** A `theme.json` as read from disk, before or after validation against the contract. */
export interface ThemeManifest extends ThemeData {
  id: string
  /** The contract the theme needs: `N` (meaning `N.0`) or `"N.M"`. */
  contract: number | string
  /** The theme's semantic version; required to pack it. */
  version?: string
  /** An SPDX license id or `LicenseRef-*`; required to pack it. */
  license?: string
  fonts?: ThemeFont[]
  images?: Partial<Record<'favicon' | 'ogImage' | 'profile', string>>
  layout?: Partial<Record<LayoutRegion, string>>
  slots?: Partial<Record<SlotName, SlotOptions>>
  /** What a declarative `ThemeMark` shows; with `slots/ThemeMark.svg` and no value, `both`. */
  mark?: MarkForm
  mermaid?: Record<string, string>
}

/** A theme found on disk: its id, its directory and its manifest. */
export interface InstalledTheme {
  id: string
  dir: string
  manifest: ThemeManifest
}

/** The public hooks of the core (`app/theme/hooks.json`). */
export interface Hooks {
  classes: ReadonlySet<string>
  attributes: ReadonlySet<string>
}

/** sRGB channels in 0..1. */
export interface Rgb { r: number, g: number, b: number }
/** `Rgb` with an alpha channel `a` in 0..1. */
export interface Rgba extends Rgb { a: number }

/** One contrast requirement of ADR 0005, section 1. */
export interface ContrastRule {
  /** The foreground role. */
  role: string
  /** The roles it sits on. */
  surfaces: string[]
  /** The minimum WCAG contrast ratio. */
  min: number
  /** The contract minor (`major.minor`) from which the rule applies: a theme that declares an older one is not held to it. */
  since?: string
}

/**
 * The contrast matrix of a theme as the server reads it (`runtime.json`, `GET /_micelio/contrast`): the rules `theme:check` holds it to, and the color of every role they name in each mode.
 *
 * @remarks
 * A color is sRGB with alpha, each channel in 0..1 and unrounded, so the server measures what `theme:check` measures; `null` when the role has no value or is not a color.
 */
export interface ContrastTable {
  /** The rules of the theme's contract, without `since`, and the `contrast` its tokens declare. */
  rules: ContrastRule[]
  /** Mode id, then role, to `[r, g, b, a]`. */
  modes: Record<string, Record<string, [number, number, number, number] | null>>
}

/** A piece of generated CSS, evaluated each time its template is rebuilt. */
export type CssSource = () => string

/** A theme component registered with Nuxt. */
export interface ThemeComponent {
  name: string
  filePath: string
  /** Registered globally, for `resolveComponent` (the specimen's alternate variants). */
  global?: boolean
}

/** What the setup files share: the active theme, and the lists that css.ts turns into templates. */
export interface ThemeContext {
  nuxt: Nuxt
  /** Id of the active theme at build time. */
  id: string
  roots: string[]
  /** The active theme's directory. */
  dir: string
  /** Reads the active theme again (discovery runs on every regeneration). */
  load: () => InstalledTheme
  /** Rules for each region's template, at the position of the file it replaces. */
  layoutCss: Record<LayoutRegion, CssSource[]>
  /** Components to register (slots and layout variants); data.ts adds them with addComponent. */
  components: ThemeComponent[]
}

/** A theme contract version: the major breaks a theme, the minor only adds to it (ADR 0008, decision 2). */
export interface ContractVersion {
  major: number
  minor: number
}

/** Something a contract minor added, which a theme that uses it must declare. */
export interface ContractAddition {
  /** The minor of the current major that added it. */
  minor: number
  /**
   * What was added. A `slot` is one a theme fills with a component and a `declarative slot` one it fills with files, so a component never
   * asks for the minor of the files. A `budget` is a limit of `scripts/perf/budgets.json` that a theme can fail; it binds every theme and
   * no theme declares it.
   */
  kind: 'slot' | 'declarative slot' | 'theme.json field' | 'layout variant' | 'role' | 'hook' | 'budget'
  /** A slot name, a top-level key of `theme.json`, `region:variant`, a role name, a hook class or attribute, or a budget metric. */
  name: string
}

/** The contract a theme declares, the lowest it can declare for what it uses, and what the core implements, as `major.minor`. */
export interface ContractUsage {
  declared: string
  used: string
  core: string
}

/**
 * One mode, every color as opaque `#rrggbb`. `accent-soft`, `accent-hover` and `on-accent` are the theme's own
 * values, for reference only: an accent override derives new ones.
 */
export interface ModePalette {
  'scheme': 'dark' | 'light'
  'surface': string
  'surface-raised': string
  'surface-sunken': string
  'ink': string
  'on-ink': string
  'accent': string
  'accent-soft': string
  'accent-hover': string
  'on-accent': string
  'link-soft': string
  /** The theme defines `link` as the accent, so an accent override moves it. */
  'linkIsAccent': boolean
  /** Same for `focus`. */
  'focusIsAccent': boolean
  /** The theme defines `link-soft` as `{accent-soft}`, so an accent override moves it. */
  'linkSoftIsAccentSoft': boolean
  /** The theme omits `link-soft`, so the core default (a mix of `link` into `surface`) applies and follows `link`. */
  'linkSoftIsDefault': boolean
}

/** A validated element of a declarative slot: a name of `SLOT_SVG_ELEMENTS`, attributes of `SLOT_SVG_ATTRIBUTES` (`slot-svg.ts`, or `aria-*`) with checked values, and its children. */
export interface SlotSvgElement {
  name: string
  attributes: Record<string, string>
  /** Elements, or text inside `title` and `desc` only. */
  children: Array<SlotSvgElement | string>
}
