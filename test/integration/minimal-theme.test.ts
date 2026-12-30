import { describe, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { delimiter, join } from 'node:path'
import { fetch, setup, useTestContext } from '@nuxt/test-utils/e2e'
import { parseJson } from '../../e2e/fixtures/json'
import { parseHooks } from '../../modules/theme/hooks'
import { installIsolated } from '../../modules/theme/install/isolated'
import { readInstallInputs } from '../../server/lib/builtInStore'
import { startMockStrapi } from './mock-strapi'

// A build with its own theme: one light mode, no slots, no layout (#237, acceptance criteria).
// MICELIO_THEME_DIRS points at the fixtures; the build reads NUXT_PUBLIC_THEME for its own theme and the server for its default.
const mock = await startMockStrapi()
process.env.NUXT_PUBLIC_STRAPI_URL = mock.url
process.env.NUXT_PUBLIC_SITE_URL = 'https://minimal.test'
process.env.NUXT_STRAPI_API_TOKEN = 'test-api-token'
process.env.NUXT_SITE_CACHE_SECONDS = '0'
process.env.MICELIO_THEME_DIRS = ['test/fixtures/themes', 'test/fixtures/declarative-slots'].join(delimiter)
process.env.NUXT_PUBLIC_THEME = 'minimal'
const ADMIN_ORIGIN = 'https://cms.minimal.test'
process.env.NUXT_PREVIEW_ADMIN_ORIGIN = ADMIN_ORIGIN

await setup({
  server: true,
  setupTimeout: 600_000,
  nuxtConfig: {
    nitro: { prerender: { crawlLinks: false } },
  },
})

describe('a build with the minimal fixture theme', () => {
  // The theme declares no font file, so there is nothing to draw a social card with (bogd3v/micelio#734): the documented 500, not a card in another font
  it('answers the social card of a draft with a 500 problem detail and no PNG', async () => {
    const opened = await fetch(`/_preview?token=${mock.preview.issue({ kind: 'page', documentId: 'doc-page-draft', locale: 'en', adminOrigin: ADMIN_ORIGIN })}`, { redirect: 'manual', headers: { 'x-forwarded-for': '2001:db8:734:7::1' } })
    const cookie = opened.headers.getSetCookie().find(value => value.startsWith('__Host-micelio_preview='))!.split(';')[0]!
    const response = await fetch('/api/preview/api%3A%3Apage.page/doc-page-draft/card', { headers: { cookie, 'x-forwarded-for': '2001:db8:734:7::1' } })
    expect(response.status).toBe(500)
    expect(response.headers.get('content-type')).toContain('application/problem+json')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toMatchObject({ status: 500, code: 'internalError' })
  })

  it('writes the theme\'s only mode and its scheme on <html>', async () => {
    const html = await (await fetch('/')).text()
    expect(html).toMatch(/<html[^>]* data-theme="day" data-scheme="light"/)
  })

  it('leaves the header variant off <html> outside the specimen build', async () => {
    const html = await (await fetch('/')).text()
    expect(html).not.toMatch(/<html[^>]*data-layout-header/)
  })

  it('renders without the mode switch', async () => {
    for (const path of ['/', '/blog', '/privacy']) {
      const html = await (await fetch(path)).text()
      expect(html, path).not.toContain('data-mode=')
      expect(html, path).toContain('myc-header')
    }
  })

  it('uses the core defaults for every slot', async () => {
    const html = await (await fetch('/')).text()
    expect(html).not.toContain('bogota-')
    // ThemeMark default
    expect(html).toMatch(/<a [^>]*class="[^"]*myc-brand"[^>]*><span aria-hidden="true">[^<]+<\/span><\/a>/)
  })

  it('shows no place line, which a theme provides through its messages', async () => {
    const html = await (await fetch('/')).text()
    for (const hook of ['myc-hud"', 'myc-hero-place']) expect(html).not.toContain(hook)
    for (const place of ['4.61°N', 'Made in Bogot', '2,640 m a.s.l.']) expect(html).not.toContain(place)
  })

  it('draws no progress marker and no bird on the coffee cup on an article', async () => {
    const html = await (await fetch('/blog/understanding-vue-composables')).text()
    expect(html).toContain('class="myc-progress-bar"')
    expect(html).toContain('myc-coffee-cup')
    for (const art of ['myc-progress-track', 'bogota-', 'myc-perch']) expect(html).not.toContain(art)
  })

  it('uses the core\'s neutral texts where Bogota brings its own', async () => {
    const html = await (await fetch('/')).text()
    expect(html).toContain('Browse by topic')
    for (const flavour of ['savanna', 'Field guide', 'Pinchaflor']) expect(html).not.toContain(flavour)
  })

  it('serves the theme\'s roles and the core\'s optional-role defaults', async () => {
    const html = await (await fetch('/')).text()
    const href = html.match(/href="([^"]+\.css)"/)?.[1]
    expect(href).toBeTruthy()
    const css = await (await fetch(href!)).text()
    expect(css).toContain('color-scheme:light')
    expect(css).not.toContain('Archivo')
    expect(css).toContain('--glow-link:none')
  })

  it('keeps the first variant of every region', async () => {
    const html = await (await fetch('/')).text()
    for (const variant of ['bar', 'showcase', 'columns']) expect(html).toContain(`data-layout="${variant}"`)
  })
})

