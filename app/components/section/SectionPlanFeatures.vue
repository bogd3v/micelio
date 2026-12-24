<script setup lang="ts">
import type { PricingPlan } from '~/interfaces'
import type { IconStyle } from '~/interfaces/icons'

defineProps<{ plan: PricingPlan, iconStyle?: IconStyle }>()

const { t } = useI18n()
</script>

<template>
  <ul class="myc-section-plan-features">
    <template v-if="plan.featureItems?.length">
      <li v-for="(feature, index) in plan.featureItems" :key="index" :class="['myc-section-plan-feature', { 'myc-section-plan-feature-excluded': !feature.included }]">
        <MycIcon :name="feature.icon" :icon-style="iconStyle ?? 'outline'" /> <span class="myc-sr">{{ `${t(feature.included ? 'sections.pricing.included' : 'sections.pricing.notIncluded')}: ` }}</span>{{ feature.text }}
      </li>
    </template>
    <template v-else>
      <li v-for="(feature, index) in plan.features" :key="index">{{ feature }}</li>
    </template>
  </ul>
</template>
