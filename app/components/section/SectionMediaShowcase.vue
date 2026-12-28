<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { MediaShowcaseSection } from '~/interfaces'

defineProps<{ section: MediaShowcaseSection }>()

const titleId = useId()
</script>

<template>
  <section class="myc-section" data-section="media-showcase" v-bind="optionAttributes(section)" :data-variant="section.variant" :aria-labelledby="section.title ? titleId : undefined">
    <div class="myc-section-inner">
      <SectionMedia :media="section.media" :sizes="section.variant === 'stacked' ? '100vw xl:1100px' : '100vw lg:50vw'" />
      <div class="myc-section-head">
        <p v-if="section.eyebrow" class="myc-eyebrow">{{ section.eyebrow }}</p>
        <h2 v-if="section.title" :id="titleId" class="myc-section-title">{{ section.title }}</h2>
        <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (app/helpers/markdown.ts) -->
        <div v-if="section.html" class="myc-section-text" v-html="section.html" />
        <ul v-if="section.bullets?.length" class="myc-section-items">
          <li v-for="(bullet, index) in section.bullets" :key="bullet.itemId ?? index" class="myc-section-item">
            <MycIcon v-if="bullet.icon" :name="bullet.icon" :icon-style="section.iconStyle ?? 'outline'" /><span>{{ bullet.text }}</span>
          </li>
        </ul>
        <div v-if="section.link" class="myc-section-actions">
          <SectionLink v-bind="withoutUndefined({ iconStyle: section.iconStyle })" :link="section.link" variant="secondary" arrow />
        </div>
      </div>
    </div>
  </section>
</template>
