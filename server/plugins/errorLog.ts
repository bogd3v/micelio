import { isError } from 'h3'
import { fieldOf } from '../../modules/theme/fields'
import { unexpectedErrorCause } from '../lib/log'
import { withoutUndefined } from '~/helpers/site'

/** Tags Nitro puts on an error that crashed the process instead of a request. */
const CRASH_TAGS = ['uncaughtException', 'unhandledRejection']

/**
 * Writes a structured line for every error nobody handled: a bug in a request, an error raised outside one (a hook, a rejected promise) or a crash.
 *
 * @remarks
 * Nitro reports these on its own as free text (ASVS V16.3.4). An error that is an H3 error and not marked `unhandled` or `fatal` was thrown on purpose by the code that handled it, which logged it already. A `fatal` H3 error with a `statusCode` below 500 is the same refusal: a page throws `createError({ statusCode: 404, fatal: true })` to make Nuxt render its error page, and `fatal` there says how to render, not that there is a bug, so nothing is written for a page that does not exist or that the CMS refused. A `fatal` error of 500 or above, one without a `statusCode`, an `unhandled` one and a crash are still logged.
 */
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('error', (error, context) => {
    const unhandled = fieldOf(error, 'unhandled')
    const fatal = fieldOf(error, 'fatal')
    // Nitro puts `tags` on the context of this hook and does not type them
    const tags = fieldOf(context, 'tags')
    const crashed = Array.isArray(tags) && tags.some((tag: unknown) => typeof tag === 'string' && CRASH_TAGS.includes(tag))
    if (!unhandled && !crashed && isError(error)) {
      if (!fatal) return
      // A deliberate refusal that asks Nuxt for its error page (a page's 404) is not a bug
      if (typeof error.statusCode === 'number' && error.statusCode < 500) return
    }
    // The cause is the error's name and code: its message can hold a URL or a value the visitor sent
    logError('server.unhandled', 'An unexpected error was not handled', withoutUndefined({ event: context?.event, cause: unexpectedErrorCause(fieldOf(error, 'cause') ?? error) }))
  })
})
