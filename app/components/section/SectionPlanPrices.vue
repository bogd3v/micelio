<script setup lang="ts">
import { hasBothPeriods } from '~/helpers/pricing'
import type { PricingPlan } from '~/interfaces'

const props = defineProps<{ plan: PricingPlan }>()

const { t } = useI18n()

// The old shape is one price with its period as free text. `billed` marks what the toggle may hide: a price whose plan has the other period too
const amounts = computed<Array<{ amount: string, label?: string, billed?: string }>>(() => {
  const { prices, price, period } = props.plan
  if (!prices?.length) return price ? [{ amount: price, ...(period && { label: period }) }] : []
  const switches = hasBothPeriods(props.plan)
  return prices.map(entry => ({ amount: entry.amount, label: t(`sections.pricing.per.${entry.period}`), ...(switches && entry.period !== 'once' && { billed: entry.period }) }))
})
</script>

<template>
  <span v-for="(entry, index) in amounts" :key="index" class="myc-section-plan-amount" :data-billed="entry.billed">
    <span v-if="plan.priceNote">{{ `${plan.priceNote} ` }}</span>
    <strong>{{ entry.amount }}</strong>
    <span v-if="plan.currency">{{ ` ${plan.currency}` }}</span>
    <span v-if="entry.label">{{ ` ${entry.label}` }}</span>
  </span>
</template>
