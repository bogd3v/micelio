import type { BlockOptions } from '../block-options'
/**
 * A Strapi upload, as an image block, a slide or a file of a slider carries it.
 *
 * @public
 */
export interface StrapiMediaFile {
  id?: number
  documentId?: string
  /** A `/uploads/` path or an absolute URL; `getMediaUrl` makes a path absolute. */
  url: string
  /** The alt text of the upload; `null` when the editor left it empty. */
  alternativeText?: string | null
  /** The caption of the upload, used when the block has none of its own; `null` when empty. */
  caption?: string | null
  /** Pixels; `null` for a file that is not an image. */
  width?: number | null
  /** Pixels; `null` for a file that is not an image. */
  height?: number | null
}

/**
 * What an image is, for its credit line: a photo, an illustration, a diagram or a screenshot.
 *
 * @public
 */
export type StrapiImageCreditKind = 'photo' | 'illustration' | 'diagram' | 'screenshot'

/**
 * The licence of an image, as the CMS enumeration.
 *
 * @remarks
 * `cc0`, the Creative Commons licences and `unsplash` link to their licence page; the other values
 * link to `licenseUrl`, and `own-work` has no link.
 *
 * @public
 */
export type StrapiImageLicense
  = | 'own-work'
    | 'cc0'
    | 'public-domain'
    | 'cc-by-4.0'
    | 'cc-by-sa-4.0'
    | 'cc-by-nc-4.0'
    | 'unsplash'
    | 'permission'
    | 'other'

/**
 * The credit line of an image: who made it, where it comes from and under which licence.
 *
 * @public
 */
export interface StrapiImageCredit {
  id?: number
  kind: StrapiImageCreditKind
  author?: string | null
  authorUrl?: string | null
  source?: string | null
  sourceUrl?: string | null
  license: StrapiImageLicense
  /** Link to the licence text, for a licence without a fixed page. */
  licenseUrl?: string | null
  /** What was changed in the image, shown with the credit. */
  modifications?: string | null
}

/**
 * An image block of an article, `shared.media`.
 *
 * @public
 */
export interface StrapiMedia extends BlockOptions<'shared.media'> {
  id: number
  __component: 'shared.media'
  /** The stable id of this block instance, opaque and unique in its zone; `null` or absent in content stored before the CMS generated ids. Renderers key by it and fall back to the position. */
  blockId?: string | null
  /** `null` when no file is attached. */
  file: StrapiMediaFile | null
  /** The caption under the image; the file's own caption is the fallback. */
  caption?: string | null
  credit?: StrapiImageCredit | null
}

/**
 * One slide of a `StrapiSlider`, `shared.slide`.
 *
 * @public
 */
export interface StrapiSlide {
  id?: number
  /** The stable id of this slide, opaque and unique in its slider; `null` or absent in content stored before the CMS generated ids. */
  itemId?: string | null
  file: StrapiMediaFile
  caption?: string | null
  credit?: StrapiImageCredit | null
}

/**
 * A slider block of an article, `shared.slider`.
 *
 * @public
 */
export interface StrapiSlider extends BlockOptions<'shared.slider'> {
  id: number
  __component: 'shared.slider'
  /** The stable id of this block instance, opaque and unique in its zone; `null` or absent in content stored before the CMS generated ids. Renderers key by it and fall back to the position. */
  blockId?: string | null
  /** The slides, each with its own caption and credit. */
  items?: StrapiSlide[] | null
  /** Plain uploads, used when `items` is empty; their captions come from the files. */
  files?: StrapiMediaFile[] | null
}

/**
 * A gallery of an article or of the About page, `section.gallery` in the `blocks` zone.
 *
 * @remarks
 * The same component a page draws in its `sections`, with the shape `StrapiSlide` gives its `items`. A gallery stored before the CMS moved its content has `images` and no `items`; the renderer draws `items` and, when there are none, `images`.
 *
 * @public
 */
export interface StrapiGallery extends BlockOptions<'section.gallery'> {
  id: number
  __component: 'section.gallery'
  /** The stable id of this block instance, opaque and unique in its zone; `null` or absent in content stored before the CMS generated ids. */
  blockId?: string | null
  variant?: 'grid' | 'masonry' | 'slider' | null
  eyebrow?: string | null
  anchor?: string | null
  title?: string | null
  /** The pictures, each with its own caption and credit. */
  items?: StrapiSlide[] | null
  /** The plain uploads of the shape before `items`, drawn when `items` is empty; their captions come from the files. */
  images?: StrapiMediaFile[] | null
}
