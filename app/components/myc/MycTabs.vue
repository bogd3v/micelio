<script setup lang="ts">
import type { IconStyle } from '~/interfaces/icons'
import type { StrapiRichText, TabItem } from '~/interfaces'
import RichTextBlock from '~/components/strapi/RichTextBlock.vue'

const props = withDefaults(defineProps<{
  items: TabItem[]
  variant?: 'tabs' | 'pills'
  iconStyle?: IconStyle
  /** The heading of each panel */
  headingLevel?: 2 | 3
  /** The admin's preview asked for the static alternative: every panel in view, with no element for the island to take over (ADR 0019, amendment of 2026-11-04) */
  renderStatic?: boolean
}>(), {
  variant: 'tabs',
  iconStyle: 'outline',
  headingLevel: 2,
})

const { t } = useI18n()

if (!props.renderStatic) useHeavyIsland('tabs')

// The panel is drawn by the article's text renderer, so its copy buttons and its diagrams work as they do there
function blockOf({ html }: TabItem): StrapiRichText {
  return { id: 0, __component: 'shared.rich-text', body: null, html }
}
</script>

<template>
  <!-- Every panel under its label: the island `tabs` (app/islands/tabs.ts) builds the row of tabs from these headings -->
  <component :is="renderStatic ? 'div' : 'micelio-tabs'" :class="['myc-panels', { 'myc-panels-pills': variant === 'pills' }]" :data-label="t('myc.tabs.label')">
    <div v-for="(item, index) in items" :key="item.itemId ?? index" class="myc-panels-item">
      <component :is="`h${headingLevel}`" class="myc-panels-label"><MycIcon v-if="item.icon" :name="item.icon" :icon-style="iconStyle" />{{ item.label }}</component>
      <div class="myc-prose"><RichTextBlock :block="blockOf(item)" /></div>
    </div>
  </component>
</template>

<style>
@layer myc.reset, myc.settings, myc.base, myc.components, myc.layout, myc.pages, myc.theme, myc.animations, myc.utilities;
@import "~/assets/css/components/tabs.css" layer(myc.components);
</style>
