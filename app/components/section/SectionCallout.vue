<script setup lang="ts">
import { optionAttributes } from '~/helpers/blockOptions'
import type { CalloutSection } from '~/interfaces'
import CalloutBlock from '~/components/strapi/CalloutBlock.vue'

// The page's `callout` block (`shared.callout`): the same component as an article's, in a section of its own
defineProps<{ section: CalloutSection }>()
</script>

<template>
  <section class="myc-section" data-section="callout" v-bind="optionAttributes(section)" :data-variant="section.kind">
    <div class="myc-section-inner">
      <CalloutBlock :block="section" />
    </div>
  </section>
</template>
