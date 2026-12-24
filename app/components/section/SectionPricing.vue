<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import { hasBothPeriods } from '~/helpers/pricing'
import type { FunctionalComponent } from 'vue'
import type { PricingPlan, PricingSection } from '~/interfaces'

const props = defineProps<{
  section: PricingSection
  /** The admin's preview asked for the static alternative: every price in view, with no element for the island to take over (ADR 0019, amendment of 2026-11-04) */
  renderStatic?: boolean
}>()

// The plans of a section with nothing to switch: no element around them
const Alone: FunctionalComponent = (_props, { slots }) => slots.default?.()

const { t } = useI18n()
const titleId = useId()

// Items are h3 under the section's h2; without a title they are the h2s
const itemLevel = computed<string>(() => props.section.title ? 'h3' : 'h2')
const hasActions = computed<boolean>(() => props.section.plans.some(plan => plan.link))
const hasToggle = computed<boolean>(() => !props.renderStatic && props.section.plans.some(hasBothPeriods))
if (hasToggle.value) useHeavyIsland('pricing-toggle')

// The label an editor wrote stands in for the site's own; the live preview clears it with an empty text
function labelOf({ highlightLabel, recommended }: PricingPlan): string | undefined {
  return highlightLabel || (recommended ? t('sections.recommended') : undefined)
}
</script>

<template>
  <section class="myc-section" data-section="pricing" v-bind="optionAttributes(section)" :data-variant="section.variant" :aria-labelledby="section.title ? (section.anchor || titleId) : undefined">
    <div class="myc-section-inner">
      <SectionHead v-bind="withoutUndefined({ title: section.title, eyebrow: section.eyebrow, anchor: section.anchor, text: section.text })" :title-id="titleId" />

      <component :is="hasToggle ? 'micelio-pricing-toggle' : Alone">
        <div v-if="hasToggle" class="myc-seg-group" role="group" :aria-label="t('sections.pricing.billing')">
          <button type="button" class="myc-seg" data-billing="month">{{ t('sections.pricing.month') }}</button>
          <button type="button" class="myc-seg" data-billing="year">{{ t('sections.pricing.year') }}</button>
        </div>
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
                <span v-if="labelOf(plan)" class="myc-meta">{{ labelOf(plan) }}</span>
              </th>
              <td class="myc-section-plan-price"><SectionPlanPrices :plan="plan" /></td>
              <td><SectionPlanFeatures v-bind="withoutUndefined({ plan, iconStyle: section.iconStyle })" /></td>
              <td v-if="hasActions">
                <SectionLink v-bind="withoutUndefined({ link: plan.link, iconStyle: section.iconStyle })" variant="secondary" />
              </td>
            </tr>
          </tbody>
        </table>

        <ul v-else class="myc-section-items">
          <li v-for="(plan, index) in section.plans" :key="plan.itemId ?? index" :class="['myc-section-item', 'myc-section-plan', { 'myc-section-plan-recommended': plan.recommended }]">
            <p v-if="labelOf(plan)" class="myc-eyebrow">{{ labelOf(plan) }}</p>
            <component :is="itemLevel" class="myc-section-item-title">{{ plan.name }}</component>
            <p v-if="plan.price || plan.prices?.length" class="myc-section-plan-price"><SectionPlanPrices :plan="plan" /></p>
            <SectionPlanFeatures v-bind="withoutUndefined({ plan, iconStyle: section.iconStyle })" />
            <SectionLink v-bind="withoutUndefined({ link: plan.link, iconStyle: section.iconStyle })" :variant="plan.recommended ? 'primary' : 'secondary'" />
          </li>
        </ul>
      </component>
    </div>
  </section>
</template>
