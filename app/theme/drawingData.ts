import type { SlotSvgElement } from '../../modules/theme/types'
import type { DrawnSlot, ThemeData } from '~/interfaces'

// The drawings of the declarative slots as the page data carries them, `ThemeData.declarativeSlots`: one JSON string, which is smaller
// than the trees as devalue writes them (bogd3v/micelio#1230). An element is `[name, attributes, ...children]` and a text is a string;
// the attributes are always second, so a child is never read as them.

/** The drawings of the drawn slots: for each slot, its trees by package path. */
export type ThemeDrawings = Partial<Record<DrawnSlot, Record<string, SlotSvgElement>>>

/** An element as the string writes it. */
type WrittenElement = [name: string, attributes: Record<string, string>, ...children: (WrittenElement | string)[]]

/** The drawings already read, by the theme data that holds their string, so no theme is ever given another's. */
const readings = new WeakMap<ThemeData, ThemeDrawings>()

function written({ name, attributes, children }: SlotSvgElement): WrittenElement {
  return [name, attributes, ...children.map(child => typeof child === 'string' ? child : written(child))]
}

function element([name, attributes, ...children]: WrittenElement): SlotSvgElement {
  return { name, attributes, children: children.map(child => typeof child === 'string' ? child : element(child)) }
}

/** The same slots and paths, with each tree turned into its other form. */
function converted<From, To>(slots: Partial<Record<DrawnSlot, Record<string, From>>>, convert: (tree: From) => To): Record<string, Record<string, To>> {
  return Object.fromEntries(Object.entries(slots).map(([slot, files]) => [slot, Object.fromEntries(Object.entries(files).map(([path, tree]) => [path, convert(tree)]))]))
}

/**
 * The drawings as the string of `ThemeData.declarativeSlots`, which `readDrawings` reads back.
 *
 * @param drawings - Trees that `parseRuntime` has checked.
 */
export function writeDrawings(drawings: ThemeDrawings): string {
  return JSON.stringify(converted(drawings, written))
}

/**
 * The trees of `theme.declarativeSlots`, or `undefined` when the theme draws no slot.
 *
 * @remarks
 * The string is parsed once for each theme data object: on the server, one for each theme, which every request of that theme shares; in
 * the browser, the one of the payload. The trees are shared by every later call and are not frozen: never change them.
 *
 * @param theme - The theme data itself, not a reactive proxy of it (`toRaw`).
 */
export function readDrawings(theme: ThemeData): ThemeDrawings | undefined {
  const text = theme.declarativeSlots
  if (text === undefined) return undefined
  let drawings = readings.get(theme)
  if (!drawings) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the string is `writeDrawings`'s, written on the server from checked trees
    drawings = converted(JSON.parse(text) as Record<string, Record<string, WrittenElement>>, element)
    readings.set(theme, drawings)
  }
  return drawings
}
