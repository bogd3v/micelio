import type { GallerySection, PageMedia } from './page'
import type { StrapiGallery, StrapiImageCredit, StrapiSlider } from './strapi-blocks'

/**
 * The variants a gallery draws.
 *
 * @public
 */
export type GalleryVariant = GallerySection['variant']

/**
 * Any block the gallery renderer draws: a page's `section.gallery`, the same component in an article or the About page, and a `shared.slider`.
 *
 * @public
 */
export type GalleryBlock = GallerySection | StrapiGallery | StrapiSlider

/**
 * One picture of a gallery, ready to draw: the file, its caption trimmed and its credit.
 *
 * @public
 */
export interface GallerySlide {
  media: PageMedia
  caption: string
  credit: StrapiImageCredit | null
  /** The stable id of the picture within its gallery, when the CMS gave one; the carousel keys its slides by it. */
  key: string | null
}

/**
 * What the renderer draws: the variant and the pictures.
 *
 * @public
 */
export interface GalleryView {
  variant: GalleryVariant
  slides: GallerySlide[]
}

/**
 * Translates a key of the locale files; `named` fills its `{name}` placeholders.
 *
 * @public
 */
export type Translate = (key: string, named?: Record<string, string>) => string
