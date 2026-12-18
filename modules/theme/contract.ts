import { z } from 'zod'
import { QUOTED_VALUE, REQUIRED_ROLES, TYPE_FAMILIES, TYPE_STEPS, UNSAFE_VALUE } from './roles.mjs'
import type { RoleGroup } from './roles.mjs'
import { CONTRACT_VERSION, LAYOUT_REGIONS, MARK_FORMS, SLOT_NAMES, SPDX_LICENSE_IDS, THEME_ID, THEME_VERSION, VERSION_MAX_LENGTH } from './constants'
import { REGION_VARIANTS } from './layout/variants'
import { fieldOf } from './fields'
import { formatContractVersion, parseContractVersion } from './version'

// Contract v2 (ADR 0005, section 6), defined once: the build validates every installed theme with it
// and `npm run theme:schema` generates themes/theme.schema.json from it.

/** The init script stays under 2 KB (ADR 0004: it is inline on every page). */
export const MAX_MODES = 6
const THEME_ID_HINT = 'lowercase letters and digits in groups separated by single hyphens, 1 to 64 characters'
/** Ids no theme may take: its own `<id>-*` classes could not be told apart from the core's (ADR 0005, amendment of 2026-10-08). */
const RESERVED_THEME_IDS: readonly string[] = ['myc', 'micelio']

/** Why `id` cannot be a theme id, or `null` when it can. */
export function themeIdProblem(id: string): string | null {
  if (!THEME_ID.test(id)) return `"id" must match ${THEME_ID} (${THEME_ID_HINT})`
  if (RESERVED_THEME_IDS.includes(id)) return `"id" "${id}" is reserved for the core: a theme's own classes (<id>-*) must not be confusable with the core's`
  // /theme/images/ is the build theme's folder, so a theme "images" would be served at the ambiguous /theme/images/images/ (ADR 0009, 2026-10-23)
  if (id === 'images') return `"id" "images" is reserved: another theme's images are served at /theme/<id>/images/, which would collide with /theme/images/`
  return null
}
/**
 * Pattern of a font file in `fonts` of `theme.json`: a bare `.woff2` name, found in the theme's `fonts/` folder.
 *
 * @remarks
 * Not the `FONT_FILE` of `assets.ts`, which also lets the static copy serve `.woff` and license text files. A theme can declare
 * only `.woff2` fonts in `theme.json`.
 */
export const FONT_FILE = /^[\w.-]+\.woff2$/
const LICENSE_REF = /^LicenseRef-[A-Za-z0-9.-]+$/
const MODE_ID = /^[\w-]+$/
const NAME = /^[\w-]+$/

const THEMED_GROUPS: RoleGroup[] = ['color', 'shadow']
const FLAT_GROUPS: RoleGroup[] = ['spacing', 'radius', 'size', 'motion']

const Mode = z.object({
  id: z.string().regex(MODE_ID, { error: iss => `mode id "${String(iss.input)}" must match ^[\\w-]+$` }).describe('Goes into data-theme, CSS selectors and the micelio-theme storage key.'),
  scheme: z.enum(['dark', 'light'], { error: iss => `has scheme "${String(iss.input)}", expected "dark" or "light"` }).describe('Lightness of the mode; core CSS selects on data-scheme.'),
  name: z.string().optional().describe('Label of the mode in the switch.'),
})

const Modes = z.array(Mode)
  .min(1, 'declares no modes')
  .max(MAX_MODES, `declares more than ${MAX_MODES} modes, at most ${MAX_MODES} (the init script must stay under 2 KB)`)
  .superRefine((modes, ctx) => {
    const seen = new Set<string>()
    for (const mode of modes) {
      if (seen.has(mode.id)) ctx.addIssue({ code: 'custom', message: `mode "${mode.id}" is declared twice` })
      seen.add(mode.id)
    }
  })
  .describe('The first mode is the theme default.')

const Font = z.object({
  family: z.string().min(1),
  file: z.string().regex(FONT_FILE, { error: iss => `font file "${String(iss.input)}" must match ${FONT_FILE}` }).describe('A woff2 file in the theme\'s fonts/ folder.'),
  preload: z.boolean().optional(),
})

