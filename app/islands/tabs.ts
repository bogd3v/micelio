// <micelio-tabs>: turns the panels it holds into tabs (ADR 0018, section 6). The server markup has every panel under its label as a heading, which
// is what stays on any failure and without JavaScript. The loader (`loader.ts`) imports this file when the panels near the viewport, after load
// and idle, once the page has hydrated.
// It adds the row of tabs, each with a copy of the content of its panel's heading, and attributes on itself and on the panels; tabs.css hides the headings
// and the panels without `data-selected` while `data-state` is `ready`, on screen and not on paper. The keys are those of the tabs pattern of the ARIA Authoring Practices Guide: the arrows move and select, Home and End go to the ends.
// It does not import `lib/features`, `lib/trigger` or `lib/hydrated`, which the loader shares.

let count = 0

class MicelioTabs extends HTMLElement {
  connectedCallback(): void {
    // Connected again after a move: the row is built anew
    this.querySelector(':scope > .myc-panels-list')?.remove()
    const panels = [...this.querySelectorAll<HTMLElement>(':scope > .myc-panels-item')]
    const list = document.createElement('div')
    list.className = 'myc-panels-list'
    list.setAttribute('role', 'tablist')
    list.setAttribute('aria-label', this.dataset.label ?? '')
    const tabs = panels.map((panel) => {
      const tab = document.createElement('button')
      tab.type = 'button'
      tab.className = 'myc-panels-tab'
      tab.id = `myc-panels-tab-${++count}`
      tab.setAttribute('role', 'tab')
      tab.append(...Array.from(panel.querySelector('.myc-panels-label')?.childNodes ?? [], node => node.cloneNode(true)))
      panel.id = `${tab.id}-panel`
      panel.tabIndex = 0
      panel.setAttribute('role', 'tabpanel')
      panel.setAttribute('aria-labelledby', tab.id)
      tab.setAttribute('aria-controls', panel.id)
      return tab
    })

    function select(index: number): void {
      tabs.forEach((tab, at) => {
        tab.setAttribute('aria-selected', String(at === index))
        tab.tabIndex = at === index ? 0 : -1
        panels[at]!.toggleAttribute('data-selected', at === index)
      })
    }

    function tabOf(event: Event): number {
      return tabs.findIndex(tab => event.target instanceof Node && tab.contains(event.target))
    }

    list.addEventListener('click', (event) => {
      const index = tabOf(event)
      if (index >= 0) select(index)
    })
    list.addEventListener('keydown', (event) => {
      const index = tabOf(event)
      const targets: Partial<Record<string, number>> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }
      const target = targets[event.key]
      // With a modifier the arrows are the browser's: Alt and an arrow go through the history
      if (index < 0 || target === undefined || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      event.preventDefault()
      const next = (target + tabs.length) % tabs.length
      select(next)
      tabs[next]!.focus()
    })
    list.append(...tabs)
    select(0)
    this.prepend(list)
    this.setAttribute('data-state', 'ready')
  }
}

if (!customElements.get('micelio-tabs')) customElements.define('micelio-tabs', MicelioTabs)