/** Starts the build's own server entry on a free port with `env` added, and returns its address and a stop function. */
async function startServer(env: Record<string, string>): Promise<{ origin: string, stop: () => Promise<void> }> {
  const output = useTestContext().nuxt!.options.nitro.output!.dir!
  const probe = createServer()
  await new Promise<void>(listening => probe.listen(0, '127.0.0.1', listening))
  const { port } = probe.address() as AddressInfo
  await new Promise(closed => probe.close(closed))
  const child = spawn(process.execPath, [join(output, 'server/index.mjs')], {
    env: { ...process.env, ...env, PORT: String(port), NITRO_HOST: '127.0.0.1', NITRO_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  child.stdout.on('data', chunk => (log += chunk))
  child.stderr.on('data', chunk => (log += chunk))
  const origin = `http://127.0.0.1:${port}`
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`The server exited:\n${log}`)
    try {
      if ((await globalThis.fetch(`${origin}/privacy`)).ok) break
    } catch {
      // Not listening yet
    }
    await new Promise(wait => setTimeout(wait, 200))
  }
  return {
    origin,
    stop: async () => {
      child.kill()
      await new Promise(exited => child.once('exit', exited))
    },
  }
}

describe('NUXT_PUBLIC_THEME at runtime, on the one build', () => {
  const output = (): string => useTestContext().nuxt!.options.nitro.output!.dir!
  function digestOf(id: string): string {
    const index = JSON.parse(readFileSync(join(output(), 'server/micelio/store/index.json'), 'utf8')) as { themes: Record<string, { digest: string }> }
    return index.themes[id]!.digest
  }

  /** Starts the server with `env`, and returns the digests of the page's payload and of the files `/_t/` serves for each theme. */
  async function boot(env: Record<string, string>): Promise<{ page: string, served: Record<string, number> }> {
    const server = await startServer(env)
    try {
      const page = await (await globalThis.fetch(`${server.origin}/`)).text()
      const served: Record<string, number> = {}
      for (const id of ['minimal', 'data-only']) served[id] = (await globalThis.fetch(`${server.origin}/_t/${digestOf(id)}/theme.css`)).status
      return { page, served }
    } finally {
      await server.stop()
    }
  }

  it('starts with either of two data-only themes, with no rebuild, and serves only the one it started with', async () => {
    const minimal = await boot({ NUXT_PUBLIC_THEME: 'minimal' })
    expect(minimal.page).toContain(digestOf('minimal'))
    expect(minimal.page).not.toContain(digestOf('data-only'))
    expect(minimal.page).toContain(`href="/_t/${digestOf('minimal')}/theme.css"`)
    expect(minimal.served).toEqual({ 'minimal': 200, 'data-only': 404 })
    const dataOnly = await boot({ NUXT_PUBLIC_THEME: 'data-only' })
    expect(dataOnly.page).toContain(digestOf('data-only'))
    expect(dataOnly.page).not.toContain(digestOf('minimal'))
    expect(dataOnly.page).toContain(`href="/_t/${digestOf('data-only')}/theme.css"`)
    expect(dataOnly.served).toEqual({ 'minimal': 404, 'data-only': 200 })
  })

  it('shows the hero, the divider and the empty state of a data-only theme the build was not made for', async () => {
    const server = await startServer({ NUXT_PUBLIC_THEME: 'declarative-slots' })
    // The page as a visitor sees it, and the state the client hydrates from
    const read = async (path: string): Promise<{ markup: string, payload: string }> => {
      const html = await (await globalThis.fetch(`${server.origin}${path}`)).text()
      const payload = JSON.stringify(JSON.parse(/<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)![1]!))
      return { markup: html.replaceAll(/<script[\s\S]*?<\/script>/g, ''), payload }
    }
    const DIVIDER = /<span data-slot="ThemeDivider" data-placement="footer" aria-hidden="true"><svg [^>]*viewBox="0 0 120 8"/
    try {
      const home = await read('/')
      expect(home.markup).toContain(digestOf('declarative-slots'))
      expect(home.markup).toMatch(/<span class="myc-hero-art" data-slot="ThemeHero" aria-hidden="true"><svg [^>]*viewBox="0 0 400 300"/)
      expect(home.markup).toMatch(/<span class="myc-hero-art-compact" data-slot="ThemeHero" data-compact aria-hidden="true"><svg [^>]*viewBox="0 0 200 80"/)
      expect(home.markup).not.toContain('<div class="myc-hero-art')
      expect(home.markup).toMatch(DIVIDER)
      // Each tree travels once
      for (const path of ['slots/ThemeHero.svg', 'M20 250 C120 120, 280 120, 380 250', 'slots/ThemeMark.svg', 'slots/ThemeIllustration/1.svg']) expect(home.payload.split(path), path).toHaveLength(2)

      const article = await read('/blog/understanding-vue-composables')
      expect(article.markup).toMatch(DIVIDER)
      expect(article.markup).toMatch(/<div class="myc-progress-track"><span data-slot="ThemeProgressMarker" aria-hidden="true"><svg /)

      const empty = await read('/blog?category=garden')
      expect(empty.markup).toMatch(/<span class="myc-latest-empty myc-blog-empty" data-slot="ThemeEmptyState"><svg [^>]*viewBox="0 0 100 100"[^>]* aria-hidden="true"[\s\S]*?<\/svg>(?:<!--\[-->)*<h2 class="myc-latest-empty-title"/)
    } finally {
      await server.stop()
    }
  })

  it('sends the drawings of a data-only theme as one string of the page data', async () => {
    const server = await startServer({ NUXT_PUBLIC_THEME: 'declarative-slots' })
    try {
      const html = await (await globalThis.fetch(`${server.origin}/`)).text()
      // The page data is devalue's flat list: an object's values are the positions of its values in the list
      const entries = parseJson<unknown[]>(/<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)![1]!)
      const objects = entries.filter((entry): entry is Record<string, number> => typeof entry === 'object' && entry !== null && !Array.isArray(entry))
      const theme = objects.find(entry => 'declarativeSlots' in entry)!
      const drawings = entries[theme.declarativeSlots!]
      expect(drawings).toBeTypeOf('string')
      const hero = parseJson<{ ThemeHero: Record<string, unknown[]> }>(drawings as string).ThemeHero['slots/ThemeHero.svg']!
      expect(hero[0]).toBe('svg')
      expect(hero[1]).toMatchObject({ viewBox: '0 0 400 300' })
      // No tree travels as objects beside the string
      expect(objects.filter(entry => 'attributes' in entry && 'children' in entry)).toEqual([])
    } finally {
      await server.stop()
    }
  })

  it('uses the build\'s theme when the variable is blank', async () => {
    expect((await boot({ NUXT_PUBLIC_THEME: '' })).served).toEqual({ 'minimal': 200, 'data-only': 404 })
  })

  it('refuses to boot, naming the variable, when the theme is not in the build', async () => {
    await expect(startServer({ NUXT_PUBLIC_THEME: 'nope' })).rejects.toThrow(/NUXT_PUBLIC_THEME is "nope"/)
  })
})

