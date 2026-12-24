import type { PricingPlan } from '~/interfaces'

/** Whether a plan has a monthly and a yearly price: the only case where the billing toggle has something to switch, so any other plan keeps every price in view. */
export function hasBothPeriods({ prices = [] }: PricingPlan): boolean {
  return prices.some(({ period }) => period === 'month') && prices.some(({ period }) => period === 'year')
}
