<script setup lang="ts">
import { optionAttributes } from '~/helpers/blockOptions'
import { calloutIcon } from '~/helpers/callout'
import type { CalloutKind, CalloutSection, StrapiCallout, StrapiRichText } from '~/interfaces'
import RichTextBlock from '~/components/strapi/RichTextBlock.vue'

// The `callout` block (`shared.callout`) of an article, and of a page inside SectionCallout.vue: its kind is always text, so the meaning does not
// rest on the color or the icon, and the title goes under it. A draft may have no text yet, which has nothing to draw
const props = defineProps<{
  block: StrapiCallout | CalloutSection
}>()

const { t } = useI18n()

const kind = computed<CalloutKind>(() => props.block.kind ?? 'note')
const title = computed<string | undefined>(() => props.block.title?.trim())
// The body is drawn by the article's text renderer, so its copy buttons and its diagrams work as they do there
const body = computed<StrapiRichText>(() => ({ id: 0, __component: 'shared.rich-text', body: null, html: props.block.html ?? '' }))
</script>

<template>
  <MycCallout v-if="block.html" :tone="kind === 'tip' ? 'note' : kind" v-bind="optionAttributes(block)">
    <template #label><MycIcon :name="calloutIcon(kind, block.icon)" :icon-style="block.iconStyle ?? 'outline'" />{{ t(`myc.callout.${kind}`) }}</template>
    <p v-if="title" class="myc-callout-title">{{ title }}</p>
    <div class="myc-prose"><RichTextBlock :block="body" /></div>
  </MycCallout>
</template>
