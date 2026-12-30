<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { TabsSection } from '~/interfaces'

// The page's `tabs` block (`shared.tabs`): the same component as an article's, in a section of its own
defineProps<{
  section: TabsSection
  /** The admin's preview asked for the static alternative: every panel in view */
  renderStatic?: boolean
}>()
</script>

<template>
  <section class="myc-section" data-section="tabs" v-bind="optionAttributes(section)" :data-variant="section.variant">
    <div class="myc-section-inner">
      <MycTabs :items="section.items" :variant="section.variant" :render-static="renderStatic" v-bind="withoutUndefined({ iconStyle: section.iconStyle })" />
    </div>
  </section>
</template>
