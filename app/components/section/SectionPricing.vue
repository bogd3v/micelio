<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { PricingSection } from '~/interfaces'

const props = defineProps<{ section: PricingSection }>()

const { t } = useI18n()
const titleId = useId()

// Items are h3 under the section's h2; without a title they are the h2s
const itemLevel = computed<string>(() => props.section.title ? 'h3' : 'h2')
const hasActions = computed<boolean>(() => props.section.plans.some(plan => plan.link))
</script>

<template>
  <section class="myc-section" data-section="pricing" v-bind="optionAttributes(section)" :data-variant="section.variant" :aria-labelledby="section.title ? (section.anchor || titleId) : undefined">
    <div class="myc-section-inner">
      <SectionHead v-bind="withoutUndefined({ title: section.title, eyebrow: section.eyebrow, anchor: section.anchor, text: section.text })" :title-id="titleId" />

      <table v-if="section.variant === 'table'" class="myc-section-items">
        <caption class="myc-sr">{{ section.title || t('sections.pricing.caption') }}</caption>
        <thead>
          <tr>
            <th scope="col">{{ t('sections.pricing.plan') }}</th>
            <th scope="col">{{ t('sections.pricing.price') }}</th>
            <th scope="col">{{ t('sections.pricing.includes') }}</th>
            <th v-if="hasActions" scope="col"><span class="myc-sr">{{ t('sections.pricing.action') }}</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(plan, index) in section.plans" :key="plan.itemId ?? index" :class="['myc-section-item', 'myc-section-plan', { 'myc-section-plan-recommended': plan.recommended }]">
            <th scope="row" class="myc-section-item-title">
              {{ plan.name }}
              <span v-if="plan.recommended" class="myc-meta">{{ t('sections.recommended') }}</span>
            </th>
            <td class="myc-section-plan-price">
              <strong>{{ plan.price }}</strong>
              <span v-if="plan.period">{{ ` ${plan.period}` }}</span>
            </td>
            <td>
              <ul class="myc-section-plan-features">
                <li v-for="(feature, at) in plan.features" :key="at">{{ feature }}</li>
              </ul>
            </td>
            <td v-if="hasActions">
              <SectionLink v-bind="withoutUndefined({ link: plan.link, iconStyle: section.iconStyle })" variant="secondary" />
            </td>
          </tr>
        </tbody>
      </table>

      <ul v-else class="myc-section-items">
        <li v-for="(plan, index) in section.plans" :key="plan.itemId ?? index" :class="['myc-section-item', 'myc-section-plan', { 'myc-section-plan-recommended': plan.recommended }]">
          <p v-if="plan.recommended" class="myc-eyebrow">{{ t('sections.recommended') }}</p>
          <component :is="itemLevel" class="myc-section-item-title">{{ plan.name }}</component>
          <p class="myc-section-plan-price">
            <strong>{{ plan.price }}</strong>
            <span v-if="plan.period">{{ ` ${plan.period}` }}</span>
          </p>
          <ul class="myc-section-plan-features">
            <li v-for="(feature, at) in plan.features" :key="at">{{ feature }}</li>
          </ul>
          <SectionLink v-bind="withoutUndefined({ link: plan.link, iconStyle: section.iconStyle })" :variant="plan.recommended ? 'primary' : 'secondary'" />
        </li>
      </ul>
    </div>
  </section>
</template>
