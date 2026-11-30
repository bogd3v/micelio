import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PageSection } from '~/interfaces'

const strapiFetch = vi.fn()

beforeEach(() => {
  strapiFetch.mockReset()
  vi.stubGlobal('strapiFetch', strapiFetch)
  vi.stubGlobal('logError', vi.fn())
  vi.stubGlobal('defineCachedFunction', (fn: unknown) => fn)
})

describe('post lists of a page', () => {
  it('send the fields of a card and nothing else the CMS returned', async () => {
    const extras = { provider: 'storage-provider-x', hash: 'secret-hash', folderPath: '/1', email: 'author@example.com' }
    strapiFetch.mockResolvedValue({
      data: [{
        id: 1,
        documentId: 'doc-1',
        title: 'First',
        slug: 'first',
        locale: 'en',
        content: 'legacy body',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
        publishedAt: '2026-01-03T00:00:00.000Z',
        internalNote: 'draft idea',
        cover: { id: 2, url: '/uploads/cover.png', alternativeText: 'Cover', ...extras },
        author: { id: 3, name: 'Ada', ...extras },
      }],
    })
    const { resolvePostLists } = await import('../server/utils/pageSections')
    const list = { __component: 'section.post-list', count: 3 } as PageSection
    const [resolved] = await resolvePostLists([list], 'en')
    const text = JSON.stringify(resolved)
    for (const value of ['legacy body', 'draft idea', 'createdAt', 'updatedAt', ...Object.values(extras)]) expect(text).not.toContain(value)
    expect(resolved).toMatchObject({
      posts: [{ slug: 'first', title: 'First', cover: { url: '/uploads/cover.png' }, author: { name: 'Ada' } }],
    })
  })

  it('sorts by newest, oldest and alphabetical', async () => {
    strapiFetch.mockResolvedValue({ data: [] })
    const { resolvePostLists } = await import('../server/utils/pageSections')
    const sortOf = async (sort?: string): Promise<string | null> => {
      strapiFetch.mockClear()
      await resolvePostLists([{ __component: 'section.post-list', count: 3, ...(sort ? { sort } : {}) } as PageSection], 'en')
      return new URLSearchParams((strapiFetch.mock.calls[0]![0] as string).split('?')[1]).get('sort')
    }
    expect(await sortOf('newest')).toBe('publishedAt:desc')
    expect(await sortOf('oldest')).toBe('publishedAt:asc')
    expect(await sortOf('alphabetical')).toBe('title:asc')
    // A list that names none is a newest-first list, as before the field existed
    expect(await sortOf()).toBe('publishedAt:desc')
  })

  it('answers [] for a real empty answer and leaves posts out of a list past the fourth or whose fetch failed', async () => {
    const { resolvePostLists } = await import('../server/utils/pageSections')
    const lists = Array.from({ length: 6 }, () => ({ __component: 'section.post-list', count: 3, posts: [] }) as unknown as PageSection)

    strapiFetch.mockResolvedValue({ data: [] })
    const empty = await resolvePostLists(lists, 'en')
    expect(empty.map(list => 'posts' in list ? list.posts : 'unset')).toEqual([[], [], [], [], 'unset', 'unset'])
    expect(strapiFetch).toHaveBeenCalledTimes(4)

    strapiFetch.mockRejectedValue(new Error('down'))
    const failed = await resolvePostLists(lists.slice(0, 2), 'en')
    expect(failed.map(list => 'posts' in list)).toEqual([false, false])
  })

  // A reference is not resolved (ADR 0022): its list must not look like a real empty answer
  it('leaves posts out of a post list a reference draws, which the server does not resolve', async () => {
    const { resolvePostLists } = await import('../server/utils/pageSections')
    const reference = { __component: 'section.reusable', block: { __component: 'section.post-list', variant: 'cards', count: 3, posts: [] } } as unknown as PageSection

    const [resolved] = await resolvePostLists([reference], 'en')
    expect(resolved).toMatchObject({ __component: 'section.reusable', block: { __component: 'section.post-list', count: 3 } })
    expect('posts' in (resolved as { block: object }).block).toBe(false)
    expect(strapiFetch).not.toHaveBeenCalled()
  })
})
