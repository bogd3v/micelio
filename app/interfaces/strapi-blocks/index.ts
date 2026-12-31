import type { StrapiGallery, StrapiMedia, StrapiSlider } from './media'
import type {
  StrapiContact,
  StrapiOpenSource,
  StrapiPrinciples,
  StrapiProfile,
  StrapiProjects,
  StrapiStatement,
  StrapiTopics,
} from './sections'
import type { StrapiCallout, StrapiCode, StrapiPlayground, StrapiQuote, StrapiRichText, StrapiTable, StrapiTabs } from './text'

export * from './media'
export * from './sections'
export * from './text'

/**
 * Any block of a Strapi dynamic zone, discriminated by `__component`.
 *
 * @public
 */
export type StrapiBlock
  = | StrapiRichText
    | StrapiQuote
    | StrapiMedia
    | StrapiPlayground
    | StrapiCode
    | StrapiTable
    | StrapiTabs
    | StrapiCallout
    | StrapiSlider
    | StrapiGallery
    | StrapiProfile
    | StrapiStatement
    | StrapiTopics
    | StrapiProjects
    | StrapiPrinciples
    | StrapiOpenSource
    | StrapiContact
