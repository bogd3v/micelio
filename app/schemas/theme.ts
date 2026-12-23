import { z } from 'zod'
import type { CatalogueAccessibility, CatalogueChecks, CatalogueInstalledTheme, CatalogueReport, CatalogueReportSlot, CatalogueSlot, CatalogueTheme, CatalogueUpdate, CatalogueVersion, ContrastModeReport, ContrastPairResult, ContrastReportResponse, ThemeCatalogue, ThemeContents, ThemeContentsDrawing, ThemeStatus } from '~/interfaces/theme'
import { SLOT_NAMES } from '../../modules/theme/constants'
import { responseSchema } from './response'

const requested = z.strictObject({ id: z.string(), version: z.string().optional(), digest: z.string().optional() })
const identity = z.strictObject({ id: z.string(), version: z.string().optional(), digest: z.string(), packageDigest: z.string() })

/** The answer of `GET /api/theme/status`. */
export const themeStatusSchema = responseSchema<ThemeStatus>()(
  z.strictObject({
    active: identity.meta({ description: 'The theme every page renders now.' }),
    requested: requested.nullable().meta({ description: 'What the site settings name now; `null` when they name none and the instance default applies.' }),
    lastGood: identity.nullable().meta({ description: 'The theme that was active before the last switch.' }),
    error: z.strictObject({
      rule: z.enum(['pin', 'unknown', 'code', 'off', 'tier', 'limit', 'registry', 'install', 'integrity']),
      message: z.string(),
      at: z.string(),
      requested: requested.nullable(),
    }).nullable().meta({ description: 'Why the last attempt to switch failed, until a later one succeeds; the active theme stays meanwhile. The message is one line with no URL and no file system path.' }),
    pins: z.array(z.strictObject({
      id: z.string(),
      version: z.string(),
      digest: z.string().meta({ description: '`sha256:` of the package, the value the pin holds.' }),
      state: z.enum(['installed', 'installing', 'failed']).meta({ description: '`installing` is also a pin that waits for its turn.' }),
      reason: z.string().nullable().meta({ description: 'Why the pin is not installed, as one line with no URL and no file system path; `null` unless it failed.' }),
      retryable: z.boolean().meta({ description: 'Whether the server tries the failure again on its own; a package it refused is not tried again.' }),
    })).meta({ description: 'The list of installed themes of the site settings, in its order, with what the server has of each; empty when the site has none.' }),
    available: z.strictObject({
      builtIn: z.array(z.strictObject({ id: z.string(), version: z.string().optional(), code: z.boolean() })),
      registry: z.strictObject({ install: z.boolean(), tiers: z.array(z.string()) }),
    }).meta({ description: 'What this image can activate: the themes compiled into it (a code theme only from here) and whether data-only themes are installed from the registry, with the tiers allowed.' }),
  }).meta({ id: 'ThemeStatus', description: 'The theme the server renders, the one the site settings ask for, and why a switch did not happen.' }),
)

const tier = z.enum(['official', 'verified', 'community'])

const catalogueSlot = responseSchema<CatalogueSlot>()(
  z.strictObject({
    slot: z.enum(SLOT_NAMES),
    form: z.enum(['drawing', 'set', 'css', 'component', 'default']),
    files: z.array(z.strictObject({ file: z.string(), bytes: z.int().min(0) })).meta({ description: 'The files that fill the slot, by package path, with their size in the package; empty for `default`.' }),
  }).meta({ id: 'CatalogueSlot', description: 'How a theme fills a slot: `drawing` (one SVG file, or the hero and its compact file), `set` (the illustrations), `css` (a progress marker of CSS alone), `component`, or `default` (no file).' }),
)

const catalogueReportSlot = responseSchema<CatalogueReportSlot>()(
  z.strictObject({ slot: z.string(), file: z.string(), bytes: z.int().min(0) })
    .meta({ id: 'CatalogueReportSlot', description: 'A file that fills a slot without a component, as the admission report lists it.' }),
)

