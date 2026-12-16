<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { PostListSection } from '~/interfaces'
import { formatDotDate } from '~/helpers/formatDate'

const props = defineProps<{ section: PostListSection }>()

const { t } = useI18n()
const { localizePath } = useLocaleUtils()
const site = useSite()
const toPostCard = usePostCard()
const { isStatic, blogEnabled } = useStaticSite()
const titleId = useId()

// Items are h3 under the section's h2; without a title they are the h2s
const itemLevel = computed<'h2' | 'h3'>(() => props.section.title ? 'h3' : 'h2')
// `posts` is absent for a list the server did not resolve or whose fetch failed: it renders nothing, as before the empty sentence
const posts = computed(() => props.section.posts)
// A landing build with no articles has no blog (`blogEnabled` false): its list stays hidden, as before the empty sentence, not a sentence about articles
const shown = computed(() => !!posts.value && (posts.value.length > 0 || blogEnabled))
// A list stored before the field existed has none, and keeps its description
const showExcerpt = computed(() => props.section.showExcerpt !== false)
</script>

<template>
  <section v-if="shown" class="myc-section" data-section="post-list" v-bind="optionAttributes(section)" :data-pagefind-ignore="isStatic ? '' : undefined" :data-variant="section.variant" :aria-labelledby="section.title ? (section.anchor || titleId) : undefined">
    <div class="myc-section-inner">
      <SectionHead v-bind="withoutUndefined({ title: section.title, eyebrow: section.eyebrow, anchor: section.anchor })" :title-id="titleId" />
      <p v-if="!posts?.length" class="myc-section-text myc-section-empty">{{ t('sections.postListEmpty') }}</p>
      <ul v-else-if="section.variant === 'list'" class="myc-section-items">
        <li v-for="post in posts" :key="post.id" class="myc-section-item">
          <time v-if="post.publishedAt" class="myc-meta" :datetime="post.publishedAt">{{ formatDotDate(post.publishedAt, site.timezone) }}</time>
          <component :is="itemLevel" class="myc-section-item-title">
            <NuxtLink :to="`${localizePath('/blog')}/${post.slug}`">{{ post.title }}</NuxtLink>
          </component>
          <p v-if="showExcerpt && post.description" class="myc-section-item-text">{{ post.description }}</p>
        </li>
      </ul>
      <ul v-else class="myc-section-items">
        <li v-for="(post, index) in posts" :key="post.id" class="myc-section-item">
          <!-- The featured variant gives the first card the featured card's look; its heading stays the section's item level, with no eyebrow -->
          <MycPostCard v-bind="withoutUndefined({ ...toPostCard(post), excerpt: showExcerpt ? post.description ?? undefined : undefined })" :class="{ 'myc-card-featured': section.variant === 'featured' && index === 0 }" :heading-level="itemLevel" />
        </li>
      </ul>
    </div>
  </section>
</template>
