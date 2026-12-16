<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { TestimonialsSection } from '~/interfaces'

const props = defineProps<{ section: TestimonialsSection }>()

const titleId = useId()
// single shows the first quotation only
const items = computed(() => props.section.variant === 'single' ? props.section.items.slice(0, 1) : props.section.items)
</script>

<template>
  <section class="myc-section" data-section="testimonials" v-bind="optionAttributes(section)" :data-variant="section.variant" :aria-labelledby="section.title ? (section.anchor || titleId) : undefined">
    <div class="myc-section-inner">
      <SectionHead v-bind="withoutUndefined({ title: section.title, eyebrow: section.eyebrow, anchor: section.anchor })" :title-id="titleId" />
      <ul class="myc-section-items">
        <li v-for="(item, index) in items" :key="item.itemId ?? index" class="myc-section-item">
          <SectionQuotation
            :quote="item.quote"
            :author="item.author"
            v-bind="withoutUndefined({ role: item.role, avatar: item.avatar, sourceUrl: item.sourceUrl, logo: item.logo, rating: item.rating })"
          />
        </li>
      </ul>
    </div>
  </section>
</template>
