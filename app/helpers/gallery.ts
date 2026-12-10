import type { GalleryBlock, GalleryItem, GallerySlide, GalleryVariant, GalleryView, PageMedia, StrapiImageCredit, StrapiMediaFile, StrapiSlide, Translate } from '../interfaces'
import { creditParts, slidesOf } from './figures'

function pageMedia(file: StrapiMediaFile | PageMedia): PageMedia {
  const media: PageMedia = { url: file.url }
  if (file.alternativeText) media.alternativeText = file.alternativeText
  if (file.width) media.width = file.width
  if (file.height) media.height = file.height
  if ('mime' in file && file.mime) media.mime = file.mime
  return media
}

function slide(file: StrapiMediaFile | PageMedia, caption: string | null | undefined, credit: StrapiImageCredit | null | undefined, key?: string | null): GallerySlide {
  return { media: pageMedia(file), caption: caption?.trim() ?? '', credit: credit ?? null, key: key ?? null }
}

/**
 * The variant and the pictures of a gallery, whichever shape and zone stored it.
 *
 * @remarks
 * A `shared.slider` is a gallery of variant `slider`, with its `items` or, when it has none, its `files`. A `section.gallery` draws its `items` that have a file and, when it has none, its `images`, which is what the CMS stored before it moved the content to `items` (the plain files keep the caption of the library). A gallery that stored no variant is a grid.
 */
export function galleryOf(block: GalleryBlock): GalleryView {
  if (block.__component === 'shared.slider') {
    return { variant: 'slider', slides: slidesOf(block).map(item => slide(item.file, item.caption, item.credit, item.itemId)) }
  }
  const variant: GalleryVariant = block.variant ?? 'grid'
  const items: ReadonlyArray<GalleryItem | StrapiSlide> = block.items ?? []
  const withFile = items.filter(item => Boolean(item.file))
  if (withFile.length) return { variant, slides: withFile.map(item => slide(item.file, item.caption, item.credit, 'itemId' in item ? item.itemId : null)) }
  const images: ReadonlyArray<StrapiMediaFile | PageMedia> = block.images ?? []
  return { variant, slides: images.map(file => slide(file, 'caption' in file ? file.caption : undefined, null)) }
}

/**
 * The credit of a picture as one line of plain text, for the lightbox, which has no markup of the page: its kind, then author, source, license and modifications, as `MycFigureCredit` draws them.
 *
 * @param language - The language of the license link, as in `creditParts`.
 */
export function creditLine(credit: StrapiImageCredit, language: string, t: Translate): string {
  const parts = creditParts(credit, language).map(part => part.labelKey ? t(`myc.figure.license.${part.labelKey}`) : part.text ?? '')
  return `${t(`myc.figure.kind.${credit.kind}`)} ${parts.join(' · ')}`
}

/**
 * The attributes of `<micelio-lightbox>` that carry its labels: the island has no translations of its own.
 *
 * @remarks
 * `{n}` and `{total}` stay in the text of `data-count`, which the island fills with the number of the picture and of the gallery.
 */
export function lightboxLabels(t: Translate): Record<string, string> {
  return {
    'data-label': t('myc.lightbox.label'),
    'data-close': t('myc.lightbox.close'),
    'data-prev': t('myc.lightbox.prev'),
    'data-next': t('myc.lightbox.next'),
    'data-count': t('myc.lightbox.count', { n: '{n}', total: '{total}' }),
  }
}