const UNSAFE_HINT = 'none of ; { } < > @ ! \\ ` /* url( image-set( src( allowed'

/** A font stack: quotes allowed. */
const FontStack = z.string().refine(value => !UNSAFE_VALUE.test(value.replace(/\{[\w-]+\}/g, '')), {
  error: iss => `has an unsafe value "${String(iss.input)}" (${UNSAFE_HINT})`,
})

/** Any other role value: no quotes either. */
const RoleValue = FontStack.refine(value => !QUOTED_VALUE.test(value), {
  error: iss => `has a quoted value "${String(iss.input)}" (quotes are for font stacks only)`,
})

const Token = z.strictObject({
  name: z.string().regex(NAME, { error: iss => `token name "${String(iss.input)}" must match ^[\\w-]+$` }),
  value: z.union([RoleValue, z.record(z.string(), RoleValue)]).describe('A value, or one value per mode id (color and shadow groups only). `{name}` references another token.'),
  at: z.record(z.string(), RoleValue).optional().describe('Values from a min-width on (single-value tokens only).'),
  usage: z.string().optional(),
  contrast: z.array(z.strictObject({
    on: z.string().regex(NAME, { error: iss => `contrast "on" "${String(iss.input)}" must be a color role or token name` }).describe('A color role or token this one sits on.'),
    min: z.number().min(1).max(21).describe('Minimum WCAG contrast ratio on it, in every mode.'),
  })).optional().describe('Extra contrast assertions, checked by `npm run theme:check` on top of the contract\'s rule table.'),
})

const TokenGroup = z.strictObject({ note: z.string().optional(), tokens: z.array(Token) })

const TypeStyle = z.strictObject({
  name: z.string().regex(NAME),
  fontSize: z.string(),
  lineHeight: z.string(),
  fontWeight: z.number(),
  letterSpacing: z.string().optional(),
  usage: z.string().optional(),
  sample: z.string().optional(),
})

const Type = z.strictObject({
  families: z.record(z.string(), FontStack).describe(`Font stacks: ${TYPE_FAMILIES.join(', ')}.`),
  groups: z.array(z.strictObject({ name: z.string().optional(), family: z.string(), styles: z.array(TypeStyle) })),
})

const ImageFile = z.string().regex(/^[\w.-]+\.(png|jpe?g|webp|avif|gif|svg)$/i, { error: iss => `image "${String(iss.input)}" must be a png, jpg, webp, avif, gif or svg file name` })

const Images = z.strictObject({
  favicon: ImageFile.optional().describe('Default favicon, when the site settings have none.'),
  ogImage: ImageFile.optional().describe('Default share image of pages that have no cover.'),
  profile: ImageFile.optional().describe('Picture of the about profile block when the content has no photo.'),
})

const Slot = z.strictObject({ island: z.boolean({ error: 'must be true or false' }).optional().describe('True when the slot needs JavaScript (ADR 0005, section 12).') }, { error: 'must be an object such as { "island": true }' })

// Written out, in the order of `SLOT_NAMES`: `satisfies` fails when a slot is missing, and the JSON Schema keeps this order
const slotShape = {
  ThemeMark: Slot.optional(),
  ThemeHero: Slot.optional(),
  ThemeDivider: Slot.optional(),
  ThemeEmptyState: Slot.optional(),
  ThemeIllustration: Slot.optional(),
  ThemeProgressMarker: Slot.optional(),
  ThemeSupportArt: Slot.optional(),
} satisfies Record<typeof SLOT_NAMES[number], z.ZodOptional<typeof Slot>>

const Slots = z.strictObject(
  slotShape,
  { error: iss => iss.code === 'unrecognized_keys' ? `declares the slot "${iss.keys.join('", "')}", which is not one of ${SLOT_NAMES.join(', ')}` : undefined },
)

function variantOf(region: typeof LAYOUT_REGIONS[number]): z.ZodOptional<z.ZodEnum<{ [key: string]: string }>> {
  const variants = REGION_VARIANTS[region].variants
  return z.enum(variants, { error: iss => `"${String(iss.input)}" is not a known variant; expected one of: ${variants.join(', ')}` }).optional()
}

