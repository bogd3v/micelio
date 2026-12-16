import { afterEach, describe, expect, it, vi } from 'vitest'
import load from '../app/islands/runtimes/python'

vi.mock('virtual:micelio-pyodide', () => ({ PYODIDE_DIR: 'pyodide-test' }))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('python runtime', () => {
  it('refuses a pyodide.mjs that does not export loadPyodide', async () => {
    // The loader imports `${folder}pyodide.mjs` by URL: this folder is a module of its own, and the file name lands in its comment
    const folder = 'data:text/javascript,export const loadPyodide = 1 //'
    vi.stubGlobal('URL', class {
      href = folder
    })
    await expect(load()).rejects.toThrow('pyodide.mjs does not export loadPyodide')
  })
})
