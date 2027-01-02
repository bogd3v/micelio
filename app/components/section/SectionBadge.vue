<script setup lang="ts">
import type { FeatureBadge } from '~/interfaces'
import type { IconStyle } from '~/interfaces/icons'
import { isSectionLink } from '~/helpers/links'

// The content of a badge, `shared.badge`; the list item around it, and its look, belong to the block that draws it.
// An address the site would not render leaves the label alone, not an empty badge
defineProps<{
  badge: FeatureBadge
  /** The `iconStyle` of the block the badge is in: the drawing of its icon, outline when absent */
  iconStyle?: IconStyle
}>()
</script>

<template>
  <SectionMedia v-if="badge.customIcon" :media="badge.customIcon" root-class="myc-section-badge-mark" sizes="48px" decorative />
  <MycIcon v-else-if="badge.icon" :name="badge.icon" :icon-style="iconStyle ?? 'outline'" />
  <SectionLink v-if="isSectionLink(badge.url)" :link="{ label: badge.label, url: badge.url }" />
  <template v-else>{{ badge.label }}</template>
</template>

<style>
@layer myc.reset, myc.settings, myc.base, myc.components, myc.layout, myc.pages, myc.theme, myc.animations, myc.utilities;
@import "~/assets/css/components/section-badge.css" layer(myc.components);
</style>
