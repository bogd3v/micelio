import { lstatSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { isCodePath } from '../registry/paths'
import { declarativeSlotOf } from '../slot-svg'
import type { InstalledTheme } from '../types'
import type { AdmissionDeclarativeSlot } from './types'

const MARKER_CSS = 'slots/ThemeProgressMarker.css'

/** Every file of a theme folder as a package path, sorted; a symlink is listed and not followed (`theme:pack` and the install refuse it). */
function themeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter(entry => !entry.isDirectory())
    .map(entry => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort()
}

/**
 * Whether a theme ships code: a slot component, `templates/` or a code file anywhere (ADR 0009, section 4, as amended on 2026-12-01).
 *
 * @remarks
 * Decided from the files with `isCodePath`, the rule of the install and of `theme:pack`, so a theme with declarative slots only is data.
 */
export function hasCode(theme: InstalledTheme): boolean {
  return themeFiles(theme.dir).some(path => isCodePath(path))
}

/**
 * The files that fill a slot of a theme without a component, with their sizes; empty for a theme with none.
 *
 * @remarks
 * The drawings of `declarativeSlotOf`, and `slots/ThemeProgressMarker.css` when it is the only file of that slot (ADR 0005, section 4,
 * amendment of 2026-12-01). Every other stylesheet of `slots/` styles a slot and does not fill it.
 */
export function declarativeSlotFiles(theme: InstalledTheme): AdmissionDeclarativeSlot[] {
  const files = themeFiles(theme.dir)
  const markerIsCss = !files.some(path => path === 'slots/ThemeProgressMarker.svg' || path === 'slots/ThemeProgressMarker.vue')
  return files.flatMap((file) => {
    const slot = file === MARKER_CSS && markerIsCss ? 'ThemeProgressMarker' : declarativeSlotOf(file)
    return slot === undefined ? [] : [{ slot, file, bytes: lstatSync(join(theme.dir, file)).size }]
  })
}

/**
 * Why a theme cannot be admitted on the shared core build, or undefined when it can.
 *
 * @remarks
 * A theme with code needs a build its slots are compiled into. Layout variants load at runtime since #402, so a data-only theme
 * runs on the shared build whatever variants it uses. Declarative slots are drawn from the theme's store entry, on any build.
 */
export function ownBuildReason(theme: InstalledTheme): string | undefined {
  if (hasCode(theme)) return 'ships a slot component or templates/: a theme with code needs a build made with it (ADR 0009, section 4)'
  return undefined
}
