import { SLOT_NAMES } from '../../modules/theme/constants'
import type { RuntimeData } from '../../modules/theme/install/types'
import { sourceOf } from '../../modules/theme/slot-svg'
import type { SlotSvgElement } from '../../modules/theme/types'
import type { ShippedContents } from './types'

// What `GET /api/theme/contents` answers of a theme (#1208), made from its `runtime.json`: the images are written from the validated trees, never from a package's files.

// Root colors that take the color around the drawing, which a standalone image does not have
const INHERITED_COLORS = new Set(['currentcolor', 'inherit', 'unset'])

/**
 * A drawing as a standalone SVG in a data URL.
 *
 * @remarks
 * It declares the SVG namespace, without which a browser tab shows no image, and gives `currentColor` the color `ink`, also where the root
 * says `inherit` or `unset`. Any other color the drawing sets on its own root stays, as the site draws it.
 */
function imageOf(tree: SlotSvgElement, ink: string | undefined): string {
  const { color = 'currentColor' } = tree.attributes
  const attributes = {
    xmlns: 'http://www.w3.org/2000/svg',
    ...tree.attributes,
    ...(ink !== undefined && INHERITED_COLORS.has(color.toLowerCase()) && { color: ink }),
  }
  return `data:image/svg+xml;base64,${Buffer.from(sourceOf({ ...tree, attributes })).toString('base64')}`
}

/**
 * What a theme ships: its drawings as images, its font families and the locales of its messages.
 *
 * @remarks
 * The color of the images is the main text color (`ink`) of the theme's first mode. The theme's CSS is in no image.
 *
 * @param runtime - The parsed `runtime.json` of the theme's compiled entry.
 */
export function shippedContents({ modes, palette, declarativeSlots, fonts, messages }: RuntimeData): ShippedContents {
  const first = modes[0]
  const ink = first && palette.modes[first.id]?.ink
  return {
    drawings: SLOT_NAMES.flatMap(slot => Object.entries(declarativeSlots[slot] ?? {})
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([file, tree]) => ({ slot, file, image: imageOf(tree, ink) }))),
    fonts: [...new Set(fonts.map(font => font.family))],
    languages: Object.keys(messages).sort(),
  }
}
