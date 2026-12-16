// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

const pagefind = vi.hoisted(() => ({ options: vi.fn(), init: vi.fn() }))
// A module that is not the Pagefind API: it has no `debouncedSearch`
vi.mock('/pagefind/pagefind.js', () => ({ ...pagefind, debouncedSearch: undefined }))

describe('<micelio-search>', () => {
  it('refuses a pagefind.js that does not export the Pagefind API, before it calls any of it', async () => {
    document.body.innerHTML = `
      <micelio-search data-unavailable="Search is unavailable" data-loading="Searching">
        <dialog>
          <input role="combobox">
          <div role="listbox"></div>
          <p data-search-note></p>
          <p role="status"></p>
          <p data-search-count></p>
        </dialog>
      </micelio-search>`
    await import('../app/islands/search')
    const input = document.querySelector('input')!
    input.value = 'vue'
    input.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(document.querySelector('[data-search-note]')!.textContent).toBe('Search is unavailable'))
    expect(pagefind.options).not.toHaveBeenCalled()
    expect(pagefind.init).not.toHaveBeenCalled()
  })
})