const layoutShape = {
  header: variantOf('header'),
  home: variantOf('home'),
  postList: variantOf('postList'),
  article: variantOf('article'),
  footer: variantOf('footer'),
} satisfies Record<typeof LAYOUT_REGIONS[number], unknown>

const Layout = z.strictObject(
  layoutShape,
  { error: iss => iss.code === 'unrecognized_keys' ? `names the region "${iss.keys.join('", "')}", which is not one of ${LAYOUT_REGIONS.join(', ')}` : undefined },
)

/** Why a declared contract is another major (or malformed), with the way out. */
const contractError = (iss: { input?: unknown }): string => `declares contract ${JSON.stringify(iss.input)}, this build implements contract ${CONTRACT_VERSION.major} (see "Upgrade notes" in docs/themes/creating-a-theme.md)`

/** `N` (meaning `N.0`) or `"N.M"`, for the major this build implements; another major fails with the migration note. */
const Contract = z.union([
  z.literal(CONTRACT_VERSION.major, { error: contractError }),
  z.string({ error: contractError }).regex(new RegExp(`^${CONTRACT_VERSION.major}\\.(0|[1-9]\\d*)$`), { error: contractError }),
], { error: contractError }).refine(value => (parseContractVersion(value)?.minor ?? 0) <= CONTRACT_VERSION.minor, {
  error: iss => `needs contract ${String(iss.input)}; this core implements ${formatContractVersion(CONTRACT_VERSION)} (what each minor added: docs/themes/contract-changelog.md)`,
}).describe(`The contract version the theme needs: ${CONTRACT_VERSION.major} (meaning ${CONTRACT_VERSION.major}.0) or "${CONTRACT_VERSION.major}.M". A minor above the core's fails, and so does one below what the theme uses (docs/themes/contract-changelog.md).`)

