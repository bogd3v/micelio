<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { HeroSection } from '~/interfaces'

defineProps<{
  section: HeroSection
  /** 1 when the hero opens the page and its title is the page's h1 */
  headingLevel?: 1 | 2
}>()

const titleId = useId()
</script>

<template>
  <section class="myc-section" data-section="hero" v-bind="optionAttributes(section)" :data-variant="section.variant" :aria-labelledby="section.anchor || titleId">
    <!-- A background cannot hold controls: a video has no place here (it has no poster either), so the text sits on the surface -->
    <SectionMedia v-if="section.variant === 'full-bleed' && !section.media?.mime?.startsWith('video/')" v-bind="withoutUndefined({ media: section.media })" sizes="100vw" eager />
    <div class="myc-section-inner">
      <SectionHead v-bind="withoutUndefined({ title: section.title, eyebrow: section.eyebrow, anchor: section.anchor, text: section.text, level: headingLevel })" :title-id="titleId" />
      <div v-if="section.primaryLink || section.secondaryLink" class="myc-section-actions">
        <SectionLink v-bind="withoutUndefined({ link: section.primaryLink, iconStyle: section.iconStyle })" variant="primary" arrow />
        <SectionLink v-bind="withoutUndefined({ link: section.secondaryLink, iconStyle: section.iconStyle })" variant="secondary" />
      </div>
      <SectionMedia
        v-if="section.variant !== 'full-bleed'"
        v-bind="withoutUndefined({ media: section.media })"
        :sizes="section.variant === 'split' ? '100vw lg:50vw' : '100vw xl:1100px'"
        eager
      />
    </div>
  </section>
</template>
