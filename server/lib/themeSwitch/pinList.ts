import { pinProblem } from '../../../modules/theme/registry/pin'
import type { ThemePin } from '../../../modules/theme/registry/types'

// The grammar of the site's list of installed themes (ADR 0009, amendment of 2026-12-01, #1032), checked before any of it reaches a request or a path, whatever the CMS validated.

/** Most pins a site may list. */
const MAX_PINS = 8

/**
 * The pins of a list, or the rule it breaks: at most 8, each an id, an exact version and a digest. One bad pin refuses the whole list.
 *
 * @param list - Anything: the value comes from the site settings or from `state.json`.
 * @returns The pins, each once, or `problem` on one line, without any text of the list.
 */
export function readPinList(list: unknown): { pins: ThemePin[] } | { problem: string } {
  if (!Array.isArray(list)) return { problem: 'it is not a list' }
  if (list.length > MAX_PINS) return { problem: `it holds ${list.length} pins and the limit is ${MAX_PINS}` }
  const pins = new Map<string, ThemePin>()
  for (const [at, item] of list.entries()) {
    const problem = pinProblem(item)
    if (problem !== null) return { problem: `pin ${at + 1}: ${problem}` }
    const { id, version, digest } = item as ThemePin
    pins.set(`${id}@${version} ${digest}`, { id, version, digest })
  }
  return { pins: [...pins.values()] }
}

/** The list the site settings hold (`site.theme.installed`, a repeatable component of `{ themeId, themeVersion, themeDigest }`), read by `readPinList`; `null` when the CMS has no such field. */
export function pinListOf(raw: unknown): ReturnType<typeof readPinList> | null {
  if (raw === undefined || raw === null) return null
  return readPinList(Array.isArray(raw)
    ? raw.map((item: unknown) => {
        const { themeId: id, themeVersion: version, themeDigest: digest } = (item ?? {}) as Record<string, unknown>
        return { id, version, digest }
      })
    : raw)
}
