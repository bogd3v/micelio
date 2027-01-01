import { describe, expect, it } from 'vitest'
import { buildSegmentedCss } from '../modules/theme/modes'

const BOGOTA = [{ id: 'noche', scheme: 'dark' as const }, { id: 'dia', scheme: 'light' as const }]

describe('segmented control rules', () => {
  const css = buildSegmentedCss(BOGOTA)

  it('presses the current mode and mutes the others, per mode', () => {
    expect(css).toContain('[data-theme="dia"] .myc-seg[data-mode="dia"]')
    expect(css).toContain('[data-theme="dia"] .myc-seg[data-mode]:not([data-mode="dia"]):hover')
    expect(css).toContain('[data-theme="noche"] .myc-seg[data-mode="noche"]')
  })

  it('keeps the pressed mode visible in forced colors', () => {
    const forced = css.slice(css.indexOf('@media (forced-colors: active)'))
    expect(forced).toContain('[data-theme="noche"] .myc-seg[data-mode="noche"]')
    expect(forced).toContain('background: Highlight')
  })

  // segmented.css fills [aria-pressed="true"] with !important, and before hydration that attribute is on the first mode
  it('leaves an idle mode unfilled in forced colors, over an !important fill', () => {
    const forced = css.slice(css.indexOf('@media (forced-colors: active)'))
    for (const [scope, id] of [['[data-theme="noche"]', 'noche'], ['[data-theme="dia"]', 'dia'], [':root:not([data-theme])', 'noche']]) {
      expect(forced).toContain(`${scope} .myc-seg[data-mode]:not([data-mode="${id}"])`)
    }
    expect(forced).toContain('forced-color-adjust: auto;\n  background: transparent !important;\n  color: ButtonText !important;')
  })

  it('treats the first mode as the default when the page has no data-theme', () => {
    expect(css).toContain(':root:not([data-theme]) .myc-seg[data-mode="noche"]')
    expect(css).toContain(':root:not([data-theme]) .myc-seg[data-mode]:not([data-mode="noche"])')
    expect(css).not.toContain(':root:not([data-theme]) .myc-seg[data-mode="dia"]')
  })

  it('lists every mode with three modes, the fallback following the first', () => {
    const three = buildSegmentedCss([{ id: 'a', scheme: 'dark' }, { id: 'b', scheme: 'light' }, { id: 'c', scheme: 'light' }])
    for (const id of ['a', 'b', 'c']) {
      expect(three).toContain(`[data-theme="${id}"] .myc-seg[data-mode="${id}"]`)
      expect(three).toContain(`[data-theme="${id}"] .myc-seg[data-mode]:not([data-mode="${id}"]):hover`)
    }
    expect(three).toContain(':root:not([data-theme]) .myc-seg[data-mode="a"]')
    expect(three).not.toContain(':root:not([data-theme]) .myc-seg[data-mode="b"]')
  })

  it('has no idle rules for a single mode', () => {
    expect(buildSegmentedCss([BOGOTA[1]!])).not.toContain(':not([data-mode=')
  })
})
