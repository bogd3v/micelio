<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import type { FieldGuideTopic, PostListItem } from '~/interfaces'

defineOptions({ name: 'RegionHomeShowcase' })

defineProps<{
  featuredPost?: PostListItem
  total: number
  counts: Record<string, number>
  topics: FieldGuideTopic[]
}>()

const { t } = useI18n()
const toPostCard = usePostCard()
const fediverseOn = useModule('fediverse')
const newsletterOn = useModule('newsletter')
</script>

<template>
  <div class="myc-home" data-layout="showcase">
    <HomeHero :total="total" />

    <section v-if="featuredPost" class="myc-home-featured myc-reveal" :aria-label="t('myc.card.featured')">
      <MycPostCard v-bind="toPostCard(featuredPost)" featured priority />
    </section>

    <HomeLatest v-bind="withoutUndefined({ featuredSlug: featuredPost?.slug })" :total="total" :counts="counts" />

    <HomeFieldGuide :topics="topics" />

    <HomeFediverse v-if="fediverseOn" />

    <HomeSubscribe v-if="newsletterOn" />
  </div>
</template>