const catalogueInstalled = responseSchema<CatalogueInstalledTheme>()(
  z.strictObject({
    id: z.string(),
    version: z.string(),
    packageDigest: z.string(),
    contract: z.string(),
    code: z.boolean(),
    store: z.enum(['built-in', 'deployment']),
    name: z.string().nullable().meta({ description: 'The `name` of the theme\'s `theme.json`; `null` when it has none.' }),
    modes: z.array(z.strictObject({ id: z.string(), scheme: z.enum(['dark', 'light']), name: z.string().optional() }))
      .meta({ description: 'The modes of the theme\'s `theme.json`, in its order: the first is the default.' }),
    layout: z.strictObject({ header: z.string(), home: z.string(), postList: z.string(), article: z.string(), footer: z.string() })
      .meta({ description: 'The variant of each region: the theme\'s `layout`, with the core\'s first variant for a region it omits.' }),
    slots: z.array(catalogueSlot).length(SLOT_NAMES.length).meta({ description: 'Every slot of the contract, in its order.' }),
    tier: tier.optional(),
    license: z.string().optional(),
    report: z.string().optional(),
  }).meta({ id: 'CatalogueInstalledTheme', description: 'A theme of the built-in or the deployment store; `tier`, `license` and `report` come from the index when it lists this version with this package digest.' }),
)

const catalogueVersion = responseSchema<CatalogueVersion>()(
  z.strictObject({
    version: z.string(),
    digest: z.string(),
    contract: z.string(),
    license: z.string(),
    tier,
    distribution: z.enum(['public', 'licensed']),
    status: z.enum(['published', 'yanked', 'incompatible']),
    code: z.boolean(),
    report: z.string().optional(),
    runs: z.boolean().meta({ description: 'Whether this core implements the contract of the version and the index does not mark it incompatible with this core.' }),
  }).meta({ id: 'CatalogueVersion', description: 'A version of the index, as the index lists it, with whether this core runs it.' }),
)

const catalogueTheme = responseSchema<CatalogueTheme>()(
  z.strictObject({ id: z.string(), versions: z.array(catalogueVersion) }).meta({ id: 'CatalogueTheme', description: 'A theme of the index, its versions newest first.' }),
)

const catalogueUpdate = responseSchema<CatalogueUpdate>()(
  z.strictObject({ id: z.string(), from: z.string(), store: z.enum(['built-in', 'deployment']), version: z.string(), digest: z.string() })
    .meta({ id: 'CatalogueUpdate', description: 'The newest version of the index that is published, newer than the installed `from` and runs on this core.' }),
)

const checkStatus = z.enum(['passed', 'failed', 'skipped', 'missing'])

const catalogueChecks = responseSchema<CatalogueChecks>()(
  z.strictObject({
    static: checkStatus,
    quality: checkStatus,
    performance: checkStatus.meta({ description: 'The worst of the performance runs, in the order `failed`, `missing`, `skipped`, `passed`; `missing` when the report has no run.' }),
  }).meta({ id: 'CatalogueChecks', description: 'The results of the automatic checks of an admission report; `missing`: the job that should have produced one did not.' }),
)

const catalogueAccessibility = responseSchema<CatalogueAccessibility>()(
  z.strictObject({
    status: z.enum(['passed', 'passed-with-core-failures', 'partial', 'failed']),
    current: z.boolean().meta({ description: 'Whether the record is for the version the report admitted.' }),
    date: z.string().nullable().meta({ description: 'When the checklist was run, from the record; `null` when the record has none.' }),
  }).meta({ id: 'CatalogueAccessibility', description: 'The manual accessibility check of an admission report.' }),
)

const catalogueReport = responseSchema<CatalogueReport>()(
  z.strictObject({
    id: z.string(),
    version: z.string(),
    digest: z.string(),
    ok: z.boolean(),
    summary: z.string(),
    checks: catalogueChecks,
    accessibility: catalogueAccessibility.nullable(),
    declarativeSlots: z.array(catalogueReportSlot).meta({ description: 'Empty when the report lists none.' }),
    packageBytes: z.int().min(0).nullable().meta({ description: 'The size of the package the report admitted; `null` when the report has no package.' }),
  })
    .meta({ id: 'CatalogueReport', description: 'The result, the Markdown summary, the check results and the manual accessibility check of an admission report, read from the registry after its bytes matched the digest the index names.' }),
)

