import type { BlockOptions } from '../block-options'
import type { CalloutKind } from '../design'
/**
 * A text block of an article written in Markdown, `shared.rich-text`.
 *
 * @public
 */
export interface StrapiRichText {
  id: number
  __component: 'shared.rich-text'
  /** The stable id of this block instance, opaque and unique in its zone; `null` or absent in content stored before the CMS generated ids. Renderers key by it and fall back to the position. */
  blockId?: string | null
  /** The Markdown as the CMS stores it, before rendering. */
  body: string | null
  /** The sanitized HTML of `body`; set on the server. */
  html?: string
}

/**
 * A quote block of an article, `shared.quote`, rendered as inline Markdown.
 *
 * @public
 */
export interface StrapiQuote extends BlockOptions<'shared.quote'> {
  id: number
  __component: 'shared.quote'
  /** The stable id of this block instance, opaque and unique in its zone; `null` or absent in content stored before the CMS generated ids. Renderers key by it and fall back to the position. */
  blockId?: string | null
  /** The quoted text in Markdown, as the CMS stores it. */
  body: string | null
  /** The sanitized HTML of `body`, rendered inline; set on the server. */
  html?: string
  /** The attribution shown after the quote. */
  title?: string | null
}

/**
 * The languages a playground block names: `python`, `sql` or `javascript`.
 *
 * @public
 */
export type StrapiPlaygroundRuntime = 'python' | 'sql' | 'javascript'

/**
 * A block of code with its expected output, `shared.playground`.
 *
 * @public
 */
export interface StrapiPlayground extends BlockOptions<'shared.playground'> {
  id: number
  __component: 'shared.playground'
  /** The stable id of this block instance, opaque and unique in its zone; `null` or absent in content stored before the CMS generated ids. Renderers key by it and fall back to the position. */
  blockId?: string | null
  /** The language of `code`; the block can run only for the runtimes the frontend knows. */
  runtime: StrapiPlaygroundRuntime | string
  /** Plain text, not Markdown. */
  code: string
  /** The output the code is expected to print, shown with the block. */
  expectedOutput?: string | null
  /** Hidden code that runs before `code`; never rendered */
  setup?: string | null
  caption?: string | null
}

/**
 * A block of code with a file name, highlighted lines and a caption, `shared.code`.
 *
 * @remarks
 * Every field is optional and none has a default. The server highlights `code` and sends the result in `lines`; the client never highlights.
 *
 * @public
 */
export interface StrapiCode extends BlockOptions<'shared.code'> {
  id: number
  __component: 'shared.code'
  /** The stable id of this block instance, opaque and unique in its zone; `null` or absent in content stored before the CMS generated ids. Renderers key by it and fall back to the position. */
  blockId?: string | null
  /** Plain text, not Markdown. */
  code?: string | null
  /** The language of `code`, one of the languages the server's highlighter registers; with none, or one it does not register, the code is shown as it is. */
  language?: string | null
  /** The name of the file the code belongs to, shown above it. */
  filename?: string | null
  /** The numbers of the lines to mark, from 1; a number past the last line marks nothing. */
  highlight?: number[] | null
  caption?: string | null
  /** The sanitized HTML of each line of `code`, highlighted as `language`; set on the server. */
  lines?: string[]
}

/**
 * A column of a `table` block, `shared.table-column`.
 *
 * @public
 */
export interface StrapiTableColumn {
  id?: number
  /** The stable id of this item, opaque and unique in its block. */
  itemId?: string | null
  /** The text of the column's header cell; a column with none has an empty cell there. */
  label?: string | null
  /** How the cells of the column align; `start` when none is stored. */
  align?: 'start' | 'center' | null
}

/**
 * A row of a `table` block, `shared.table-row`.
 *
 * @public
 */
export interface StrapiTableRow {
  id?: number
  /** The stable id of this item, opaque and unique in its block. */
  itemId?: string | null
  /** Plain text, one string for each column, in the order of the columns. */
  cells?: string[] | null
}

/**
 * A table of data with a caption and header cells, `shared.table`.
 *
 * @remarks
 * Every field is optional and none has a default. A table with no column is not drawn.
 *
 * @public
 */
export interface StrapiTable extends BlockOptions<'shared.table'> {
  id: number
  __component: 'shared.table'
  /** The stable id of this block instance, opaque and unique in its zone; `null` or absent in content stored before the CMS generated ids. Renderers key by it and fall back to the position. */
  blockId?: string | null
  caption?: string | null
  columns?: StrapiTableColumn[] | null
  rows?: StrapiTableRow[] | null
  /** The first column is a header: the first cell of each row names its row. */
  headerColumn?: boolean | null
}

/**
 * One tab of a `tabs` block, `shared.tab`.
 *
 * @public
 */
export interface StrapiTab {
  id?: number
  /** The stable id of this item, opaque and unique in its block. */
  itemId?: string | null
  /** The name of the tab, and the heading of its panel without JavaScript. */
  label?: string | null
  /** The panel, in Markdown without headings. */
  body?: string | null
  /** The name of an icon of the catalogue, drawn before the label as decoration. */
  icon?: string | null
  /** The sanitized HTML of `body`; set on the server. */
  html?: string
}

/**
 * Panels of text behind a row of tabs, `shared.tabs`: the same procedure per platform, or the same code per language.
 *
 * @remarks
 * A tab with no label or no text is not drawn, and neither is a block with none left. Without JavaScript every panel shows, in order, under its label.
 *
 * @public
 */
export interface StrapiTabs extends BlockOptions<'shared.tabs'> {
  id: number
  __component: 'shared.tabs'
  /** The stable id of this block instance, opaque and unique in its zone; `null` or absent in content stored before the CMS generated ids. Renderers key by it and fall back to the position. */
  blockId?: string | null
  /** How the row of tabs looks; `tabs` when none is stored. */
  variant?: 'tabs' | 'pills' | null
  items?: StrapiTab[] | null
}

/**
 * A note, a tip or a warning that stands out from the text, `shared.callout`.
 *
 * @remarks
 * A callout with no text is not drawn.
 *
 * @public
 */
export interface StrapiCallout extends BlockOptions<'shared.callout'> {
  id: number
  __component: 'shared.callout'
  /** The stable id of this block instance, opaque and unique in its zone; `null` or absent in content stored before the CMS generated ids. Renderers key by it and fall back to the position. */
  blockId?: string | null
  /** What the callout is, shown as text; `note` when none is stored. */
  kind?: CalloutKind | null
  title?: string | null
  /** The text, in Markdown without headings. */
  body?: string | null
  /** The name of an icon of the catalogue, drawn before the kind as decoration; the server sets the core's for the kind when the editor chose none. */
  icon?: string | null
  /** The sanitized HTML of `body`; set on the server. */
  html?: string
}
