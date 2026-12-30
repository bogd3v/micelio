import { writeDrawings } from '../../app/theme/drawingData'
import type { RuntimeData } from '../../modules/theme/install/types'
import type { DrawnSlot, ThemeData, ThemeMessages } from '~/interfaces/theme'

/** The slots whose drawings go to the page. */
const DRAWN_SLOTS: readonly DrawnSlot[] = ['ThemeMark', 'ThemeHero', 'ThemeDivider', 'ThemeEmptyState', 'ThemeIllustration', 'ThemeProgressMarker', 'ThemeSupportArt']

function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) for (const child of Object.values(value)) freeze(child)
  return Object.freeze(value)
}

/**
 * The slice of the active theme that goes to every page, frozen so no request can change what the next one sees.
 *
 * @param runtime - The parsed `runtime.json` of the active entry.
 * @param sections - Whether the entry holds a `sections.css`.
 * @param defaultSlots - Whether the page skips the slot components of the build whatever the id, and renders the theme's drawings and the core's defaults: the preview of a theme the image was not built with (ADR 0019, amendment of 2026-11-25).
 */
export function themeDataOf(runtime: RuntimeData, sections = false, defaultSlots = false): ThemeData {
  const { id, digest, modes, images, layout, mermaid, mark } = runtime
  const drawn = DRAWN_SLOTS.filter(slot => runtime.declarativeSlots[slot])
  const declarativeSlots = drawn.length > 0 ? writeDrawings(Object.fromEntries(drawn.map(slot => [slot, runtime.declarativeSlots[slot]]))) : undefined
  return freeze(structuredClone({ id, digest, modes, images, layout, mermaid, sections, ...(declarativeSlots && { declarativeSlots }), ...(mark && { mark }), ...(defaultSlots && { defaultSlots }) }))
}

/**
 * The theme's compiled messages by locale, frozen so a request can add them to its own locale messages without ever changing what the next request sees.
 *
 * @param runtime - The parsed `runtime.json` of the active entry.
 */
export function themeMessagesOf(runtime: RuntimeData): Record<string, ThemeMessages> {
  return freeze(structuredClone(runtime.messages))
}
