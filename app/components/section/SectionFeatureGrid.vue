<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import { resolveSectionLink } from '~/helpers/links'
import type { FeatureGridSection, FeatureItem, PageLink } from '~/interfaces'

const props = defineProps<{ section: FeatureGridSection }>()

const titleId = useId()
// Items are h3 under the section's h2; without a title they are the h2s
const itemLevel = computed<string>(() => props.section.title ? 'h3' : 'h2')

// A link the site would not render leaves its text alone, not an empty title or badge
function isLinkable(url: string | undefined): url is string {
  return Boolean(url && resolveSectionLink(url, '', path => path))
}

// The title is the text of the link, so an icon never stands in for it: `only` reads as `start`
function titleLink({ title, link }: FeatureItem): PageLink | undefined {
  if (!link || !isLinkable(link.url)) return undefined
  return { ...link, label: title, iconPosition: link.iconPosition === 'end' ? 'end' : 'start' }
}
</script>

<template>
  <section class="myc-section" data-section="feature-grid" v-bind="optionAttributes(section)" :data-variant="section.variant" :aria-labelledby="section.title ? (section.anchor || titleId) : undefined">
    <div class="myc-section-inner">
      <SectionHead v-bind="withoutUndefined({ title: section.title, eyebrow: section.eyebrow, anchor: section.anchor, text: section.text })" :title-id="titleId" />
      <component :is="section.variant === 'numbered' ? 'ol' : 'ul'" class="myc-section-items">
        <li v-for="(item, index) in section.items" :key="item.itemId ?? index" class="myc-section-item">
          <MycIcon v-if="typeof item.icon === 'string'" :name="item.icon" :icon-style="section.iconStyle ?? 'outline'" class="myc-section-icon" />
          <component :is="itemLevel" class="myc-section-item-title">
            <SectionLink v-if="titleLink(item)" v-bind="withoutUndefined({ link: titleLink(item), iconStyle: section.iconStyle })" />
            <template v-else>{{ item.title }}</template>
          </component>
          <p v-if="item.text" class="myc-section-item-text">{{ item.text }}</p>
          <ul v-if="item.badges?.length" class="myc-section-badges">
            <li v-for="(badge, at) in item.badges" :key="at" class="myc-section-badge">
              <SectionMedia v-if="badge.customIcon" :media="badge.customIcon" root-class="myc-section-badge-mark" sizes="48px" decorative />
              <MycIcon v-else-if="badge.icon" :name="badge.icon" :icon-style="section.iconStyle ?? 'outline'" />
              <SectionLink v-if="isLinkable(badge.url)" :link="{ label: badge.label, url: badge.url }" />
              <template v-else>{{ badge.label }}</template>
            </li>
          </ul>
        </li>
      </component>
    </div>
  </section>
</template>
