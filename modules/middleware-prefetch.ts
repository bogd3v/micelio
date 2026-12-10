import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { defineNuxtModule } from 'nuxt/kit'
import { withoutPrefetch } from './theme/prefetch'

/**
 * Stops every page from prefetching the named route middleware, the files of `app/middleware/`.
 *
 * @remarks
 * Nuxt prefetches them on every page, but only the pages that name one run it, and a link prefetches its route when the
 * reader reaches for it (`prefetchOn` in `nuxt.config.ts`). Each link is part of the HTML a page sends
 * (docs/performance.md). `files` are the names in that folder; a global middleware is bundled with the entry and has no
 * chunk of its own.
 */
export function middlewareWithoutPrefetch(manifest: Parameters<typeof withoutPrefetch>[0], srcDir: string, files: readonly string[]): void {
  withoutPrefetch(manifest, srcDir, new Set(files.map(file => join(srcDir, 'middleware', file))))
}

export default defineNuxtModule({
  meta: { name: 'micelio-middleware-prefetch' },
  setup(_options, nuxt) {
    nuxt.hook('build:manifest', (manifest) => {
      middlewareWithoutPrefetch(manifest, nuxt.options.srcDir, readdirSync(join(nuxt.options.srcDir, 'middleware')))
    })
  },
})
