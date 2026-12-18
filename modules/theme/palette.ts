import { toHex } from './color'
import { CONTRAST_RULES } from './constants'
import { colorsOf, contrastRulesFor, lookupFor, resolveOver } from './contrast'
import type { Lookup } from './contrast'
import type { ContrastRule, ContrastTable, ModePalette, ThemeManifest } from './types'

// The slice of the active theme the server needs to compute accent contrast at runtime (#micelio/theme-palette, Nitro only).

/** Roles whose contrast the accent override can change. */
const PALETTE_RULE_ROLES: string[] = ['accent', 'on-accent', 'link', 'focus']

interface SkippedMode {
  mode: string
  reason: string
}

/**
 * What `buildPalette` returns: the palette of every mode of a theme.
 *
 * @internal Exported for tests.
 */
export interface ThemePalette {
  /** Modes that resolved; a mode that did not is in `skipped`. */
  modes: Record<string, ModePalette>
  rules: ContrastRule[]
  skipped: SkippedMode[]
}

const COLOR_ROLES = ['surface', 'surface-raised', 'surface-sunken', 'ink', 'on-ink', 'accent', 'accent-soft', 'accent-hover', 'on-accent', 'link-soft'] as const

const MAX_ALIAS_DEPTH = 20

/** True when `role` is `target` or a chain of pure single references that ends at it. */
function isRefTo(lookup: Lookup, role: string, target: string): boolean {
  let raw = lookup(role)
  for (let depth = 0; depth < MAX_ALIAS_DEPTH && raw !== undefined; depth++) {
    const match = /^\s*(?:\{([\w-]+)\}|var\(\s*--([\w-]+)\s*\))\s*$/.exec(raw)
    const name = match?.[1] ?? match?.[2]
    if (!name) return false
    if (name === target) return true
    raw = lookup(name)
  }
  return false
}

/** Builds the palette of every mode of a theme with a valid contract. A mode that cannot be resolved is skipped, not thrown. */
export function buildPalette(manifest: ThemeManifest): ThemePalette {
  const modes: Record<string, ModePalette> = {}
  const skipped: SkippedMode[] = []
  for (const mode of manifest.modes) {
    const lookup = lookupFor(manifest, mode.id)
    const base = resolveOver(lookup, 'surface', null)
    if (typeof base === 'string') {
      skipped.push({ mode: mode.id, reason: base })
      continue
    }
    // Every role is set below, or the mode is skipped
    const colors = { 'surface': '', 'surface-raised': '', 'surface-sunken': '', 'ink': '', 'on-ink': '', 'accent': '', 'accent-soft': '', 'accent-hover': '', 'on-accent': '', 'link-soft': '' } satisfies Record<typeof COLOR_ROLES[number], string>
    let failure: string | null = null
    for (const role of COLOR_ROLES) {
      const color = resolveOver(lookup, role, role === 'surface' ? null : base)
      if (typeof color === 'string') {
        failure = color
        break
      }
      colors[role] = toHex(color)
    }
    if (failure) {
      skipped.push({ mode: mode.id, reason: failure })
      continue
    }
    modes[mode.id] = {
      scheme: mode.scheme,
      ...colors,
      linkIsAccent: isRefTo(lookup, 'link', 'accent'),
      focusIsAccent: isRefTo(lookup, 'focus', 'accent'),
      linkSoftIsAccentSoft: isRefTo(lookup, 'link-soft', 'accent-soft'),
      linkSoftIsDefault: !manifest.color.tokens.some(token => token.name === 'link-soft'),
    }
  }
  return { modes, rules: CONTRAST_RULES.filter(rule => PALETTE_RULE_ROLES.includes(rule.role) && !rule.since), skipped }
}

/** The contrast matrix of a theme with a valid contract, for the server to measure as `theme:check` does (`ContrastTable`). */
export function buildContrastTable(manifest: ThemeManifest): ContrastTable {
  const rules = contrastRulesFor(manifest)
  const roles = [...new Set(['surface', ...rules.flatMap(rule => [rule.role, ...rule.surfaces])])]
  const modes = Object.fromEntries(manifest.modes.map((mode) => {
    const colorOf = colorsOf(lookupFor(manifest, mode.id))
    return [mode.id, Object.fromEntries(roles.map((role) => {
      const color = colorOf(role)
      const channels: [number, number, number, number] | null = typeof color === 'string' ? null : [color.r, color.g, color.b, color.a]
      return [role, channels]
    }))]
  }))
  return { rules, modes }
}
