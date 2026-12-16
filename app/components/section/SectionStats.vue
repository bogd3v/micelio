<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { StatsSection } from '~/interfaces'

defineProps<{ section: StatsSection }>()

const titleId = useId()
</script>

<template>
  <section class="myc-section" data-section="stats" v-bind="optionAttributes(section)" :data-variant="section.variant" :aria-labelledby="section.title ? (section.anchor || titleId) : undefined">
    <div class="myc-section-inner">
      <SectionHead v-bind="withoutUndefined({ title: section.title, eyebrow: section.eyebrow, anchor: section.anchor })" :title-id="titleId" />
      <dl class="myc-section-items">
        <div v-for="(item, index) in section.items" :key="item.itemId ?? index" class="myc-section-item">
          <dt class="myc-section-stat-value">{{ item.value }}</dt>
          <dd class="myc-section-stat-label">{{ item.label }}</dd>
        </div>
      </dl>
    </div>
  </section>
</template>
