<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { StrapiTable } from '~/interfaces'

// The article's `table` block (`shared.table`): a table with no column has nothing to draw
defineProps<{
  block: StrapiTable
}>()
</script>

<template>
  <MycTable
    v-if="block.columns?.length"
    :columns="block.columns"
    :rows="block.rows ?? []"
    :header-column="block.headerColumn ?? false"
    v-bind="{ ...withoutUndefined({ caption: block.caption?.trim() || undefined }), ...optionAttributes(block) }"
  />
</template>
