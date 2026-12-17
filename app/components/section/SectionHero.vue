<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { HeroSection } from '~/interfaces'

const props = defineProps<{
  section: HeroSection
  /** 1 when the hero opens the page and its title is the page's h1 */
  headingLevel?: 1 | 2
}>()

const titleId = useId()

// A full-bleed hero is drawn from its background, and from its media when it has none (the shape stored before the field)
const backdrop = computed(() => (props.section.variant === 'full-bleed' ? props.section.background ?? props.section.media : undefined))
</script>

<template>
  <section class="myc-section" data-section="hero" v-bind="optionAttributes(section)" :data-variant="section.variant" :aria-labelledby="section.anchor || titleId">
    <!-- A background cannot hold controls: a video has no place here (it has no poster either), so the text sits on the surface -->
    <SectionMedia v-if="backdrop && !backdrop.mime?.startsWith('video/')" :media="backdrop" sizes="100vw" eager />
    <div class="myc-section-inner">
      <SectionHead v-bind="withoutUndefined({ title: section.title, eyebrow: section.eyebrow, anchor: section.anchor, text: section.text, level: headingLevel })" :title-id="titleId">
        <!-- The badge renders only with a text; its icon is decoration beside it -->
        <template v-if="section.badge?.text" #badge>
          <p class="myc-section-badge"><MycIcon v-if="section.badge.icon" :name="section.badge.icon" :icon-style="section.iconStyle ?? 'outline'" /> {{ section.badge.text }}</p>
        </template>
      </SectionHead>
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
