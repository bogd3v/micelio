<script setup lang="ts">
import { optionAttributes } from '~/helpers/blockOptions'
import type { StrapiCode } from '~/interfaces'

// The article's `code` block (`shared.code`): the code is highlighted on the server (`lines`), so the block needs no JavaScript; the copy button
// is the design system's, shown once the page hydrates, and absent without JavaScript
defineProps<{
  block: StrapiCode
}>()
</script>

<template>
  <MycCodeBlock
    v-if="block.code"
    :code="block.code"
    :lang="block.language ?? undefined"
    :filename="block.filename ?? undefined"
    :caption="block.caption?.trim() || undefined"
    :highlight="block.highlight ?? undefined"
    :lines="block.lines"
    v-bind="optionAttributes(block)"
  />
</template>
