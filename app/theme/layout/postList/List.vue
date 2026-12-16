<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import type { PostListItem } from '~/interfaces'
import { formatDotDate } from '~/helpers/formatDate'

defineOptions({ name: 'RegionPostListList' })

// `view` keeps the props of every variant alike; this one always renders rows
const props = defineProps<{
  posts: PostListItem[]
  view: 'grid' | 'log'
  federated: boolean
  highlight?: string
}>()

const { t } = useI18n()
const site = useSite()
const { localizePath } = useLocaleUtils()
const { isRead } = useReadArticles()
const postStats = usePostStats(toRef(props, 'posts'), toRef(props, 'federated'))
</script>

<template>
  <div data-layout="list">
    <h2 class="myc-sr">{{ t("blog.listTitle") }}</h2>
    <ol class="myc-post-rows">
      <li v-for="post in posts" :key="post.id" class="myc-post-row">
        <time class="myc-meta myc-post-row-date" :datetime="post.publishedAt ?? undefined">{{ formatDotDate(post.publishedAt, site.timezone) }}</time>
        <div class="myc-post-row-text">
          <h3 class="myc-post-row-title">
            <NuxtLink :to="`${localizePath('/blog')}/${post.slug}`" class="myc-post-row-link">{{ post.title }}</NuxtLink>
          </h3>
          <p v-if="post.snippet" class="myc-post-row-excerpt"><MycHighlight :text="post.snippet" v-bind="withoutUndefined({ query: highlight })" /></p>
          <p v-else-if="post.description" class="myc-post-row-excerpt">{{ post.description }}</p>
        </div>
        <div class="myc-meta myc-post-row-meta">
          <MycCategoryTag v-if="post.category?.slug" :category="post.category.slug" v-bind="withoutUndefined({ name: post.category.name ?? undefined })" />
          <span v-if="postStats(post)">
            <span aria-hidden="true">◆</span>
            {{ postStats(post)!.likes }} {{ t('post.fediverse.likes', postStats(post)!.likes) }}
            · {{ postStats(post)!.boosts }} {{ t('post.fediverse.boosts', postStats(post)!.boosts) }}
          </span>
          <span v-if="isRead(post.documentId)" class="myc-read-mark"><span aria-hidden="true">✓</span> {{ t('myc.card.read') }}</span>
        </div>
      </li>
    </ol>
  </div>
</template>