/** The current contract as zod. Cross-field rules (roles per mode) are in the refinement at the end. */
export const ThemeSchema = z.strictObject({
  $schema: z.string().optional(),
  contract: Contract,
  id: z.string().regex(THEME_ID, { error: `"id" must match ${THEME_ID} (${THEME_ID_HINT})` }).refine(id => !RESERVED_THEME_IDS.includes(id), { error: iss => themeIdProblem(String(iss.input)) ?? 'reserved id' }).describe('The folder name.'),
  name: z.string().optional(),
  version: z.string({ error: 'must be a string such as "1.0.0"' })
    .max(VERSION_MAX_LENGTH, { error: `is longer than ${VERSION_MAX_LENGTH} characters, at most ${VERSION_MAX_LENGTH}` })
    .regex(THEME_VERSION, { error: iss => `${JSON.stringify(iss.input)} is not a semantic version without build metadata (1.2.3 or 1.2.3-rc.1)` })
    .optional()
    .describe('The theme\'s own semantic version, without build metadata. Optional for a local theme, required to pack it.'),
  license: z.union([z.enum(SPDX_LICENSE_IDS), z.string().regex(LICENSE_REF)], {
    error: iss => typeof iss.input === 'string'
      ? `${JSON.stringify(iss.input)} is not a known SPDX license id or a LicenseRef-<name> (letters, digits, "." and "-"); a proprietary theme uses LicenseRef-<name>`
      : 'must be a string such as "MIT" or "LicenseRef-Acme-1.0"',
  })
    .optional()
    .describe('An SPDX license id (one id, not an expression) or LicenseRef-<name> for a proprietary theme. Optional for a local theme, required to pack it.'),
  modes: Modes,
  fonts: z.array(Font).optional(),
  images: Images.optional().describe('Files of images/ the core uses as defaults; they are served at /theme/images/.'),
  layout: Layout.optional().describe('Variant of each region; an omitted region uses the core default (the first variant).'),
  slots: Slots.optional().describe('Options of the closed list of slots; the component itself is slots/<Name>.vue.'),
  mark: z.enum(MARK_FORMS, { error: iss => `mark "${String(iss.input)}" must be one of ${MARK_FORMS.join(', ')}` }).optional()
    .describe('What the core renders for ThemeMark from slots/ThemeMark.svg: the symbol, the site name, or both. With the file and no value, both. Not for a theme with slots/ThemeMark.vue.'),
  color: TokenGroup,
  shadow: TokenGroup,
  spacing: TokenGroup,
  radius: TokenGroup,
  size: TokenGroup,
  motion: TokenGroup,
  type: Type,
  mermaid: z.record(z.string(), z.string()).optional().describe('Overrides of Mermaid themeVariables, as roles.'),
  sections: z.record(z.string(), z.unknown()).optional().describe('Reserved for the section catalog (ADR 0005, section 11).'),
}).superRefine((theme, ctx) => {
  const problem = (message: string): void => ctx.addIssue({ code: 'custom', message })
  const modeIds = theme.modes.map(mode => mode.id)

  for (const group of [...THEMED_GROUPS, ...FLAT_GROUPS]) {
    const tokens = theme[group].tokens
    const names = new Set(tokens.map(token => token.name))
    for (const role of REQUIRED_ROLES[group]) {
      if (!names.has(role)) problem(`misses the role "${role}" in "${group}"`)
    }
    for (const token of tokens) {
      if (token.contrast && group !== 'color') problem(`${group} role "${token.name}" declares "contrast", which only color tokens allow`)
      const value = token.value
      const perMode = typeof value === 'object'
      if (THEMED_GROUPS.includes(group)) {
        if (token.at) problem(`${group} role "${token.name}" uses "at", which only applies to single-value roles`)
        if (typeof value !== 'object') continue
        for (const id of modeIds) {
          if (!(id in value)) problem(`role "${token.name}" has no value for the mode "${id}"`)
        }
        for (const id of Object.keys(value)) {
          if (!modeIds.includes(id)) problem(`role "${token.name}" has a value for the mode "${id}", which the theme does not declare`)
        }
      } else if (perMode) {
        problem(`${group} role "${token.name}" has per-mode values, which only the color and shadow groups allow`)
      }
    }
  }

  for (const family of TYPE_FAMILIES) {
    if (!(family in theme.type.families)) problem(`misses the font family "${family}" in "type.families"`)
  }
  const steps = new Set(theme.type.groups.flatMap(group => group.styles.map(style => style.name)))
  for (const step of TYPE_STEPS) {
    if (!steps.has(step)) problem(`misses the type step "${step}" in "type.groups"`)
  }
  const families = new Set(Object.keys(theme.type.families))
  for (const group of theme.type.groups) {
    if (!families.has(group.family)) problem(`type group uses the family "${group.family}", which "type.families" does not declare`)
  }
})

/** A `theme.json` that passed the contract, typed as `ThemeSchema` infers it. */
export type ThemeContract = z.infer<typeof ThemeSchema>

function formatPath(path: ReadonlyArray<PropertyKey>): string {
  return path.map(String).join('.')
}

/** Every contract problem of a parsed theme.json, one line each (without the theme name). */
export function contractProblems(manifest: unknown): string[] {
  const result = ThemeSchema.safeParse(manifest)
  if (result.success) return []
  return result.error.issues.map((issue) => {
    const path = formatPath(issue.path)
    return path ? `${path}: ${issue.message}` : issue.message
  })
}

/** Throws one Error naming the theme and listing every problem. */
export function validateContract(manifest: unknown, fallbackName = 'unknown'): void {
  const problems = contractProblems(manifest)
  if (!problems.length) return
  const id = fieldOf(manifest, 'id')
  const name = typeof id === 'string' ? id : fallbackName
  throw new Error(problems.map(problem => `Theme "${name}": ${problem}`).join('\n'))
}

/** The JSON Schema of theme.json, generated from the contract (themes/theme.schema.json). */
export function themeJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(ThemeSchema, { io: 'input', target: 'draft-2020-12', unrepresentable: 'any' }) as Record<string, unknown>
  return {
    ...schema,
    $id: 'https://github.com/bogd3v/micelio/blob/main/themes/theme.schema.json',
    title: `Micelio theme.json (contract v${formatContractVersion(CONTRACT_VERSION)})`,
  }
}
