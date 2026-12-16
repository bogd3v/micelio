<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { TableSection } from '~/interfaces'

// The page's `table` block (`shared.table`): the same component as an article's, in a section of its own
defineProps<{ section: TableSection }>()
</script>

<template>
  <section class="myc-section" data-section="table" v-bind="optionAttributes(section)">
    <div class="myc-section-inner">
      <MycTable :columns="section.columns" :rows="section.rows" v-bind="withoutUndefined({ caption: section.caption, headerColumn: section.headerColumn })" />
    </div>
  </section>
</template>
