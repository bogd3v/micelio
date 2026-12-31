<script setup lang="ts">
import type { CalloutTone } from '~/interfaces'
import { CALLOUT_GLYPHS } from '~/helpers/callout'

const props = withDefaults(defineProps<{
  tone?: CalloutTone
  title?: string
}>(), {
  tone: 'note',
})

const { t } = useI18n()

// An aside may not have the role alert (ARIA in HTML), so a danger is a div
const root = computed<string>(() => props.tone === 'danger' ? 'div' : 'aside')
const heading = computed<string>(() => props.title ?? t(`myc.callout.${props.tone}`))
</script>

<template>
  <component
    :is="root"
    :class="['myc-callout', `myc-callout-${tone}`]"
    :role="tone === 'danger' ? 'alert' : 'note'"
  >
    <span class="myc-callout-label"><slot name="label"><span aria-hidden="true">{{ `${CALLOUT_GLYPHS[tone]} ` }}</span>{{ heading }}</slot></span>
    <div class="myc-callout-body">
      <slot />
    </div>
  </component>
</template>