describe('the theme store variables, on the one build', () => {
  const output = (): string => useTestContext().nuxt!.options.nitro.output!.dir!

  it('refuses to boot, naming the variable, for a relative store, an unknown switch and an unknown tier', async () => {
    await expect(startServer({ MICELIO_THEME_STORE: 'themes' })).rejects.toThrow(/MICELIO_THEME_STORE must be an absolute path/)
    const store = mkdtempSync(join(tmpdir(), 'micelio-store-'))
    try {
      await expect(startServer({ MICELIO_THEME_STORE: store, MICELIO_THEME_INSTALL: 'maybe' })).rejects.toThrow(/MICELIO_THEME_INSTALL must be/)
      await expect(startServer({ MICELIO_THEME_STORE: store, MICELIO_THEME_TIERS: 'official,gold' })).rejects.toThrow(/MICELIO_THEME_TIERS names an unknown tier "gold"/)
      await expect(startServer({ MICELIO_THEME_STORE: store, MICELIO_THEME_REGISTRY: 'not a registry' })).rejects.toThrow(/MICELIO_THEME_REGISTRY/)
    } finally {
      rmSync(store, { recursive: true, force: true })
    }
  })

  it('boots with a store, serves the default theme, and answers its status', async () => {
    const store = mkdtempSync(join(tmpdir(), 'micelio-store-'))
    const server = await startServer({ MICELIO_THEME_STORE: store, NUXT_PUBLIC_THEME: 'minimal' })
    try {
      const status = await (await globalThis.fetch(`${server.origin}/api/theme/status`)).json() as { active: { id: string }, error: unknown, available: { registry: { install: boolean, tiers: string[] } } }
      expect(status.active.id).toBe('minimal')
      expect(status.error).toBeNull()
      expect(status.available.registry).toEqual({ install: true, tiers: ['official', 'verified'] })
    } finally {
      await server.stop()
      rmSync(store, { recursive: true, force: true })
    }
  })

  it('installs in the child process of the build with the worker the build ships, to the digest the build compiled', async () => {
    const storeDir = mkdtempSync(join(tmpdir(), 'micelio-worker-'))
    try {
      const built = join(output(), 'server/micelio')
      const inputs = readInstallInputs(join(built, 'store'))
      const expected = (JSON.parse(readFileSync(join(built, 'store/index.json'), 'utf8')) as { themes: Record<string, { digest: string }> }).themes['data-only']!.digest
      // The inputs the build wrote are what a server install compiles with, so the same theme gives the same bytes
      expect(parseHooks(parseJson<{ hooks: unknown }>(readFileSync(join(built, 'store/install-inputs.json'), 'utf8')).hooks)).toEqual(inputs.hooks)
      const result = await installIsolated({ kind: 'folder', dir: join(process.cwd(), 'test/fixtures/themes/data-only') }, { storeDir, hooks: inputs.hooks, coreBuild: inputs.coreBuild, layoutCss: inputs.layoutCss, allowCode: true, buildChecksOnly: true }, { worker: join(built, 'worker.mjs') })
      expect(result.digest).toBe(expected)
    } finally {
      rmSync(storeDir, { recursive: true, force: true })
    }
  }, 120_000)
})
