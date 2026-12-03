import { h } from 'vue'
import type { Slots, VNode } from 'vue'
import type { SlotSvgElement } from '../../modules/theme/types'

// The render of a declarative slot (ADR 0005, section 4, amendment of 2026-12-01): a tree that `parseRuntime` held to the lists of
// `slot-svg.ts`, drawn as elements and attributes on the server and on the client, inside the wrapper the core owns

/**
 * The names `h()` or the server renderer reads as something other than an attribute: the two that replace the content with markup or
 * text, `on*`, `style`, `key`, `ref`, and any with a character no listed name has (`.prop`, `^attr`). No name on the list of
 * `slot-svg.ts` matches.
 */
const NOT_AN_ATTRIBUTE = /^(?:on|inner|text|style|key|ref)|[^\w-]/i
/** The `aria-*` attributes whose value is a list of ids. */
const ID_LIST = /^aria-(?:\w+by|controls|owns|details|flowto|activedescendant|errormessage)$/
/** The grid of the cup in `BuyMeACoffee.vue`, which `ThemeSupportArt` is drawn on. */
const CUP = { x: '0', y: '0', width: '120', height: '100', viewBox: '0 0 120 100' }
/** What a file may say of its own place, which the cup decides instead. */
const UNPLACED = { x: undefined, y: undefined, width: undefined, height: undefined, viewBox: undefined, preserveAspectRatio: undefined }

/** Line breaks as an HTML parser reads them, so the client's tree equals the markup it hydrates. */
function lines(text: string): string {
  return text.replace(/\r\n?/g, '\n')
}

/** The value of an attribute, with the ids it declares or points at prefixed. */
function scoped(name: string, value: string, prefix: string): string {
  if (name === 'id') return prefix + value
  if (name === 'href') return value.replace(/^#/, `#${prefix}`)
  if (ID_LIST.test(name)) return value.replace(/\S+/g, `${prefix}$&`)
  return lines(value).replace(/^url\(#/, `url(#${prefix}`)
}

/** An element of a drawing; `own` is what the core sets on the root, over what the file says. */
function draw({ name, attributes, children }: SlotSvgElement, prefix: string, own: Record<string, string | undefined> = {}): VNode {
  const kept = Object.entries(attributes).filter(([key]) => !NOT_AN_ATTRIBUTE.test(key)).map(([key, value]) => [key, scoped(key, value, prefix)])
  return h(name, { ...Object.fromEntries(kept), ...own }, children.map(child => typeof child === 'string' ? lines(child) : draw(child, prefix)))
}

/**
 * A declarative slot inside its wrapper, or `undefined` when the theme ships no drawing for what the caller asks, so the core default renders.
 *
 * @remarks
 * The wrapper takes the caller's class and style, `data-slot`, and the parameters as `data-compact` and `data-placement`. It is
 * `aria-hidden`, except in `ThemeEmptyState`, whose content is the core's: there only the drawing is hidden. A `ThemeProgressMarker`
 * with no file is drawn by its CSS, on an empty `myc-progress-marker`.
 *
 * @param drawings - The trees of the slot by package path, as `ThemeData.declarativeSlots` holds them.
 * @param attrs - What the caller passes: the slot's props, its class and its style.
 * @param prefix - Set before every `id` of the drawing and every reference to one; unique to the rendered instance.
 */
export function declarativeSlot(name: string, drawings: Record<string, SlotSvgElement>, attrs: Record<string, unknown>, slots: Slots, prefix: string): VNode | undefined {
  // `progress` is a component's: a drawing follows `--myc-read` instead
  const { compact, placement, progress: _progress, ...rest } = attrs
  const isCompact = compact === '' || compact === true
  const tree = (isCompact ? drawings[`slots/${name}.compact.svg`] : undefined) ?? drawings[`slots/${name}.svg`]
  const wrapper = { ...rest, 'data-slot': name, 'data-compact': isCompact ? '' : undefined, 'data-placement': placement, 'aria-hidden': 'true' }
  const hidden = { 'aria-hidden': 'true', 'focusable': 'false' }
  if (name === 'ThemeProgressMarker') {
    const marker = tree ? draw(tree, prefix, hidden) : h('span', { class: 'myc-progress-marker' })
    return h('div', { class: 'myc-progress-track' }, [h('span', wrapper, [marker])])
  }
  if (!tree) return undefined
  if (name === 'ThemeSupportArt') return h('svg', { ...wrapper, ...CUP }, [draw(tree, prefix, { ...UNPLACED, ...hidden })])
  if (name === 'ThemeEmptyState') return h('span', { ...wrapper, 'aria-hidden': undefined }, [draw(tree, prefix, hidden), slots.default?.()])
  return h('span', wrapper, [draw(tree, prefix, hidden)])
}
