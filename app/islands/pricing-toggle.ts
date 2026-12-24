// <micelio-pricing-toggle>: shows the monthly or the yearly price of the plans it holds (ADR 0018, section 6). The server markup has every
// price, labelled by its period, and the two buttons, which section-pricing.css hides until `data-state` is `ready`: every price
// is what stays on any failure and without JavaScript. The loader (`loader.ts`) imports this file when the plans near the viewport, after load
// and idle, once the page has hydrated.
// It writes attributes only: `data-state` and `data-billing` on itself, which section-pricing.css reads to show the buttons and to hide the
// other period, and `aria-pressed` on the buttons.
// It does not import `lib/features`, `lib/trigger` or `lib/hydrated`, which the loader shares.

class MicelioPricingToggle extends HTMLElement {
  connectedCallback(): void {
    this.addEventListener('click', this.onClick)
    this.show('month')
    this.setAttribute('data-state', 'ready')
  }

  private readonly onClick = (event: MouseEvent): void => {
    const billing = event.target instanceof Element ? event.target.closest<HTMLElement>('button[data-billing]')?.dataset.billing : undefined
    if (billing) this.show(billing)
  }

  private show(billing: string): void {
    this.dataset.billing = billing
    for (const button of this.querySelectorAll<HTMLElement>('button[data-billing]')) button.setAttribute('aria-pressed', String(button.dataset.billing === billing))
  }
}

if (!customElements.get('micelio-pricing-toggle')) customElements.define('micelio-pricing-toggle', MicelioPricingToggle)
