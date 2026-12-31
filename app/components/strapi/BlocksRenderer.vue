<script setup lang="ts">
import type { StrapiBlock } from '~/interfaces'
import { defineAsyncComponent } from 'vue'
import type { Component } from 'vue'
import { figureBlockKey, figureNumbers } from '~/helpers/figures'
import StrapiRichTextBlock from '~/components/strapi/RichTextBlock.vue'
import StrapiQuoteBlock from '~/components/strapi/QuoteBlock.vue'
import StrapiMediaBlock from '~/components/strapi/MediaBlock.vue'
import StrapiPlaygroundBlock from '~/components/strapi/PlaygroundBlock.vue'
import StrapiCodeBlock from '~/components/strapi/CodeBlock.vue'
import StrapiTableBlock from '~/components/strapi/TableBlock.vue'
// Not a chunk of its own: one more makes Rolldown split the runtime every page loads, 1.6 KB on each (docs/performance.md, 2026-12-29)
import StrapiTabsBlock from '~/components/strapi/TabsBlock.vue'
import StrapiProfileBlock from '~/components/strapi/ProfileBlock.vue'
import StrapiStatementBlock from '~/components/strapi/StatementBlock.vue'
import StrapiTopicsBlock from '~/components/strapi/TopicsBlock.vue'
import StrapiProjectsBlock from '~/components/strapi/ProjectsBlock.vue'
import StrapiPrinciplesBlock from '~/components/strapi/PrinciplesBlock.vue'
import StrapiOpenSourceBlock from '~/components/strapi/OpenSourceBlock.vue'
import StrapiContactBlock from '~/components/strapi/ContactBlock.vue'

const props = defineProps<{
  blocks: StrapiBlock[] | null | undefined
}>()

// In a chunk of their own: most articles have no gallery and no callout, and the entry every article loads would carry them (docs/performance.md, 2026-12-09 and 2026-12-30)
const SectionGallery = defineAsyncComponent(async () => (await import('~/chunks/lazyBlocks')).SectionGallery)
const StrapiCalloutBlock = defineAsyncComponent(async () => (await import('~/chunks/lazyBlocks')).StrapiCalloutBlock)

const componentMap: Readonly<Record<StrapiBlock['__component'], Component>> = {
  'shared.rich-text': StrapiRichTextBlock,
  'shared.quote': StrapiQuoteBlock,
  'shared.media': StrapiMediaBlock,
  'shared.playground': StrapiPlaygroundBlock,
  'shared.code': StrapiCodeBlock,
  'shared.table': StrapiTableBlock,
  'shared.tabs': StrapiTabsBlock,
  'shared.callout': StrapiCalloutBlock,
  'shared.slider': SectionGallery,
  'section.gallery': SectionGallery,
  'about.profile': StrapiProfileBlock,
  'about.statement': StrapiStatementBlock,
  'about.topics': StrapiTopicsBlock,
  'about.projects': StrapiProjectsBlock,
  'about.principles': StrapiPrinciplesBlock,
  'about.open-source': StrapiOpenSourceBlock,
  'about.contact': StrapiContactBlock,
}

const knownBlocks = computed<StrapiBlock[]>(() =>
  (props.blocks ?? []).filter(block => block.__component in componentMap),
)

const numbers = computed<Record<string, number>>(() => figureNumbers(knownBlocks.value))

// The About blocks have no blockId: they and a block stored before the ids key by their component and row id
function keyOf(block: StrapiBlock): string {
  return ('blockId' in block && block.blockId) || `${block.__component}-${block.id}`
}

function extraProps(block: StrapiBlock): { figureNumber?: number } {
  const figureNumber = numbers.value[figureBlockKey(block)]
  return figureNumber ? { figureNumber } : {}
}

// A gallery or a slider is drawn by the section renderer, which takes the block as `section`; here it sits in the text column, with no section around it
function propsOf(block: StrapiBlock): Record<string, unknown> {
  return block.__component === 'section.gallery' || block.__component === 'shared.slider'
    ? { section: block, bare: true, ...extraProps(block) }
    : { block, ...extraProps(block) }
}
</script>

<template>
  <component
    :is="componentMap[block.__component]"
    v-for="block in knownBlocks"
    :key="keyOf(block)"
    v-bind="propsOf(block)"
  />
</template>

<style>
@layer myc.reset, myc.settings, myc.base, myc.components, myc.layout, myc.pages, myc.theme, myc.animations, myc.utilities;
@import "~/assets/css/components/block-options.css" layer(myc.components);
</style>
