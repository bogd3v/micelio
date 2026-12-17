import { Locale } from '~/interfaces/locale'

const COMMENT_LOCALES: ReadonlySet<unknown> = new Set(Object.values(Locale))

function isCommentLocale(value: unknown): value is Locale {
  return COMMENT_LOCALES.has(value)
}

/**
 * The locale of a comment request body: undefined when it is absent or empty, otherwise the supported `Locale`.
 *
 * @throws
 * A 400 error with the message `Unsupported locale` for any other value.
 */
export function commentLocale(value: unknown): Locale | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (isCommentLocale(value)) return value
  throw problem('invalidRequest', { message: 'Unsupported locale' })
}
