import type { AccentColors } from './site'
import type { MarkForm } from '../../modules/theme/constants'
import type { SlotSvgElement } from '../../modules/theme/types'

/**
 * A mode id declared by the active theme (`light` | `dark` in the starter).
 *
 * @public
 */
export type ThemeMode = string

/**
 * A mode of the active theme, as the theme module lists it.
 *
 * @public
 */
export interface ThemeModeDefinition {
  id: ThemeMode
  /** The colour scheme the mode uses; the page's `data-scheme` attribute follows it. */
  scheme: 'dark' | 'light'
  /** The label when the messages have no `theme.modes.<id>` entry; `useTheme` falls back to the id. */
  name?: string
}

/** A slot whose drawing a page renders: every slot of the contract. */
export type DrawnSlot = 'ThemeMark' | 'ThemeHero' | 'ThemeDivider' | 'ThemeEmptyState' | 'ThemeIllustration' | 'ThemeProgressMarker' | 'ThemeSupportArt'

/**
 * What a page needs of the active theme, sent to the client in the payload (ADR 0009, section 6).
 *
 * @remarks
 * Read from the theme store on the server and shared by every request, so it is frozen: never change it.
 */
export interface ThemeData {
  id: string
  /** The digest of the theme's entry in the store, `/_t/<digest>/`. */
  digest: string
  modes: ThemeModeDefinition[]
  /** Role to the URL the file is served at. */
  images: Partial<Record<'favicon' | 'ogImage' | 'profile', string>>
  /** The layout variant of each region. */
  layout: Record<'header' | 'home' | 'postList' | 'article' | 'footer', string>
  /** Mermaid theme variable overrides. */
  mermaid: Record<string, string>
  /** Whether the entry ships `sections.css`, which the page sections link (`/_t/<digest>/sections.css`). */
  sections: boolean
  /**
   * The slots the theme fills with files (ADR 0005, section 4, amendment of 2026-12-01): for each, its drawings by package path (`slots/ThemeHero.compact.svg`). A `ThemeProgressMarker` drawn by its CSS alone has none.
   *
   * @defaultValue no slot is drawn
   */
  declarativeSlots?: Partial<Record<DrawnSlot, Record<string, SlotSvgElement>>>
  /**
   * What a declarative `ThemeMark` shows: `mark` of `theme.json`.
   *
   * @defaultValue `both` when `declarativeSlots` has a `ThemeMark`, else the core default renders
   */
  mark?: MarkForm
  /**
   * Whether every slot skips the component of the build, even when a theme of the build has the same id, and renders the theme's drawing or the core's default in `app/theme/defaults/`: set only for the preview of a theme the image was not built with (ADR 0019, amendment of 2026-11-25).
   *
   * @defaultValue false
   */
  defaultSlots?: boolean
}

/** The `theme.*` messages of one locale, compiled to the AST vue-i18n formats without a compiler. */
export type ThemeMessages = Record<string, unknown>

/**
 * Why a switch did not happen, for a reader to branch on: `pin` (the pin in the site settings is not valid), `unknown` (the image has no such theme),
 * `code` (a theme that ships code the image was not built with), `off` (the theme is not in the store and installing is off),
 * `tier` (its tier is not installed here), `limit` (the install rate, the backoff or the size of the store), `registry`, `install` and `integrity`.
 */
export type ThemeSwitchRule = 'pin' | 'unknown' | 'code' | 'off' | 'tier' | 'limit' | 'registry' | 'install' | 'integrity'

/** What the site settings ask for: an id alone (a theme built into the image) or an exact version and the digest of its package. */
export interface RequestedTheme {
  id: string
  version?: string
  digest?: string
}

/** A theme the server holds, as the status names it. */
export interface ThemeIdentity {
  id: string
  version?: string
  /** The `<digest>` of `/_t/<digest>/`. */
  digest: string
  /** `sha256:` of the package; the value `themeDigest` pins. */
  packageDigest: string
}

/** The last switch that did not happen. */
export interface ThemeSwitchFailure {
  rule: ThemeSwitchRule
  /** One line; it holds no URL and no file system path. */
  message: string
  /** ISO time. */
  at: string
  requested: RequestedTheme | null
}

/** A pin of the site's list of installed themes (`site.theme.installed`) and what the server has of it (ADR 0009, amendment of 2026-12-01, point 4). */
export interface ListedTheme {
  id: string
  version: string
  /** `sha256:` of the package, the value the pin holds. */
  digest: string
  /** `installed`: in a store, ready to activate; `installing`: being installed or waiting for its turn; `failed`: not installed, and `reason` says why. */
  state: 'installed' | 'installing' | 'failed'
  /** One line; it holds no URL and no file system path. `null` unless `failed`. */
  reason: string | null
  /** Whether the server tries the failure again on its own. */
  retryable: boolean
}

