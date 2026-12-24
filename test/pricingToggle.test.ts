// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest'

beforeAll(async () => {
  await import('../app/islands/pricing-toggle')
})

// Built whole and then connected, as the page has it: happy-dom connects an element of `innerHTML` before it has its children
function plans(): HTMLElement {
  const host = document.createElement('micelio-pricing-toggle')
  host.innerHTML = `
    <div role="group" aria-label="Billing period">
      <button type="button" data-billing="month">Monthly</button>
      <button type="button" data-billing="year"><span>Yearly</span></button>
    </div>
    <a href="#plan">Choose</a>`
  document.body.replaceChildren(host)
  return host
}

const pressed = (host: HTMLElement) => [...host.querySelectorAll('button')].map(button => button.getAttribute('aria-pressed'))

describe('<micelio-pricing-toggle>', () => {
  it('says it is ready, which shows its buttons, and starts on the monthly price', () => {
    const host = plans()
    expect(host.dataset).toMatchObject({ state: 'ready', billing: 'month' })
    expect(pressed(host)).toEqual(['true', 'false'])
  })

  it('switches to the pressed period, and ignores a click elsewhere', () => {
    const host = plans()
    host.querySelector('span')!.click()
    expect(host.dataset.billing).toBe('year')
    expect(pressed(host)).toEqual(['false', 'true'])
    host.querySelector('a')!.click()
    expect(host.dataset.billing).toBe('year')
  })
})
