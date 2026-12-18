interface IndexablePage {
  /** The page marks content with `data-pagefind-body`. */
  body: boolean
  /** `<html lang>`, if any. */
  lang: string | undefined
}

const HTML_TAG = /<html\b[^>]*>/i
const LANG = /\slang\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i

/**
 * What Pagefind needs to know of a generated page. Without a `data-pagefind-body` anywhere Pagefind indexes whole pages
 * (header, menus, footer), so the build checks before it indexes.
 */
export function indexablePage(html: string): IndexablePage {
  const tag = HTML_TAG.exec(html)?.[0] ?? ''
  const match = LANG.exec(tag)
  return { body: /\sdata-pagefind-body[\s=>]/i.test(html), lang: (match?.[1] ?? match?.[2] ?? match?.[3])?.trim() || undefined }
}

function propertyOf(value: unknown, key: string): unknown {
  const found: unknown = Reflect.get(Object(value), key)
  return found
}

/** Pages per language from the parsed `pagefind-entry.json` of Pagefind; a count that is absent or not a number is 0. */
export function indexedPages(entry: unknown): Record<string, number> {
  const languages = propertyOf(entry, 'languages')
  return Object.fromEntries(Object.entries(typeof languages === 'object' && languages !== null ? languages : {}).map(([language, indexed]: [string, unknown]) => {
    const count = propertyOf(indexed, 'page_count')
    return [language, typeof count === 'number' ? count : 0]
  }))
}