/**
 * What `GET /api/theme/status` answers (ADR 0009, section 6): the theme the server renders and the one the site settings ask for.
 *
 * @remarks
 * The CMS reads it to show the editor whether a change took effect and why not. It holds nothing secret: the ids and digests name public packages.
 */
export interface ThemeStatus {
  active: ThemeIdentity
  /** What the site settings name now; `null` when they name none and the instance's default applies. */
  requested: RequestedTheme | null
  /** The theme that was active before the last switch. */
  lastGood: ThemeIdentity | null
  /** Why the last attempt failed, until a later one succeeds. The active theme is the last good one meanwhile. */
  error: ThemeSwitchFailure | null
  /** The site's list of installed themes, in its order; empty when the site has none. */
  pins: ListedTheme[]
  available: {
    /** Themes compiled into the image. A code theme activates only from here, at the digest the image was built with. */
    builtIn: Array<{ id: string, version?: string, code: boolean }>
    /** Whether a data-only theme named by a pin is installed from the registry when the store lacks it, and the tiers it may have. */
    registry: { install: boolean, tiers: string[] }
  }
}

/** Who stands behind a version of the registry (ADR 0008, decision 7). */
type CatalogueTier = 'official' | 'verified' | 'community'

/** A file of a theme package that fills a slot. */
interface CatalogueSlotFile {
  /** Its path in the package, such as `slots/ThemeHero.compact.svg`. */
  file: string
  /** Its size in the package. */
  bytes: number
}

/** How an installed theme fills one slot. */
export interface CatalogueSlot {
  slot: DrawnSlot
  /**
   * `drawing`: one SVG file, or the hero and its compact file; `set`: the drawings of `ThemeIllustration`; `css`: a `ThemeProgressMarker` of CSS alone;
   * `component`: a Vue component; `default`: the theme has no file for the slot, also for a `ThemeMark` that `mark: "name"` makes the site name alone.
   */
  form: 'drawing' | 'set' | 'css' | 'component' | 'default'
  /** The files that fill the slot, sorted by path; empty for `default`. */
  files: CatalogueSlotFile[]
}

/** A file that fills a slot without a component, as an admission report lists it. */
export interface CatalogueReportSlot extends CatalogueSlotFile {
  /** The slot as the report names it: a report of a newer core may name one this core lacks. */
  slot: string
}

/** A theme of one of this server's stores, as the catalogue lists it. */
export interface CatalogueInstalledTheme {
  id: string
  version: string
  /** `sha256:` of the package: the digest the lock pins for a built-in theme from the registry, else the digest of the entry's package or file tree. */
  packageDigest: string
  /** The contract the theme declares, as `major.minor`. */
  contract: string
  /** Whether the theme ships code (a slot component or `templates/`), which only an image built with it runs (ADR 0009, section 4). */
  code: boolean
  /** `built-in`: compiled into the image; `deployment`: installed into `MICELIO_THEME_STORE`. */
  store: 'built-in' | 'deployment'
  /** The `name` of the theme's `theme.json`, or `null` when it has none. */
  name: string | null
  /** The modes of the theme's `theme.json`, in its order: the first is the default. */
  modes: ThemeModeDefinition[]
  /** The variant of each region: the theme's `layout`, with the core's first variant for a region it omits. */
  layout: ThemeData['layout']
  /** The seven slots of the contract, in its order, and how the theme fills each. */
  slots: CatalogueSlot[]
  /** From the index, when it lists this version with this package digest. */
  tier?: CatalogueTier
  /** The SPDX id of the index, when it lists this version with this package digest. */
  license?: string
  /** The digest of the admission report the index names for this version, when it lists it with this package digest. */
  report?: string
}

/** One version of a theme of the registry's index, as the catalogue lists it. */
export interface CatalogueVersion {
  version: string
  /** `sha256:` of the package. */
  digest: string
  contract: string
  license: string
  tier: CatalogueTier
  /** `licensed` versions are listed as the index lists them; nothing here downloads them. */
  distribution: 'public' | 'licensed'
  status: 'published' | 'yanked' | 'incompatible'
  code: boolean
  /** The digest of the version's admission report, when the index names one. */
  report?: string
  /** Whether this core runs the version: it implements its contract and the index does not mark it incompatible with this core. */
  runs: boolean
}

/** A theme of the registry's index, its versions newest first. */
export interface CatalogueTheme {
  id: string
  versions: CatalogueVersion[]
}

/** A newer version of an installed theme that this server could take. */
export interface CatalogueUpdate {
  id: string
  /** The installed version. */
  from: string
  store: CatalogueInstalledTheme['store']
  /** The newest version of the index that is `published`, newer than `from` and runs on this core. */
  version: string
  digest: string
}

