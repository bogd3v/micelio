import type { ComputedRef } from 'vue'
import type { FieldGuideTopic, Locale, PostListItem } from '~/interfaces'
import { fieldGuideTopics } from '~/helpers/categoryList'
import { siteLogoUrl } from '~/helpers/site'

interface BlogHome {
  featuredPost: ComputedRef<PostListItem | undefined>
  total: ComputedRef<number>
  counts: ComputedRef<Record<string, number>>
  topics: ComputedRef<FieldGuideTopic[]>
}

const GUIDE_SIZE = 6

/** The data and the head of the blog home page (`/`), used when no page is set as the home page. */
export function useBlogHome(): BlogHome {
  const { locale, t } = useI18n()
  const { fetchPosts } = useStrapi()
  const { siteUrl } = useSiteUrl()
  const defaultOgImage = useDefaultOgImage()
  const site = useSite()
  const { canonicalUrl } = useCanonicalUrl('/')

  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- i18n's locale is one of the codes nuxt.config.ts configures, the values of `Locale`. TODO(#1161): drop this once `Locale` is a union
  const { data: postsResult } = fetchPosts({ pageSize: 1, locale: locale.value as Locale })
  const { categories } = useCategories()

  const featuredPost = computed<PostListItem | undefined>(() => postsResult.value?.data[0])
  const total = computed<number>(() => postsResult.value?.pagination.total ?? 0)
  const counts = computed<Record<string, number>>(() =>
    Object.fromEntries(categories.value.map(category => [category.slug, category.count])),
  )
  const topics = computed<FieldGuideTopic[]>(() => fieldGuideTopics(categories.value, GUIDE_SIZE))

  const metaDescription = computed<string>(() => site.value.description || t('home.metaDescription', { site: site.value.name }))

  useSeoMeta({
    title: () => site.value.name,
    ogTitle: () => site.value.name,
    description: () => metaDescription.value,
    ogDescription: () => metaDescription.value,
    ogImage: () => defaultOgImage.value,
    ogImageAlt: () => site.value.name,
    ogUrl: () => canonicalUrl.value,
    twitterCard: 'summary_large_image',
    twitterImage: () => defaultOgImage.value,
    twitterTitle: () => site.value.name,
    twitterDescription: () => metaDescription.value,
  })

  const structuredData = computed(() => ({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${siteUrl.value}/#website`,
        'url': siteUrl.value,
        'name': site.value.name,
        ...(site.value.description && { description: site.value.description }),
        'publisher': {
          '@id': `${siteUrl.value}/#organization`,
        },
        'potentialAction': {
          '@type': 'SearchAction',
          'target': {
            '@type': 'EntryPoint',
            'urlTemplate': `${siteUrl.value}/blog?search={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
        'inLanguage': locale.value === 'es' ? 'es-CO' : 'en-US',
      },
      {
        '@type': 'Organization',
        '@id': `${siteUrl.value}/#organization`,
        'name': site.value.name,
        'url': siteUrl.value,
        'logo': {
          '@type': 'ImageObject',
          'url': siteLogoUrl(site.value, siteUrl.value),
        },
        ...(site.value.socialLinks.length && { sameAs: site.value.socialLinks.map(link => link.url) }),
      },
    ],
  }))

  useHead({
    script: [
      {
        type: 'application/ld+json',
        innerHTML: JSON.stringify(structuredData.value),
      },
    ],
  })

  return { featuredPost, total, counts, topics }
}
