// <micelio-lightbox>: opens a gallery's picture in a modal dialog when its thumbnail is clicked (ADR 0018, section 6). The server markup holds
// every picture as a link to its file, which is what stays on any failure, with a modified click, and without JavaScript. The loader (`loader.ts`)
// imports this file when a gallery nears the viewport, after load and idle; it never starts anything by itself, and the dialog has no
// animation, so it honours reduced motion. The dialog lives in a shadow root and is made on the first click.
// It does not import `lib/features`, `lib/trigger` or `lib/hydrated`, which the loader shares: an element created by a client-side navigation upgrades by itself.

const STYLE = `
:host { display: block; min-width: 0; }
dialog { box-sizing: border-box; width: min(96vw, 80rem); max-width: none; max-height: 96vh; padding: 0; border: 0; border-radius: var(--radius-card, 0.5rem); background: var(--surface, #fff); color: var(--ink, #111); }
dialog::backdrop { background: rgb(0 0 0 / 0.85); }
figure { display: grid; gap: 0.75rem; margin: 0; padding: 1rem; justify-items: center; }
img { display: block; max-width: 100%; max-height: 75vh; object-fit: contain; }
figcaption { display: grid; gap: 0.25rem; max-width: 60ch; font-size: 0.875rem; text-align: center; }
figcaption:empty { display: none; }
nav { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0 1rem 1rem; }
button { min-width: 2.75rem; min-height: 2.75rem; border: 1px solid var(--line-strong, currentcolor); border-radius: var(--radius-control, 0.375rem); background: transparent; color: inherit; font: inherit; cursor: pointer; }
button:focus-visible { outline: 2px solid var(--focus, currentcolor); outline-offset: 2px; }
[hidden] { display: none; }
`

/** What the page writes on a picture's link for the dialog: its caption and its credit, as plain text. */
interface Picture {
  href: string
  alt: string
  caption: string
  credit: string
}

function pictureOf(link: HTMLAnchorElement): Picture {
  return {
    href: link.href,
    alt: link.querySelector('img')?.alt ?? '',
    caption: link.dataset.caption ?? '',
    credit: link.dataset.credit ?? '',
  }
}

function button(label: string, text: string): HTMLButtonElement {
  const element = document.createElement('button')
  element.type = 'button'
  element.setAttribute('aria-label', label)
  element.textContent = text
  return element
}

class MicelioLightbox extends HTMLElement {
  private dialog: HTMLDialogElement | undefined
  private pictures: Picture[] = []
  private index = 0
  private view: { image: HTMLImageElement, caption: HTMLElement, credit: HTMLElement, count: HTMLElement, prev: HTMLButtonElement, next: HTMLButtonElement } | undefined

  constructor() {
    super()
    const root = this.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent = STYLE
    root.append(style, document.createElement('slot'))
  }

  connectedCallback(): void {
    this.addEventListener('click', this.onClick)
    this.setAttribute('data-state', 'ready')
  }

  disconnectedCallback(): void {
    this.removeEventListener('click', this.onClick)
    this.dialog?.close()
    this.dialog?.remove()
    this.dialog = undefined
    this.view = undefined
    this.removeAttribute('data-state')
  }

  // A plain click on a picture's link opens it; a click with a modifier, or any other button, keeps the link's own behaviour
  private readonly onClick = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (!(event.target instanceof Element)) return
    const link = event.target.closest<HTMLAnchorElement>('a[data-lightbox]')
    if (!link || !this.contains(link)) return
    const links = [...this.querySelectorAll<HTMLAnchorElement>('a[data-lightbox]')]
    event.preventDefault()
    this.pictures = links.map(pictureOf)
    this.show(Math.max(0, links.indexOf(link)))
  }

  private build(): HTMLDialogElement {
    const dialog = document.createElement('dialog')
    dialog.setAttribute('aria-label', this.dataset.label ?? '')
    const image = document.createElement('img')
    const caption = document.createElement('span')
    const credit = document.createElement('span')
    const figcaption = document.createElement('figcaption')
    figcaption.append(caption, credit)
    const figure = document.createElement('figure')
    figure.append(image, figcaption)
    const prev = button(this.dataset.prev ?? '', '‹')
    const next = button(this.dataset.next ?? '', '›')
    const close = button(this.dataset.close ?? '', '×')
    const count = document.createElement('span')
    count.setAttribute('aria-live', 'polite')
    const nav = document.createElement('nav')
    nav.append(prev, count, next, close)
    prev.addEventListener('click', () => this.show(this.index - 1))
    next.addEventListener('click', () => this.show(this.index + 1))
    close.addEventListener('click', () => dialog.close())
    // A click on the backdrop is a click on the dialog itself
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close()
    })
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') this.show(this.index - 1)
      else if (event.key === 'ArrowRight') this.show(this.index + 1)
    })
    // The dialog sits inside what holds the pictures, a carousel for one: its keys and swipes are the dialog's alone and must not move what is behind it
    for (const type of ['keydown', 'touchstart', 'touchmove', 'touchend']) dialog.addEventListener(type, event => event.stopPropagation())
    dialog.append(figure, nav)
    this.shadowRoot?.append(dialog)
    this.view = { image, caption, credit, count, prev, next }
    return dialog
  }

  // Shows the picture at `index` (the ends stop) and opens the dialog when it is not open
  private show(index: number): void {
    const picture = this.pictures[index]
    if (!picture) return
    this.dialog ??= this.build()
    const view = this.view!
    this.index = index
    view.image.src = picture.href
    view.image.alt = picture.alt
    view.caption.textContent = picture.caption
    view.credit.textContent = picture.credit
    const many = this.pictures.length > 1
    view.prev.hidden = !many || index === 0
    view.next.hidden = !many || index === this.pictures.length - 1
    view.count.hidden = !many
    view.count.textContent = (this.dataset.count ?? '').replace('{n}', String(index + 1)).replace('{total}', String(this.pictures.length))
    if (!this.dialog.open) this.dialog.showModal()
  }
}

if (!customElements.get('micelio-lightbox')) customElements.define('micelio-lightbox', MicelioLightbox)