/** The result of one check of an admission report (`themes/admission-report.schema.json`); `missing`: the job that should have produced it did not. */
export type CatalogueCheckStatus = 'passed' | 'failed' | 'skipped' | 'missing'

/** The results of the automatic checks of an admission report. */
export interface CatalogueChecks {
  /** `theme:check`, as the report says. */
  static: CatalogueCheckStatus
  /** Visual regression and axe, as the report says. */
  quality: CatalogueCheckStatus
  /** The worst of the performance runs, in the order `failed`, `missing`, `skipped`, `passed`; `missing` when the report has no run. */
  performance: CatalogueCheckStatus
}

/** The manual accessibility check of an admission report (`docs/themes/accessibility-checklist.md`). */
export interface CatalogueAccessibility {
  status: 'passed' | 'passed-with-core-failures' | 'partial' | 'failed'
  /** Whether the record is for the version the report admitted. */
  current: boolean
  /** When the checklist was run (`YYYY-MM-DD`), from the record; `null` when the record has none. */
  date: string | null
}

/** The result of an admission report the index names, read from the registry after its digest matched. */
export interface CatalogueReport {
  id: string
  version: string
  /** The `report` digest of the index. */
  digest: string
  /** Whether admission found no error. */
  ok: boolean
  /** The Markdown summary of the report (`reportSummary`). */
  summary: string
  checks: CatalogueChecks
  /** The report's manual accessibility check, or `null` when the report has none. */
  accessibility: CatalogueAccessibility | null
  /** The files that fill a slot without a component, as the report lists them, without an entry whose `slot` is not a plain name (letters only) or whose `file` is not a plain path under `slots/`; empty when it lists none. */
  declarativeSlots: CatalogueReportSlot[]
  /** The size of the `.tgz` the report admitted, or `null` when the report has no package. */
  packageBytes: number | null
}

/**
 * What `GET /api/theme/catalogue` answers: the installed themes, the registry's themes, the updates and the admission reports, for the Themes page of the CMS (bogd3v/micelio-plugin-core#59).
 *
 * @remarks
 * Built in the background from the signed index and the stores, and answered from memory (ADR 0009, sections 3 and 6). It holds nothing secret: no token, licence key, URL query or file system path.
 */
export interface ThemeCatalogue {
  installed: CatalogueInstalledTheme[]
  /** The themes of the verified index, by id; `null` when the index has not been read or did not verify. */
  registry: CatalogueTheme[] | null
  /** Why the last read of the index failed, or why none is made; one line with no URL and no path. `null` after a read that succeeded. */
  reason: string | null
  updates: CatalogueUpdate[]
  /** At most 50: the newest `published` version of each theme and each installed version, for those whose report was read. */
  reports: CatalogueReport[]
}

/** One drawing of an installed theme, as an image. */
export interface ThemeContentsDrawing {
  slot: DrawnSlot
  /** The package path of the drawing, as `slots/ThemeHero.svg`. */
  file: string
  /** A `data:image/svg+xml;base64,…` URL of an SVG written from the validated tree of the drawing, never the package's file. */
  image: string
}

/**
 * What `GET /api/theme/contents` answers: what an installed theme ships, for the page "What it ships" of the CMS (bogd3v/micelio-plugin-core#293).
 */
export interface ThemeContents {
  id: string
  version: string
  /** The digest of the package the answer is about, as the catalogue lists it. */
  packageDigest: string
  /** Each drawing, in the order of the slots of the contract and then by path; a slot component and a progress marker of CSS alone have none. */
  drawings: ThemeContentsDrawing[]
  /** The font families of the theme, each once, in the order of `theme.json`. */
  fonts: string[]
  /** The locales of the theme's messages, sorted. */
  languages: string[]
}

/** One pair of the contrast matrix of ADR 0005, section 1, in one mode: a foreground role on a surface. */
export interface ContrastPairResult {
  role: string
  surface: string
  /** The measured WCAG 2 ratio, floored to two decimals as `theme:check` prints it; `null` when a color cannot be measured. */
  ratio: number | null
  min: number
  /** Whether the unrounded ratio reaches `min`. */
  passes: boolean
}

/** The contrast matrix of one mode of the active theme, with the candidate accent applied. */
export interface ContrastModeReport {
  mode: string
  /** The accent family the candidate resolves to, after the adjustment of ADR 0005 section 8; `null` when the theme's own accent stays (no candidate, the theme's own color, or none that reaches contrast). */
  accent: AccentColors | null
  pairs: ContrastPairResult[]
}

/** What `GET /_micelio/contrast` answers: the active theme's matrix in every mode, as `theme:check` measures it. */
export interface ContrastReportResponse {
  data: {
    /** The id of the active theme. */
    theme: string
    modes: ContrastModeReport[]
  }
}
