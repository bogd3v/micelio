<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { CtaSection } from '~/interfaces'

defineProps<{ section: CtaSection }>()

const titleId = useId()
</script>

<template>
  <section class="myc-section" data-section="cta" v-bind="optionAttributes(section)" :data-variant="section.variant" :aria-labelledby="section.anchor || titleId">
    <div class="myc-section-inner">
      <SectionHead v-bind="withoutUndefined({ title: section.title, eyebrow: section.eyebrow, anchor: section.anchor, text: section.text })" :title-id="titleId" />
      <SectionMedia v-if="section.media" :media="section.media" sizes="100vw md:700px" />
      <div v-if="section.primaryLink || section.secondaryLink" class="myc-section-actions">
        <SectionLink v-bind="withoutUndefined({ link: section.primaryLink, iconStyle: section.iconStyle })" variant="primary" arrow />
        <SectionLink v-bind="withoutUndefined({ link: section.secondaryLink, iconStyle: section.iconStyle })" variant="secondary" />
      </div>
    </div>
  </section>
</template>