/** The answer of `GET /api/theme/catalogue`. */
export const themeCatalogueSchema = responseSchema<ThemeCatalogue>()(
  z.strictObject({
    installed: z.array(catalogueInstalled),
    registry: z.array(catalogueTheme).nullable().meta({ description: 'The themes of the verified index; `null` when the index has not been read or did not verify.' }),
    reason: z.string().nullable().meta({ description: 'Why the last read of the index failed, or why none is made, as one line with no URL and no path; `null` after a read that succeeded.' }),
    updates: z.array(catalogueUpdate),
    reports: z.array(catalogueReport).max(50),
  }).meta({ id: 'ThemeCatalogue', description: 'The installed themes, the registry\'s themes, the updates and the admission reports, built in the background from the signed index and the stores.' }),
)

const themeContentsDrawing = responseSchema<ThemeContentsDrawing>()(
  z.strictObject({
    slot: z.enum(SLOT_NAMES),
    file: z.string().meta({ description: 'The package path of the drawing.' }),
    image: z.string().meta({ description: 'A `data:image/svg+xml;base64,` URL of an SVG written from the validated tree of the drawing.' }),
  }).meta({ id: 'ThemeContentsDrawing' }),
)

/** The answer of `GET /api/theme/contents`. */
export const themeContentsSchema = responseSchema<ThemeContents>()(
  z.strictObject({
    id: z.string(),
    version: z.string(),
    packageDigest: z.string().meta({ description: 'The digest of the package the answer is about, as the catalogue lists it.' }),
    drawings: z.array(themeContentsDrawing).meta({ description: 'In the order of the slots of the contract and then by path; a slot component and a progress marker of CSS alone have none.' }),
    fonts: z.array(z.string()).meta({ description: 'The font families of the theme, each once.' }),
    languages: z.array(z.string()).meta({ description: 'The locales of the theme\'s messages, sorted.' }),
  }).meta({ id: 'ThemeContents', description: 'What an installed theme ships: its drawings as images, its font families and the languages of its messages.' }),
)

const contrastPair = responseSchema<ContrastPairResult>()(
  z.strictObject({
    role: z.string(),
    surface: z.string(),
    ratio: z.number().nullable().meta({ description: 'The WCAG 2 ratio floored to two decimals, as `theme:check` prints it; `null` when a color cannot be measured.' }),
    min: z.number(),
    passes: z.boolean().meta({ description: 'Whether the unrounded ratio reaches `min`.' }),
  }).meta({ id: 'ContrastPairResult', description: 'One pair of the contrast matrix of ADR 0005, section 1: a foreground role on a surface.' }),
)

const accentColors = z.strictObject({ accent: z.string(), accentSoft: z.string(), accentHover: z.string(), onAccent: z.string() })

/** The answer of `GET /_micelio/contrast`. */
export const contrastReportResponseSchema = responseSchema<ContrastReportResponse>()(
  z.strictObject({
    data: z.strictObject({
      theme: z.string().meta({ description: 'The id of the active theme.' }),
      modes: z.array(responseSchema<ContrastModeReport>()(z.strictObject({
        mode: z.string(),
        accent: accentColors.nullable().meta({ description: 'The accent family the candidate resolves to after the contrast adjustment of ADR 0005 section 8, as `#rrggbb`; `null` when the theme\'s own accent stays.' }),
        pairs: z.array(contrastPair).meta({ description: 'Every pair of the matrix of `theme:check` for the theme\'s contract, in its order.' }),
      }).meta({ id: 'ContrastModeReport' }))),
    }),
  }).meta({ id: 'ContrastReportResponse', description: 'The contrast matrix of the active theme in every mode, with the candidate accents applied.' }),
)
