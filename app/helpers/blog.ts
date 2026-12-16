import { withoutUndefined } from './site'
import type { LocationQuery, RouteParams } from 'vue-router'
import type { BlogFilters, BlogSort, BlogView, PaginationItem, PostMonth } from '../interfaces/blog'
import type { PostListItem } from '../interfaces/strapi-post'
import { defaultLocale, Locale } from '../interfaces/locale'
import { SLUG_PATTERN } from '../constants/slug'
import { isContentSearch } from './search'
import { MIN_SEARCH_LENGTH } from '../constants/search'

/**
 * Articles per page of the blog list.
 *
 * @internal Exported for tests.
 */
export const BLOG_PAGE_SIZE = 6
/**
 * Entries per page of the log view.
 *
 * @internal Exported for tests.
 */
export const LOG_PAGE_SIZE = 24
const BLOG_BASE = '/blog'

const LOG_VIEW = 'log'
/** The sort options of the blog list, in display order. */
export const BLOG_SORTS: BlogSort[] = ['recent', 'oldest', 'fediverse']

function firstValue(value: LocationQuery[string] | RouteParams[string] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' ? raw.trim() : ''
}

function isSlug(value: string): boolean {
  return SLUG_PATTERN.test(value)
}

/** The trimmed search text, or undefined when it is shorter than `MIN_SEARCH_LENGTH`. */
export function searchTerm(input: string): string | undefined {
  const term = input.trim()
  return term.length >= MIN_SEARCH_LENGTH ? term : undefined
}

/**
 * The blog list filters read from the route params and the query, with unknown or empty values left out.
 *
 * @remarks
 * When the path names both a category and a tag, the category wins. The category is kept when it has the shape of a slug; whether the CMS has it is checked by the page (ADR 0016, section 7). The page is 1 unless it is a number above 1.
 */
export function parseBlogRoute(params: RouteParams, query: LocationQuery): BlogFilters {
  const category = firstValue(params.category).toLowerCase()
  const tag = firstValue(params.tag)
  const page = Number.parseInt(firstValue(params.page), 10)
  return withoutUndefined({
    // A path carries one filter: the category wins over the tag
    category: isSlug(category) ? category : undefined,
    tag: isSlug(category) ? undefined : tag || undefined,
    search: searchTerm(firstValue(query.search)),
    page: Number.isFinite(page) && page > 1 ? page : 1,
    view: parseView(firstValue(query.view)),
    sort: parseSort(firstValue(query.sort)),
    content: isContentSearch(query.content) || undefined,
  })
}

/** The sort named by a query value: `oldest` or `fediverse`, or undefined for `recent` and for an unknown value. */
export function parseSort(value: unknown): BlogSort | undefined {
  const sort = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return sort === 'oldest' || sort === 'fediverse' ? sort : undefined
}

function parseView(value: string): BlogView | undefined {
  return value.toLowerCase() === LOG_VIEW ? 'log' : undefined
}

/** The number of entries per page for a view: `LOG_PAGE_SIZE` for the log, `BLOG_PAGE_SIZE` for the rest. */
export function blogPageSize(view: BlogView | undefined): number {
  return view === 'log' ? LOG_PAGE_SIZE : BLOG_PAGE_SIZE
}

/** The filters that stay in the query string: search, view, sort and content. */
export function blogQuery(filters: BlogFilters): Record<string, string> {
  const query: Record<string, string> = {}
  if (filters.search) query.search = filters.search
  if (filters.view === 'log') query.view = LOG_VIEW
  if (filters.sort && filters.sort !== 'recent') query.sort = filters.sort
  if (filters.content) query.content = '1'
  return query
}

/** `/blog`, `/blog/category/<slug>`, `/blog/tag/<slug>` and their `/page/<n>`; one filter per path, the category wins. */
export function blogPath(filters: Pick<BlogFilters, 'category' | 'tag' | 'page'>, base = BLOG_BASE): string {
  const filter = filters.category
    ? `/category/${encodeURIComponent(filters.category)}`
    : filters.tag ? `/tag/${encodeURIComponent(filters.tag)}` : ''
  return `${base}${filter}${filters.page > 1 ? `/page/${filters.page}` : ''}`
}

/**
 * The path and the query of a blog list page, built with `blogPath` and `blogQuery`.
 *
 * @param base - The blog path to build from, `/blog` by default, or its localised form.
 */
export function blogLocation(filters: BlogFilters, base = BLOG_BASE): { path: string, query: Record<string, string> } {
  return { path: blogPath(filters, base), query: blogQuery(filters) }
}

const LOCALE_PREFIXES = Object.values(Locale).filter(code => code !== defaultLocale).join('|')
const BLOG_URL_PATH = new RegExp(`^((?:/(?:${LOCALE_PREFIXES}))?${BLOG_BASE})(?:/(category|tag)/([^/]+))?(?:/page/(\\d+))?/?$`)
const LEGACY_PARAMS = ['category', 'tag', 'page']

/**
 * Whether the path parameters of a blog list route have a category with the shape of a slug and a page above the first.
 *
 * @remarks
 * It cannot tell whether the CMS has the category: the page answers 404 for an unknown one once the list has loaded (ADR 0016, section 7).
 */
export function isBlogRouteValid(params: RouteParams): boolean {
  const category = firstValue(params.category)
  if (category && !isSlug(category.toLowerCase())) return false
  return params.page === undefined || Number.parseInt(firstValue(params.page), 10) >= 2
}

