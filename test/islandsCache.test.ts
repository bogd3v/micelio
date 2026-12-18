import { describe, expect, it } from 'vitest'
import { cachedBuild } from '../modules/lib/islands-cache'

describe('cachedBuild', () => {
  const manifest = { files: { search: 'search-abc.js' }, modules: ['app/islands/search.ts'], modulesHash: 'abc' }

  it('reads the manifest the islands build writes', () => {
    expect(cachedBuild(manifest)).toEqual(manifest)
  })

  it.each([
    ['is not an object', 5],
    ['is null', null],
    ['has no files', { ...manifest, files: undefined }],
    ['has null files', { ...manifest, files: null }],
    ['has a file that is not text', { ...manifest, files: { search: 7 } }],
    ['has no modules', { ...manifest, modules: undefined }],
    ['has a module that is not text', { ...manifest, modules: [7] }],
    ['has a hash that is not text', { ...manifest, modulesHash: 7 }],
  ])('is a miss when the manifest %s', (_case, value) => {
    expect(cachedBuild(value)).toBeUndefined()
  })
})
