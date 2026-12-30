import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { HEAVY_ISLANDS } from '../app/islands/lib/constants'
import { validateHeavyIslands } from '../app/islands/heavy'
import type { HeavyIsland } from '../app/islands/types'
import { parseJson } from '../e2e/fixtures/json'

const valid: HeavyIsland = {
  id: 'mermaid',
  entry: 'mermaid',
  trigger: 'visible',
  fallback: 'The diagram source in a code block',
  features: [],
  budget: 'mermaid',
}

describe('heavy island registry', () => {
  it('is valid and its entries exist in app/islands', () => {
    expect(validateHeavyIslands(HEAVY_ISLANDS)).toEqual([])
    for (const island of HEAVY_ISLANDS) expect(existsSync(join(__dirname, '..', 'app', 'islands', `${island.entry}.ts`)), island.id).toBe(true)
  })

  it('accepts a complete entry with CSP sources', () => {
    const island: HeavyIsland = { ...valid, id: 'playground', features: ['wasm', 'worker'], csp: { connectSrc: ['\'self\'', 'https://cdn.example.com:8443/runtimes/', 'http://localhost:3000'], workerSrc: ['\'self\''], wasm: true } }
    expect(validateHeavyIslands([valid, island])).toEqual([])
  })

  it('rejects duplicate ids, bad names and the registry as an entry', () => {
    expect(validateHeavyIslands([valid, valid])).toEqual(['island "mermaid": duplicate id'])
    expect(validateHeavyIslands([{ ...valid, id: 'Bad Id' }])[0]).toContain('id must be')
    for (const entry of ['heavy', 'types', 'constants']) expect(validateHeavyIslands([{ ...valid, entry }])[0]).toContain('entry must name')
    expect(validateHeavyIslands([{ ...valid, entry: '../x' }])[0]).toContain('entry must name')
  })

  it('rejects an unknown trigger or feature and empty text', () => {
    expect(validateHeavyIslands([{ ...valid, trigger: 'hover' as never }])[0]).toContain('unknown trigger')
    expect(validateHeavyIslands([{ ...valid, features: ['gpu' as never] }])[0]).toContain('unknown feature')
    expect(validateHeavyIslands([{ ...valid, fallback: ' ' }])[0]).toContain('fallback')
    expect(validateHeavyIslands([{ ...valid, budget: '' }])[0]).toContain('budget')
  })

  it('validates saveData and the control of an interaction island', () => {
    expect(validateHeavyIslands([{ ...valid, saveData: 'load' }])).toEqual([])
    expect(validateHeavyIslands([{ ...valid, saveData: 'maybe' as never }])[0]).toContain('unknown saveData')
    const play: HeavyIsland = { ...valid, id: 'playground', entry: 'mermaid', trigger: 'interaction', budget: 'playground', control: '[data-playground-run]' }
    expect(validateHeavyIslands([play])).toEqual([])
    expect(validateHeavyIslands([{ ...play, control: undefined! }])[0]).toContain('needs a control')
    expect(validateHeavyIslands([{ ...play, control: 'button.run' }])[0]).toContain('needs a control')
    expect(validateHeavyIslands([{ ...valid, control: '[data-x]' }])[0]).toContain('only an interaction island')
  })

  it('rejects CSP sources that could add a directive or a wildcard', () => {
    for (const source of ['*', '\'unsafe-eval\'', 'https://a.com; script-src *', 'https://*.example.com', 'data:', '//evil.com', '/_islands/runtimes/', 'http://example.com', '']) {
      expect(validateHeavyIslands([{ ...valid, csp: { connectSrc: [source] } }]), source).toHaveLength(1)
    }
    expect(validateHeavyIslands([{ ...valid, csp: { wasm: false as never } }])[0]).toContain('csp.wasm')
    expect(validateHeavyIslands([{ ...valid, motion: true }])).toEqual([])
    expect(validateHeavyIslands([{ ...valid, motion: false as never }])[0]).toContain('motion')
    expect(validateHeavyIslands([{ ...valid, csp: { workerSrc: 'blob:' as never } }])[0]).toContain('must be an array')
  })
})

// The island declaration of the blocks of the catalogue, copied from `contract/blocks.ts` and `contract/islands.ts` of micelio-plugin-core at
// 7f9536d (the package is not published yet, as test/preview.test.ts does with the preview schema). `loadKb` is the weight of the default runtime only.
const ON_CLICK_ABOVE_KB = 1024
const CATALOGUE_ISLANDS: Record<string, { kind: '3d' | 'runtime' | 'media' | 'diagram' | 'data', loadKb: number }> = {
  'scene': { kind: '3d', loadKb: 151.3 },
  'playground': { kind: 'runtime', loadKb: 406.7 },
  // From `gallery` of `contract/blocks.ts` at 7865bd3, the commit of micelio-plugin-core that holds the island
  'lightbox': { kind: 'media', loadKb: 2.6 },
  // From `pricing` of `contract/section-blocks.ts` at 63138c7, which declares the bytes of `lightbox` until the island's own are measured
  'pricing-toggle': { kind: 'data', loadKb: 1.5 },
  // From `tabs` of `contract/article-blocks.ts` at 7c162c5, which declares the bytes of `lightbox` too
  'tabs': { kind: 'data', loadKb: 1.5 },
}
// Not a catalogue block: the diagram lives inside the `prose` block, so the catalogue has no `loadKb` for it (docs/architecture/islands.md)
const NOT_A_BLOCK: Record<string, HeavyIsland['trigger']> = { mermaid: 'visible' }

