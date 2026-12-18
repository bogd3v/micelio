import { existsSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { contractProblems } from './contract'
import { checkCss, checkThemeCss } from './css-rules'
import { buildTokensCss } from './tokens.mjs'
import { CONTRACT_ADDITIONS, CONTRACT_VERSION, SLOT_NAMES } from './constants'
import { contractUsageProblems, formatContractVersion } from './version'
import { readThemeBytes, readThemeFile } from './files'
import { slotProblems } from './island'
import { declarativeSlotOf, declarativeSlotProblems } from './slot-svg'
import type { ContractAddition, Hooks, InstalledTheme } from './types'
import { errorMessage } from './fields'

// ADR 0005, section 6: every installed theme is validated before the build, and a failure names the theme and the problem

/** The role CSS the build generates from theme.json goes through the same CSS rules as the theme's own stylesheets. */
function generatedRolesProblems(theme: InstalledTheme, hooks: Hooks): string[] {
  try {
    return checkCss(buildTokensCss(theme.manifest), 'theme.json (generated role CSS)', { themeId: theme.id, themeDir: theme.dir, hooks }).problems
  } catch (error) {
    return [errorMessage(error)]
  }
}

/** The declarative slots of a theme (ADR 0005, section 4, amendment of 2026-12-01), checked by `slot-svg.ts` from the files under `slots/`. */
function slotFileProblems(dir: string): string[] {
  const problems: string[] = []
  const files: Array<{ path: string, data: Uint8Array }> = []
  const entries = readdirSync(join(dir, 'slots'), { withFileTypes: true, recursive: true })
  for (const entry of entries.filter(found => !found.isDirectory())) {
    const file = join(entry.parentPath, entry.name)
    const path = relative(dir, file).split(sep).join('/')
    if (declarativeSlotOf(path) === undefined) {
      files.push({ path, data: new Uint8Array() })
      continue
    }
    const read = readThemeBytes(dir, file)
    if ('problem' in read) problems.push(read.problem)
    else files.push({ path, data: read.data })
  }
  return [...problems, ...declarativeSlotProblems(files)]
}

/** `mark` is the declarative form of `ThemeMark` (one form per slot), and all of it but `name` needs the drawing. */
function markProblems({ manifest: { mark }, dir }: InstalledTheme): string[] {
  if (!mark) return []
  if (existsSync(join(dir, 'slots/ThemeMark.vue'))) return [`mark "${mark}" and slots/ThemeMark.vue are two forms of ThemeMark; keep one`]
  if (mark !== 'name' && !existsSync(join(dir, 'slots/ThemeMark.svg'))) return [`mark "${mark}" needs slots/ThemeMark.svg`]
  return []
}

/** What the package itself must hold: referenced fonts, slot files that are slots, declarative slots that pass their check, and CSS that follows the rules. */
function packageProblems(theme: InstalledTheme, hooks: Hooks): string[] {
  const { manifest, dir } = theme
  const problems: string[] = []
  for (const font of manifest.fonts ?? []) {
    if (!existsSync(join(dir, 'fonts', font.file))) problems.push(`font file "${font.file}" is not in fonts/`)
  }
  for (const [role, file] of Object.entries(manifest.images ?? {})) {
    if (!existsSync(join(dir, 'images', file))) problems.push(`images.${role}: "${file}" is not in images/`)
  }
  const slots: readonly string[] = SLOT_NAMES
  const slotsDir = join(dir, 'slots')
  if (existsSync(slotsDir)) {
    const options: Record<string, { island?: boolean } | undefined> = manifest.slots ?? {}
    for (const file of readdirSync(slotsDir).filter(file => file.endsWith('.vue'))) {
      const name = file.slice(0, -4)
      if (!slots.includes(name)) problems.push(`slots/${file} is not a slot; the slots are ${SLOT_NAMES.join(', ')}`)
      else {
        const source = readThemeFile(dir, join(slotsDir, file))
        problems.push(...('problem' in source ? [source.problem] : slotProblems(source.text, `slots/${file}`, Boolean(options[name]?.island))))
      }
    }
    problems.push(...slotFileProblems(dir))
  }
  problems.push(...markProblems(theme))
  problems.push(...checkThemeCss({ themeId: manifest.id, themeDir: dir, hooks }))
  problems.push(...generatedRolesProblems(theme, hooks))
  return problems
}

/**
 * Every problem of a theme, without its name; the usage of the contract and the package are checked only when theme.json is valid.
 *
 * @param additions - What the contract minors added; the core's own list by default, a parameter for tests.
 */
export function themeProblems(theme: InstalledTheme, hooks: Hooks, additions: readonly ContractAddition[] = CONTRACT_ADDITIONS): string[] {
  const problems = contractProblems(theme.manifest)
  if (problems.length) return problems
  return [...contractUsageProblems(theme, hooks, additions), ...packageProblems(theme, hooks)]
}

/**
 * Throws one Error that lists, for each invalid theme, its name and every problem.
 *
 * @param additions - What the contract minors added; the core's own list by default, a parameter for tests.
 */
export function validateThemes(themes: InstalledTheme[], hooks: Hooks, additions: readonly ContractAddition[] = CONTRACT_ADDITIONS): void {
  const lines = themes.flatMap(theme => themeProblems(theme, hooks, additions).map(problem => `Theme "${theme.id}": ${problem}`))
  if (lines.length) throw new Error(`Invalid theme${lines.length > 1 ? 's' : ''} (contract v${formatContractVersion(CONTRACT_VERSION)}, ADR 0005):\n${lines.join('\n')}`)
}
