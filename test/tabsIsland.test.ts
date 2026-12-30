// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest'

beforeAll(async () => {
  await import('../app/islands/tabs')
})

// Built whole and then connected, as the page has it: happy-dom connects an element of `innerHTML` before it has its children
function block(): HTMLElement {
  const host = document.createElement('micelio-tabs')
  host.dataset.label = 'Sections'
  host.innerHTML = ['Linux', 'macOS', 'Windows'].map(label => `<div class="myc-panels-item"><h2 class="myc-panels-label"><svg aria-hidden="true"></svg>${label}</h2><p>On ${label}</p></div>`).join('')
  document.body.replaceChildren(host)
  return host
}

const tabsOf = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('[role="tab"]')]
const selected = (host: HTMLElement) => tabsOf(host).map(tab => [tab.getAttribute('aria-selected'), tab.tabIndex])
const shown = (host: HTMLElement) => [...host.querySelectorAll('.myc-panels-item')].map(panel => panel.hasAttribute('data-selected'))

function press(host: HTMLElement, key: string, init: KeyboardEventInit = {}): boolean {
  const from = tabsOf(host).find(tab => tab.tabIndex === 0)!
  return from.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
}

describe('<micelio-tabs>', () => {
  it('builds a named tablist from the headings, each tab naming its panel, and shows the first one', () => {
    const host = block()
    expect(host.dataset.state).toBe('ready')
    expect(host.firstElementChild?.getAttribute('role')).toBe('tablist')
    expect(host.firstElementChild?.getAttribute('aria-label')).toBe('Sections')
    expect(tabsOf(host).map(tab => [tab.textContent, tab.querySelectorAll('svg').length])).toEqual([['Linux', 1], ['macOS', 1], ['Windows', 1]])
    const panels = [...host.querySelectorAll('[role="tabpanel"]')]
    expect(panels.map(panel => panel.getAttribute('aria-labelledby'))).toEqual(tabsOf(host).map(tab => tab.id))
    expect(tabsOf(host).map(tab => tab.getAttribute('aria-controls'))).toEqual(panels.map(panel => panel.id))
    expect(selected(host)).toEqual([['true', 0], ['false', -1], ['false', -1]])
    expect(shown(host)).toEqual([true, false, false])
  })

  it('selects the clicked tab, also through what is inside it, and ignores a click beside the tabs', () => {
    const host = block()
    tabsOf(host)[1]!.querySelector('svg')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(shown(host)).toEqual([false, true, false])
    host.querySelector<HTMLElement>('[role="tablist"]')!.click()
    expect(shown(host)).toEqual([false, true, false])
  })

  it('moves with the arrows, around the ends, and with Home and End', () => {
    const host = block()
    for (const [key, index] of [['ArrowRight', 1], ['End', 2], ['ArrowRight', 0], ['ArrowLeft', 2], ['Home', 0]] as const) {
      expect(press(host, key), key).toBe(false)
      expect(shown(host).indexOf(true), key).toBe(index)
      expect(document.activeElement, key).toBe(tabsOf(host)[index])
    }
  })

  it('leaves other keys, and an arrow with a modifier, to the browser', () => {
    const host = block()
    expect(press(host, 'ArrowDown')).toBe(true)
    expect(press(host, 'ArrowRight', { altKey: true })).toBe(true)
    expect(shown(host)).toEqual([true, false, false])
  })

  it('has one row of tabs after it moves in the page', () => {
    const host = block()
    document.body.append(document.createElement('hr'), host)
    expect(host.querySelectorAll('[role="tablist"]')).toHaveLength(1)
    expect(tabsOf(host)).toHaveLength(3)
  })
})
