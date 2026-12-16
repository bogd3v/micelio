// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

beforeAll(async () => {
  await import('../app/islands/lightbox')
})

function gallery(): HTMLElement {
  document.body.innerHTML = `
    <micelio-lightbox data-label="Image viewer" data-close="Close" data-prev="Previous image" data-next="Next image" data-count="Image {n} of {total}">
      <ul>
        <li><a id="a" href="/uploads/a.png" data-lightbox data-caption="First" data-credit="Photo Ana"><img src="/a.webp" alt="Alt A"></a></li>
        <li><a id="b" href="/uploads/b.png" data-lightbox><img src="/b.webp" alt="Alt B"></a></li>
        <li><a id="c" href="/uploads/c.png" data-lightbox data-caption="Third"><img src="/c.webp" alt="Alt C"></a></li>
        <li><a id="x" href="/other">Not a picture</a></li>
      </ul>
    </micelio-lightbox>`
  return document.querySelector('micelio-lightbox')!
}

function click(target: Element, init: MouseEventInit = {}): MouseEvent {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init })
  target.dispatchEvent(event)
  return event
}

function dialog(host: HTMLElement): HTMLDialogElement | null {
  return host.shadowRoot!.querySelector('dialog')
}

describe('<micelio-lightbox>', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('marks itself ready and builds nothing until a picture is clicked', () => {
    const host = gallery()
    expect(host.getAttribute('data-state')).toBe('ready')
    expect(dialog(host)).toBeNull()
  })

  it('opens the clicked picture in a modal dialog with its caption, credit and place, taking over the link', () => {
    const host = gallery()
    const event = click(host.querySelector('#b img')!)
    expect(event.defaultPrevented).toBe(true)
    const open = dialog(host)!
    expect(open.open).toBe(true)
    expect(open.getAttribute('aria-label')).toBe('Image viewer')
    expect(open.querySelector('img')!.getAttribute('src')).toMatch(/\/uploads\/b\.png$/)
    expect(open.querySelector('img')!.alt).toBe('Alt B')
    expect(open.querySelector('nav')!.textContent).toContain('Image 2 of 3')
  })

  it('leaves the link alone for a click with a modifier, another button, or a link that is not a picture', () => {
    const host = gallery()
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      expect(click(host.querySelector('#a')!, init).defaultPrevented, JSON.stringify(init)).toBe(false)
    }
    expect(click(host.querySelector('#x')!).defaultPrevented).toBe(false)
    expect(dialog(host)).toBeNull()
  })

  it('goes to the next and the previous picture, stops at the ends and shows the text of each', () => {
    const host = gallery()
    click(host.querySelector('#a')!)
    const open = dialog(host)!
    const [prev, next] = [...open.querySelectorAll('button')] as HTMLButtonElement[]
    expect(prev!.getAttribute('aria-label')).toBe('Previous image')
    expect(prev!.hidden).toBe(true)
    expect(open.querySelector('figcaption')!.textContent).toBe('FirstPhoto Ana')
    next!.click()
    expect(open.querySelector('img')!.alt).toBe('Alt B')
    expect(open.querySelector('figcaption')!.textContent).toBe('')
    next!.click()
    expect(next!.hidden).toBe(true)
    expect(open.querySelector('figcaption')!.textContent).toBe('Third')
    open.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    expect(open.querySelector('img')!.alt).toBe('Alt B')
    open.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(open.querySelector('img')!.alt).toBe('Alt C')
    prev!.click()
    expect(open.querySelector('nav')!.textContent).toContain('Image 2 of 3')
  })

  it('closes with its button and on a click of the backdrop, and opens again with the same dialog', () => {
    const host = gallery()
    click(host.querySelector('#a')!)
    const open = dialog(host)!
    const close = open.querySelector('button[aria-label="Close"]') as HTMLButtonElement
    close.click()
    expect(open.open).toBe(false)
    click(host.querySelector('#c')!)
    expect(dialog(host)).toBe(open)
    expect(open.open).toBe(true)
    click(open)
    expect(open.open).toBe(false)
  })

  it('shows no controls for a gallery of one picture, and builds nothing when it leaves the page', () => {
    document.body.innerHTML = '<micelio-lightbox><a id="only" href="/uploads/o.png" data-lightbox><img src="/o.webp" alt="Only"></a></micelio-lightbox>'
    const host = document.querySelector('micelio-lightbox') as HTMLElement
    click(host.querySelector('#only')!)
    const open = dialog(host)!
    const [prev, next] = [...open.querySelectorAll('button')] as HTMLButtonElement[]
    expect([prev!.hidden, next!.hidden]).toEqual([true, true])
    host.remove()
    expect(open.isConnected).toBe(false)
    expect(host.hasAttribute('data-state')).toBe(false)
  })

  it('does nothing on a click whose target is not an element', () => {
    const host = gallery()
    const text = document.createTextNode('text')
    host.querySelector('#a')!.append(text)
    let outcome: unknown
    const onClick = (host as unknown as { onClick: (event: MouseEvent) => void }).onClick
    const event = new MouseEvent('click', { cancelable: true, button: 0 })
    Object.defineProperty(event, 'target', { value: text })
    try {
      outcome = onClick(event)
    } catch (error) {
      outcome = error
    }
    expect(outcome).toBeUndefined()
    expect(event.defaultPrevented).toBe(false)
    expect(dialog(host)).toBeNull()
  })

  it('keeps its keys and swipes to itself, so a carousel around it does not move', () => {
    const host = gallery()
    const reached: string[] = []
    for (const type of ['keydown', 'touchstart', 'touchmove', 'touchend']) host.addEventListener(type, () => reached.push(type))
    click(host.querySelector('#a')!)
    const open = dialog(host)!
    open.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }))
    for (const type of ['touchstart', 'touchmove', 'touchend']) open.dispatchEvent(new Event(type, { bubbles: true, composed: true }))
    expect(open.querySelector('img')!.alt).toBe('Alt B')
    expect(reached).toEqual([])
  })
})