/** The load rule of docs/architecture/islands.md: a runtime runs when the visitor asks, and a heavy island loads on a click. */
function expectedTrigger(island: { kind: string, loadKb: number }): HeavyIsland['trigger'] {
  return island.kind === 'runtime' || island.loadKb > ON_CLICK_ABOVE_KB ? 'interaction' : 'visible'
}

describe('heavy island registry and the catalogue', () => {
  it('a runtime island or one above 1 MB in the catalogue loads on interaction, any other in view', () => {
    for (const [id, declared] of Object.entries(CATALOGUE_ISLANDS)) {
      expect(HEAVY_ISLANDS.find(island => island.id === id)?.trigger, id).toBe(expectedTrigger(declared))
    }
    // The rule itself, on the four cases it distinguishes
    expect(expectedTrigger({ kind: 'runtime', loadKb: 406.7 })).toBe('interaction')
    expect(expectedTrigger({ kind: '3d', loadKb: 1025 })).toBe('interaction')
    expect(expectedTrigger({ kind: '3d', loadKb: 1024 })).toBe('visible')
    expect(expectedTrigger({ kind: '3d', loadKb: 151.3 })).toBe('visible')
    // An interaction island has the control that loads it
    for (const island of HEAVY_ISLANDS.filter(item => item.id in CATALOGUE_ISLANDS && item.trigger === 'interaction')) expect(island.control, island.id).toBeTruthy()
  })

  it('every registry island is a catalogue block except mermaid, which lives inside prose', () => {
    const ids = HEAVY_ISLANDS.map(island => island.id)
    expect(ids.filter(id => !(id in CATALOGUE_ISLANDS) && !(id in NOT_A_BLOCK))).toEqual([])
    expect(Object.keys(CATALOGUE_ISLANDS).filter(id => !ids.includes(id))).toEqual([])
    for (const [id, trigger] of Object.entries(NOT_A_BLOCK)) expect(HEAVY_ISLANDS.find(island => island.id === id)?.trigger, id).toBe(trigger)
  })
})

describe('the pricing-toggle island', () => {
  it('the pricing-toggle island is registered with its budget and fallback', async () => {
    const toggle = HEAVY_ISLANDS.find(island => island.id === 'pricing-toggle')
    expect(toggle).toMatchObject({ entry: 'pricing-toggle', trigger: 'visible', features: [], saveData: 'load', budget: 'pricing-toggle' })
    expect(toggle?.fallback).toContain('every price')
    expect(toggle?.fallback).toContain('period')
    expect(toggle?.motion).toBeUndefined()
    const { modes } = parseJson<{ modes: Record<string, { islands?: Record<string, { page: string, ready: string, error: Record<string, number> }> }> }>(await readFile(join(__dirname, '..', 'scripts', 'perf', 'budgets.json'), 'utf8'))
    const budgeted = Object.values(modes).filter(mode => mode.islands?.['pricing-toggle'])
    expect(budgeted.length).toBeGreaterThan(0)
    for (const mode of budgeted) expect(mode.islands!['pricing-toggle']).toMatchObject({ page: '/plan-fields', ready: 'micelio-pricing-toggle[data-state="ready"]', error: { requests: 1 } })
  })
})

describe('the tabs island', () => {
  it('the tabs island is registered with its budget and fallback', async () => {
    const tabs = HEAVY_ISLANDS.find(island => island.id === 'tabs')
    expect(tabs).toMatchObject({ entry: 'tabs', trigger: 'visible', features: [], budget: 'tabs' })
    expect(tabs?.fallback).toContain('every panel')
    expect(tabs?.fallback).toContain('heading')
    // Under Save-Data the panels stay as they are: nothing keeps a place for the row of tabs
    expect(tabs?.saveData).toBeUndefined()
    const { modes } = parseJson<{ modes: Record<string, { islands?: Record<string, { page: string, ready: string, error: Record<string, number> }> }> }>(await readFile(join(__dirname, '..', 'scripts', 'perf', 'budgets.json'), 'utf8'))
    const budgeted = Object.entries(modes).filter(([, mode]) => mode.islands?.tabs)
    expect(budgeted.map(([mode]) => mode)).toEqual(['dynamic', 'static'])
    for (const [, mode] of budgeted) expect(mode.islands!.tabs).toMatchObject({ page: '/tabs-fields', ready: 'micelio-tabs[data-state="ready"]', error: { requests: 1 } })
  })
})

describe('the lightbox island', () => {
  it('the lightbox island is registered with its budget and fallback', async () => {
    const lightbox = HEAVY_ISLANDS.find(island => island.id === 'lightbox')
    // Opened from a thumbnail once the gallery is near; nothing animates, so the island does not ask to stay off under reduced motion
    expect(lightbox).toMatchObject({ entry: 'lightbox', trigger: 'visible', features: [], budget: 'lightbox' })
    expect(lightbox?.fallback).toContain('link')
    expect(lightbox?.fallback).toContain('file')
    expect(lightbox?.motion).toBeUndefined()
    // The budget the registry names is in the budgets of at least one mode, with the page that renders the element
    const { modes } = parseJson<{ modes: Record<string, { islands?: Record<string, { page: string, ready: string }> }> }>(await readFile(join(__dirname, '..', 'scripts', 'perf', 'budgets.json'), 'utf8'))
    const budgeted = Object.values(modes).filter(mode => mode.islands?.lightbox)
    expect(budgeted.length).toBeGreaterThan(0)
    for (const mode of budgeted) expect(mode.islands!.lightbox).toMatchObject({ page: '/es/blog/guia-vue-composables', ready: 'micelio-lightbox[data-state="ready"]' })
  })
})
