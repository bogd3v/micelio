<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { NewsletterSection } from '~/interfaces'

defineProps<{ section: NewsletterSection }>()

const enabled = useModule('newsletter')
const titleId = useId()
const formId = useId()
</script>

<template>
  <section v-if="enabled" class="myc-section" data-section="newsletter" v-bind="optionAttributes(section)" :data-variant="section.variant" :aria-labelledby="section.title ? (section.anchor || titleId) : undefined">
    <div class="myc-section-inner">
      <SectionHead v-bind="withoutUndefined({ title: section.title, eyebrow: section.eyebrow, anchor: section.anchor })" :title-id="titleId" />
      <MycNewsletterForm :id="`nl-${formId}`" hide-heading v-bind="withoutUndefined({ description: section.text ?? undefined, buttonLabel: section.buttonLabel ?? undefined, placeholder: section.placeholder, successMessage: section.successMessage, consentText: section.consentText })" />
    </div>
  </section>
</template>
