import { describe, expect, it } from 'vitest'
import { middlewareWithoutPrefetch } from '../modules/middleware-prefetch'
import type { ManifestEntries } from '../modules/theme/prefetch'

describe('middlewareWithoutPrefetch', () => {
  it('turns prefetch off for the route middleware only', () => {
    const manifest: ManifestEntries = {
      'middleware/auth.ts': { src: 'middleware/auth.ts', prefetch: true },
      'middleware/editor.ts': { src: 'middleware/editor.ts', prefetch: true },
      'pages/account/index.vue': { src: 'pages/account/index.vue', prefetch: true },
      '_chunk.js': { prefetch: true },
    }
    middlewareWithoutPrefetch(manifest, '/app', ['auth.ts', 'editor.ts'])
    expect(Object.fromEntries(Object.entries(manifest).map(([key, entry]) => [key, entry.prefetch]))).toEqual({
      'middleware/auth.ts': false,
      'middleware/editor.ts': false,
      'pages/account/index.vue': true,
      '_chunk.js': true,
    })
  })
})
