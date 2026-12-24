import { describe, it, expect } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import SectionPricing from '~/components/section/SectionPricing.vue'
import SectionRenderer from '~/components/section/SectionRenderer.vue'
import type { PricingPlan, PricingSection } from '~/interfaces'

function section(variant: PricingSection['variant']): PricingSection {
  return {
    __component: 'section.pricing',
    variant,
    title: 'Seed boxes',
    plans: [
      { name: 'Starter', price: '$5', period: 'per season', features: ['3 seed packs'], recommended: false },
      { name: 'Gardener', price: '$12', features: ['8 seed packs'], recommended: true },
    ],
  }
}

describe('SectionPricing', () => {
  it.each(['cards', 'table'] as const)('keeps the space between price and period (%s)', async (variant) => {
    const wrapper = await mountSuspended(SectionPricing, { props: { section: section(variant) } })
    expect(wrapper.get('.myc-section-plan-price').text()).toBe('$5 per season')
  })

  it('marks the recommended plan without a stray separator in the table', async () => {
    const wrapper = await mountSuspended(SectionPricing, { props: { section: section('table') } })
    const title = wrapper.get('.myc-section-plan-recommended .myc-section-item-title')
    expect(title.text().replace(/\s+/g, ' ')).toBe('Gardener Recommended')
  })

  const VARIANTS = ['cards', 'table'] as const
  const clean = (text: string) => text.replace(/\s+/g, ' ').trim()
  const billed: PricingPlan = {
    name: 'Gardener',
    price: '$99',
    period: 'never shown',
    features: ['Never shown'],
    featureItems: [{ text: '8 seed packs', included: true, icon: 'check' }, { text: 'Support', included: false, icon: 'x' }],
    prices: [{ period: 'month', amount: '12' }, { period: 'year', amount: '120' }],
    currency: 'EUR',
    priceNote: 'from',
    recommended: false,
  }

  async function mountPlans(variant: PricingSection['variant'], plans: PricingPlan[], props: { renderStatic?: boolean } = {}) {
    return mountSuspended(SectionPricing, { props: { section: { ...section(variant), plans }, ...props } })
  }

  it('without JavaScript both prices render, each labelled by its period', async () => {
    for (const variant of VARIANTS) {
      // The server's markup: the island's entry is never imported here
      const wrapper = await mountPlans(variant, [billed])
      expect(wrapper.findAll('.myc-section-plan-amount').map(amount => clean(amount.text())), variant).toEqual(['from 12 EUR per month', 'from 120 EUR per year'])
      const toggle = wrapper.get('micelio-pricing-toggle')
      // section-pricing.css hides the buttons, and no price, until the island writes `data-state`
      expect([toggle.attributes('data-billing'), toggle.attributes('data-state')], variant).toEqual([undefined, undefined])
      expect(toggle.get('[role="group"]').attributes('aria-label'), variant).toBe('Billing period')
    }
  })

  it('a plan without currency renders each amount as stored', async () => {
    for (const variant of VARIANTS) {
      const wrapper = await mountPlans(variant, [{ name: 'Co-op', features: [], prices: [{ period: 'month', amount: '$ 1.200,50' }, { period: 'once', amount: 'Free' }], recommended: false }])
      expect(wrapper.findAll('.myc-section-plan-amount strong').map(amount => amount.text()), variant).toEqual(['$ 1.200,50', 'Free'])
      expect(wrapper.findAll('.myc-section-plan-amount').map(amount => clean(amount.text())), variant).toEqual(['$ 1.200,50 per month', 'Free one-time payment'])
    }
  })

  it('a plan stored with features, price and period renders as it did before the migration', async () => {
    for (const variant of VARIANTS) {
      const wrapper = await mountSuspended(SectionPricing, { props: { section: section(variant) } })
      expect(wrapper.findAll('.myc-section-plan-price').map(price => clean(price.text())), variant).toEqual(['$5 per season', '$12'])
      expect(wrapper.findAll('.myc-section-plan-features').map(list => list.findAll('li').map(line => line.html())), variant).toEqual([['<li>3 seed packs</li>'], ['<li>8 seed packs</li>']])
      expect(wrapper.findAll('svg, micelio-pricing-toggle, [role="group"]'), variant).toHaveLength(0)
      expect(wrapper.get('.myc-section-inner > .myc-section-items').findAll('.myc-section-plan'), variant).toHaveLength(2)
    }
  })

  it('draws the feature items with their marker, which is also a text, in place of the lines', async () => {
    for (const variant of VARIANTS) {
      const wrapper = await mountPlans(variant, [billed])
      const features = wrapper.findAll('.myc-section-plan-features li')
      expect(features.map(feature => clean(feature.text())), variant).toEqual(['Included: 8 seed packs', 'Not included: Support'])
      expect(features.map(feature => [feature.get('svg').attributes('aria-hidden'), feature.get('use').attributes('href')]), variant).toEqual([['true', '#myc-i-check'], ['true', '#myc-i-x']])
    }
  })

  it('has the toggle only when a plan has both periods, and not as the static alternative', async () => {
    const month: PricingPlan = { ...billed, prices: [{ period: 'month', amount: '12' }, { period: 'once', amount: '500' }] }
    const year: PricingPlan = { ...billed, prices: [{ period: 'year', amount: '120' }] }
    expect((await mountPlans('cards', [month, year])).find('micelio-pricing-toggle').exists()).toBe(false)
    expect((await mountPlans('cards', [billed], { renderStatic: true })).find('micelio-pricing-toggle, [data-state]').exists()).toBe(false)
    // The draft page asks for it by position, through the renderer (`micelio:renderMode`)
    const sections = [{ ...section('cards'), plans: [billed] }]
    expect((await mountSuspended(SectionRenderer, { props: { sections } })).find('micelio-pricing-toggle').exists()).toBe(true)
    expect((await mountSuspended(SectionRenderer, { props: { sections, staticBlocks: new Set([0]) } })).find('micelio-pricing-toggle').exists()).toBe(false)
    // Only the prices of the plan that has both may be hidden: no plan is left without one
    const both = await mountPlans('cards', [billed, year])
    expect(both.findAll('.myc-section-plan-amount').map(amount => amount.attributes('data-billed'))).toEqual(['month', 'year', undefined])
  })

  it('shows the label of a plan in place of the recommended one, and no price line for a plan with none', async () => {
    const wrapper = await mountPlans('cards', [{ ...billed, highlightLabel: 'Most chosen', recommended: true }, { name: 'Custom', features: [], highlightLabel: 'New', recommended: false }])
    expect(wrapper.findAll('.myc-eyebrow').map(label => label.text())).toEqual(['Most chosen', 'New'])
    // The live preview clears a label with an empty text: the site's own comes back, as after a save
    expect((await mountPlans('cards', [{ ...billed, highlightLabel: '', recommended: true }])).get('.myc-eyebrow').text()).toBe('Recommended')
    expect(wrapper.findAll('.myc-section-plan')[1]!.find('.myc-section-plan-price').exists()).toBe(false)
  })
})
