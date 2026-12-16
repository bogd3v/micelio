<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { FaqSection } from '~/interfaces'

defineProps<{ section: FaqSection }>()

const titleId = useId()
</script>

<template>
  <section class="myc-section" data-section="faq" v-bind="optionAttributes(section)" :data-variant="section.variant" :aria-labelledby="section.title ? (section.anchor || titleId) : undefined">
    <div class="myc-section-inner">
      <SectionHead v-bind="withoutUndefined({ title: section.title, eyebrow: section.eyebrow, anchor: section.anchor })" :title-id="titleId" />
      <div class="myc-section-items">
        <details v-for="(item, index) in section.items" :key="item.itemId ?? index" class="myc-section-item" :open="item.defaultOpen || undefined">
          <summary class="myc-section-question">{{ item.question }}</summary>
          <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (app/helpers/markdown.ts) -->
          <div class="myc-section-answer" v-html="item.html" />
        </details>
      </div>
    </div>
  </section>
</template>
