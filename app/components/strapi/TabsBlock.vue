<script setup lang="ts">
import { ICON_NAME } from '~/constants/icons'
import { withoutUndefined } from '~/helpers/site'
import type { StrapiTabs, TabItem } from '~/interfaces'

// The article's `tabs` block (`shared.tabs`): its labels are third-level headings, under the article's sections. A draft may hold a tab with no
// label or no text, which has nothing to draw. An icon outside the pattern of the names is left out, as in a page
const props = defineProps<{
  block: StrapiTabs
}>()

const items = computed<TabItem[]>(() => (props.block.items ?? []).flatMap(({ itemId, label, html, icon }) =>
  label?.trim() && html ? [{ label: label.trim(), html, ...(itemId && { itemId }), ...(icon && ICON_NAME.test(icon) && { icon }) }] : []))
</script>

<template>
  <MycTabs v-if="items.length" :items="items" :heading-level="3" v-bind="withoutUndefined({ variant: block.variant ?? undefined, iconStyle: block.iconStyle })" />
</template>
