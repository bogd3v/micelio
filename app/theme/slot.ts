import { defineAsyncComponent, defineComponent, h, toRaw, useId } from 'vue'
import type { Component } from 'vue'
import { declarativeSlot } from './drawing'
import type { RegionVariant } from './layout/region'
import type { ThemeData } from '~/interfaces'
import { useSite } from '~/composables/useSite'
import { useThemeData } from '~/composables/useThemeData'

/** The components of one slot, from `#micelio/slots/<Name>.mjs` (`slotModule` in `modules/theme/slots.ts`). */
export interface SlotEntries {
  /** The core default in `app/theme/defaults/`, for a theme with neither a component nor a drawing. */
  fallback: RegionVariant
  /** The themes of the build that ship their own component, by id. */
  themes: Record<string, RegionVariant>
}

/**
 * The component of a slot: at runtime it renders the active theme's own component, else what its entry draws, else the core
 * default (ADR 0005, section 4; ADR 0009, #402).
 *
 * @remarks
 * The theme comes from `useThemeData().id`, and `defaultSlots` (a preview of a theme the image was not built with) skips every
 * component of the build. The drawings come from `useThemeData().declarativeSlots`, rendered by `declarativeSlot`; `ThemeMark` also
 * reads `useThemeData().mark` and the site name, and a `mark` of `name` renders with no drawing. The build's
 * theme's component is bundled; any other is its own chunk, loaded with `defineAsyncComponent`, rendered by the server and hydrated by
 * the client. Attributes, listeners and Vue slots pass
 * through. `T` is the core default's type, which every theme's component of the slot matches (the slot API), so call
 * sites keep their prop types. The id is enough to choose by, because the server's theme switch activates the id of a
 * compiled-in code theme only at the package digest the image was built with (`server/lib/themeSwitch/switch.ts`, `local`
 * and `resolve`; ADR 0009, amendment of 2026-10-30), and a preview of a theme the image was not built with sets
 * `defaultSlots`.
 */
export function defineSlot<T>(name: string, entries: SlotEntries): T {
  const view = (entry: RegionVariant): Component => 'component' in entry ? entry.component : defineAsyncComponent(entry.load)
  const fallback = view(entries.fallback)
  const themes = Object.fromEntries(Object.entries(entries.themes).map(([id, entry]) => [id, view(entry)]))
  const component = defineComponent({
    name,
    inheritAttrs: false,
    setup(_props, { attrs, slots }) {
      const data = useThemeData()
      const own = data.defaultSlots ? undefined : themes[data.id]
      const { declarativeSlots, mark } = toRaw(data)
      // A `mark` of `name` is the site name alone, so it is declarative with no file
      const bySlot: Partial<Record<string, NonNullable<ThemeData['declarativeSlots']>[keyof NonNullable<ThemeData['declarativeSlots']>]>> | undefined = declarativeSlots
      const drawings = own ? undefined : bySlot?.[name] ?? (name === 'ThemeMark' && mark === 'name' ? {} : undefined)
      if (!drawings) return () => h(own ?? fallback, { ...attrs }, slots)
      const prefix = `${useId()}-`
      const site = name === 'ThemeMark' ? useSite() : undefined
      return () => declarativeSlot(name, drawings, attrs, slots, prefix, site?.value.name, mark) ?? h(fallback, { ...attrs }, slots)
    },
  })
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- `T` is the type of the core default, which the caller names and a wrapper cannot infer
  return component as unknown as T
}
