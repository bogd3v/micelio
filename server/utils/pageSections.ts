import qs from 'qs'
import { parsePage } from '../schemas/page'
import { ARTICLE_HAS_SLUG, PAGE_POPULATE, POST_CARD_POPULATE } from '../lib/constants'
import { publicPostCard } from '../lib/publicShapes'
import { resolveReusableTargets } from './reusableTargets'
import type { Page, PostListItem, PostListSection, RawStrapiArticle, ReusableSection, StrapiPaginatedResponse } from '~/interfaces'

/** The Strapi `sort` of each order a post list offers; `newest` is the order of a list that names none. */
const POST_LIST_SORT = {
  newest: 'publishedAt:desc',
  oldest: 'publishedAt:asc',
  alphabetical: 'title:asc',
} as const

/**
 * The published posts of a `post-list` section in the order of its `sort` (Strapi sorts before it cuts at `count`).
 * `[]` is the CMS's answer that no article matches; `undefined` is a Strapi failure, which is not the same answer.
 */
async function postsOf(section: PostListSection, locale: string | undefined): Promise<PostListItem[] | undefined> {
  const filters: Record<string, unknown> = { ...ARTICLE_HAS_SLUG }
  if (section.category) filters.category = { slug: { $eq: section.category } }
  if (section.tag) filters.tags = { slug: { $eq: section.tag } }
  const query = qs.stringify({
    populate: POST_CARD_POPULATE,
    locale,
    sort: POST_LIST_SORT[section.sort ?? 'newest'],
    pagination: { page: 1, pageSize: section.count },
    filters,
  }, { skipNulls: true })
  try {
    const response = await strapiFetch<StrapiPaginatedResponse<RawStrapiArticle[]>>(`/api/articles?${query}`)
    // The same allow-list as /api/posts, so a card never carries a field the pages do not read
    return (response.data ?? []).slice(0, section.count).map(publicPostCard)
  } catch (error: unknown) {
    logError('cms.page-post-list', 'Fetching the post list of a page failed', { error })
    return undefined
  }
}

/** A list the server did not resolve: it has no `posts`, so it is not taken for a list the CMS answered with no article. */
function withoutPosts(list: PostListSection): PostListSection {
  const unresolved: PostListSection = { ...list }
  delete unresolved.posts
  return unresolved
}

function isReference(section: { __component: string }): section is ReusableSection {
  return section.__component === 'section.reusable'
}

function isPostList(section: { __component: string }): section is PostListSection {
  return section.__component === 'section.post-list'
}

/** Post lists resolved per page; the others render with no posts, so one page cannot fan out into many Strapi calls */
const MAX_POST_LISTS = 4

/**
 * Fills the posts of the first `MAX_POST_LISTS` `post-list` sections, in parallel.
 *
 * @remarks
 * `posts` is `[]` when the CMS answered with no article. A list past the limit, one whose fetch failed, or one a reference
 * draws (its `block`, which is not resolved) has no `posts` key at all, so the renderer can tell it from a real empty answer
 * and draws nothing for it.
 */
export function resolvePostLists<T extends { __component: string }>(sections: T[], locale: string | undefined): Promise<Array<T | PostListSection>> {
  let lists = 0
  return Promise.all(sections.map(async (section) => {
    if (isReference(section)) {
      const { block } = section
      return block?.__component === 'section.post-list' ? { ...section, block: withoutPosts(block) } : section
    }
    if (!isPostList(section)) return section
    lists += 1
    if (lists > MAX_POST_LISTS) return withoutPosts(section)
    const posts = await postsOf(section, locale)
    return posts ? { ...section, posts } : withoutPosts(section)
  }))
}

async function fetchPage(slug: string, locale: string | undefined): Promise<Page | undefined> {
  const query = qs.stringify({
    filters: { slug: { $eq: slug } },
    locale,
    pagination: { limit: 1 },
    populate: PAGE_POPULATE,
  }, { skipNulls: true })

  let response: { data?: unknown[] }
  try {
    response = await strapiFetch<{ data?: unknown[] }>(`/api/pages?${query}`)
  } catch (error: unknown) {
    logError('cms.page', 'Fetching the page failed', { error })
    throw upstreamFailure(error, 'Failed to fetch page')
  }

  const config = useRuntimeConfig()
  const context = {
    render: markdownRenderer(locale).renderMarkdown,
    siteUrl: config.public.siteUrl,
    mediaOrigins: [config.public.strapiUrl, config.mediaUrl],
  }
  const page = parsePage(response.data?.[0], context)
  // undefined is not stored by the cache, so a page published later shows up at once
  if (!page) return undefined
  // The targets of its references are read here, inside the cached function, so they share the page's entry and its 300 s (ADR 0022, section 1)
  return { ...page, sections: await resolvePostLists(await resolveReusableTargets(page.sections, locale, context), locale) }
}

/**
 * A page for 5 minutes, per locale and slug (stale while revalidating), with the published targets of its references (`resolveReusableTargets`). Not found is `undefined` and
 * errors are thrown; neither is stored. A failed read of the targets is not an error: the references draw nothing until the entry revalidates. The route's `Cache-Control` is only defensive (ADR 0001).
 */
export const loadPage = defineCachedFunction(fetchPage, {
  name: 'page',
  getKey: (slug: string, locale: string | undefined) => `${locale ?? 'default'}:${slug}`,
  maxAge: 300,
  swr: true,
})