/** The path segment decoded once, or null when its escapes are malformed. */
function decodeSegment(segment: string | undefined): string | null {
  if (segment === undefined) return ''
  try {
    return decodeURIComponent(segment)
  } catch {
    // A malformed escape is not a filter: leave the path to the route instead of redirecting
    return null
  }
}

/** Whether two paths are the same once decoded, since the server may hand over the path encoded or decoded. */
function isSamePath(a: string, b: string): boolean {
  if (a === b) return true
  const decodedA = decodeSegment(a)
  return decodedA !== null && decodedA === decodeSegment(b)
}

/**
 * The canonical URL for a blog list request, or null when it already is: old query-string filters
 * (`/blog?category=x&page=2`), a category in capitals, a padded page number or `/page/1`.
 *
 * @param isKnownCategory - Whether a lowercase slug is a category of the CMS list; it tells a category from a tag in the old query string.
 */
export function legacyBlogRedirect(pathname: string, search: string, isKnownCategory: (slug: string) => boolean): string | null {
  const match = BLOG_URL_PATH.exec(pathname)
  if (!match) return null
  const [, base = BLOG_BASE, kind, rawSlug, pageText] = match
  // The path may arrive percent-encoded and `blogPath` encodes it again: decode it once so a canonical path is a fixed point
  const slug = decodeSegment(rawSlug)
  if (slug === null) return null
  const params = new URLSearchParams(search)
  const legacy = LEGACY_PARAMS.some(name => params.has(name))
  const queryFilters = legacy && !kind && !pageText
  const category = (kind === 'category' ? slug : queryFilters ? params.get('category') : '')?.trim().toLowerCase() ?? ''
  const tag = (kind === 'tag' ? slug : queryFilters ? params.get('tag') : '')?.trim() ?? ''
  const page = Number.parseInt(pageText ?? (queryFilters ? params.get('page') ?? '' : ''), 10)
  // An unknown category or page 0 in a path is a 404, not a redirect
  if (kind === 'category' && !isKnownCategory(category)) return null
  if (pageText !== undefined && page < 1) return null
  const location = blogPath(withoutUndefined({
    category: isKnownCategory(category) ? category : undefined,
    tag: isKnownCategory(category) ? undefined : tag || undefined,
    page: Number.isFinite(page) && page > 1 ? page : 1,
  }), base)
  const rest = new URLSearchParams()
  for (const [name, value] of params) if (!queryFilters || !LEGACY_PARAMS.includes(name)) rest.append(name, value)
  const query = rest.toString()
  const target = query ? `${location}?${query}` : location
  // Compare without the query: a canonical path is left alone
  return isSamePath(location, pathname) && !queryFilters ? null : target
}

function monthKey(date: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', timeZone }).formatToParts(new Date(date))
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.find(item => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}`
}

function monthLabel(key: string, locale: string): string {
  const [year, month] = key.split('-').map(Number)
  const name = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(year!, month! - 1, 15)))
  return `${name} ${year}`
}

/**
 * The posts grouped by the month of their publication, in the order given, with each month labelled in the language of `locale`.
 *
 * @remarks
 * Posts without a publication date are left out. Months are counted in `timeZone`.
 *
 * @param locale - The language tag of the month names, such as `en` or `es`.
 * @param timeZone - IANA time zone name, the site's `timezone`; `UTC` when omitted.
 */
export function groupPostsByMonth(posts: PostListItem[], locale: string, timeZone: string = 'UTC'): PostMonth[] {
  const months = new Map<string, PostListItem[]>()
  for (const post of posts) {
    if (!post.publishedAt) continue
    const key = monthKey(post.publishedAt, timeZone)
    months.set(key, [...(months.get(key) ?? []), post])
  }
  return Array.from(months, ([key, items]) => ({ key, label: monthLabel(key, locale), posts: items }))
}

/** Whether a category, a tag or a search narrows the blog list. The sort, the view and the page do not count. */
export function hasActiveFilters(filters: BlogFilters): boolean {
  return Boolean(filters.category || filters.tag || filters.search)
}

/**
 * The items of a pager: every page when there are seven or fewer, otherwise the first page, the current page with its neighbours, and the last page.
 *
 * @remarks
 * Pages that are left out are replaced by `gap`. A total of 0 gives no items.
 */
export function paginationItems(current: number, total: number): PaginationItem[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1)
  const items: PaginationItem[] = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  if (start > 2) items.push('gap')
  for (let page = start; page <= end; page++) items.push(page)
  if (end < total - 1) items.push('gap')
  items.push(total)
  return items
}

/**
 * The locales that have a page for a category: those whose category list has its slug.
 *
 * @remarks
 * A category with a version in one locale only (ADR 0016, section 2) is a 404 in the others, so the language switch and the hreflang links leave them out. No category means every locale. A locale whose list is empty is kept, because an empty list is a failed or unfinished load, not proof that the category is missing.
 *
 * @param category - The category slug of the page, or `undefined` for a page with no category.
 * @param lists - The category list of each locale.
 */
export function localesWithCategory(category: string | undefined, lists: Partial<Record<Locale, readonly { slug: string }[]>>): Locale[] {
  return Object.values(Locale).filter((code) => {
    const list = lists[code]
    return !category || !list?.length || list.some(entry => entry.slug === category)
  })
}
