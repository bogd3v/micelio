<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { CodeSection } from '~/interfaces'

// The page's `code` block (`shared.code`): the same component as an article's, in a section of its own
defineProps<{ section: CodeSection }>()
</script>

<template>
  <section class="myc-section" data-section="code" v-bind="optionAttributes(section)">
    <div class="myc-section-inner">
      <MycCodeBlock
        :code="section.code"
        v-bind="withoutUndefined({ lang: section.language, filename: section.filename, caption: section.caption, highlight: section.highlight, lines: section.lines })"
      />
    </div>
  </section>
</template>
