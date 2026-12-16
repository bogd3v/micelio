import { withoutUndefined } from '~/helpers/site'
import { toValue, type MaybeRef } from 'vue'
import type { AsyncData, NuxtError } from '#app'
import type {
  StrapiAbout, StrapiAboutResponse,
  RawStrapiArticle, RawStrapiArticleResponse,
  PostListItem,
  StrapiPost,
  SearchPostResult, StrapiPaginatedResponse, PaginationMeta,
  Locale, CategoryEntry, BlogSort, TagCount } from '~/interfaces'
import { defaultLocale } from '~/interfaces'
import { toStrapiPost } from '~/helpers/post'
import { toQueryString } from '~/helpers/query'

/** The filters, page and sort of `fetchPosts`; each may be a ref, read again when the list refreshes. */
interface FetchPostsParams {
  page?: MaybeRef<number | undefined>
  pageSize?: MaybeRef<number | undefined>
  locale?: MaybeRef<Locale | undefined>
  category?: MaybeRef<string | undefined>
  tag?: MaybeRef<string | undefined>
  search?: MaybeRef<string | undefined>
  sort?: MaybeRef<BlogSort | undefined>
  /** With `search`, matches the article body as well as the title. */
  content?: MaybeRef<boolean | undefined>
}

/** The helpers `useStrapi` returns. */
export interface StrapiHelpers {
  fetchPosts: (params?: FetchPostsParams) => AsyncData<{ data: PostListItem[], pagination: PaginationMeta }, NuxtError | undefined>
  fetchPost: (slug: string, locale?: Locale) => AsyncData<StrapiPost | null | undefined, NuxtError | undefined>
  fetchCategories: (locale?: MaybeRef<Locale | undefined>) => AsyncData<CategoryEntry[], NuxtError | undefined>
  fetchTags: (locale?: Locale) => AsyncData<TagCount[], NuxtError | undefined>
  fetchAbout: (locale?: Locale) => AsyncData<StrapiAbout | undefined, NuxtError | undefined>
  searchPosts: (queryStr: string, locale?: Locale, content?: boolean) => Promise<SearchPostResult[]>
  getMediaUrl: (url: string | { url: string } | undefined | null) => string
}

/**
 * Strapi data access for client pages. Every helper below goes through
 * this app's Nitro server routes (/api/*) — the Strapi URL and API token
 * are never used from the browser. These are plain functions (not
 * composables), returned from the useStrapi() factory.
 */
export function useStrapi(): StrapiHelpers {
  const config = useRuntimeConfig()
  // On the server this is the visitor's event.$fetch, which carries the address for the CMS rate limits
  const requestFetch = useRequestFetch()

  function fetchPosts(params?: FetchPostsParams) {
    const buildQuery = () => {
      return toQueryString({
        page: toValue(params?.page),
        pageSize: toValue(params?.pageSize),
        locale: toValue(params?.locale),
        category: toValue(params?.category) || undefined,
        tag: toValue(params?.tag) || undefined,
        search: toValue(params?.search) || undefined,
        sort: toValue(params?.sort) || undefined,
        content: toValue(params?.content) ? '1' : undefined,
      })
    }

    return useAsyncData(() => `posts-${buildQuery() || 'default'}`, async () => {
      const response = await requestFetch<StrapiPaginatedResponse<RawStrapiArticle[]>>(
        `/api/posts?${buildQuery()}`,
      )

      const data: PostListItem[] = response.data.map(post => withoutUndefined({
        id: post.id,
        documentId: post.documentId,
        title: post.title,
        slug: post.slug,
        description: post.description,
        publishedAt: post.publishedAt,
        readTime: post.readTime,
        tags: post.tags,
        cover: post.cover,
        category: post.category,
        author: post.author,
        seo: post.seo ?? undefined,
        snippet: post.snippet ?? undefined,
      }))

      return {
        data,
        pagination: response.meta.pagination,
      }
    }, {
      transform: result => result,
      default: (): { data: PostListItem[], pagination: PaginationMeta } => ({
        data: [],
        pagination: { total: 0, page: 1, pageSize: 6, pageCount: 1 },
      }),
    })
  }

  function fetchPost(slug: string, locale?: Locale) {
    return useAsyncData<StrapiPost | null>(`post-${slug}-${locale}`, async () => {
      const query = toQueryString({
        locale: locale || undefined,
      })

      const response = await requestFetch<RawStrapiArticleResponse | null>(
        `/api/posts/${slug}?${query}`,
      )

      await addIconSymbols(response?.iconSymbols)
      return response ? toStrapiPost(response) : null
    })
  }

  async function searchPosts(queryStr: string, locale?: Locale, content = false): Promise<SearchPostResult[]> {
    return requestFetch<SearchPostResult[]>('/api/search', {
      query: { q: queryStr, locale, content: content ? '1' : undefined },
    })
  }

  function fetchCategories(locale?: MaybeRef<Locale | undefined>) {
    return useAsyncData(() => `categories-${toValue(locale) || defaultLocale}`, async () => {
      const query = toQueryString({
        locale: toValue(locale) || undefined,
      })

      return requestFetch<CategoryEntry[]>(
        `/api/categories?${query}`,
      )
    }, {
      default: () => [],
    })
  }

  function fetchTags(locale?: Locale) {
    return useAsyncData(`tags-${locale || defaultLocale}`, async () => {
      const query = toQueryString({
        locale: locale || undefined,
      })

      return requestFetch<TagCount[]>(
        `/api/tags?${query}`,
      )
    }, {
      default: () => [],
    })
  }

  function fetchAbout(locale?: Locale) {
    return useAsyncData<StrapiAbout>(
      `about-${locale || defaultLocale}`,
      async () => {
        const query = toQueryString({
          locale: locale || undefined,
        })

        const { iconSymbols, ...about } = await requestFetch<StrapiAboutResponse>(`/api/about?${query}`)
        // The symbols go to the sprite, not into the payload, which would carry them a second time
        await addIconSymbols(iconSymbols)
        return about
      },
    )
  }

  function getMediaUrl(
    url: string | { url: string } | undefined | null,
  ): string {
    if (!url) return ''
    const urlStr = typeof url === 'object' ? url.url : url
    if (urlStr.startsWith('http')) return urlStr
    return `${config.public.strapiUrl}${urlStr}`
  }

  return {
    fetchPosts,
    fetchPost,
    fetchCategories,
    fetchTags,
    fetchAbout,
    searchPosts,
    getMediaUrl,
  }
}
