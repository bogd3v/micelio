import { readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { defineNuxtModule } from 'nuxt/kit'
import { compileMessages } from './theme/install/messages'
import type { Messages } from './theme/install/messages'
import { entriesOf } from './theme/fields'

interface ResolveContext {
  resolve: (source: string, importer?: string, options?: { skipSelf: boolean }) => Promise<{ id: string } | null>
}

interface MessagesPlugin {
  name: string
  resolveId: (this: ResolveContext, source: string, importer?: string) => Promise<string | null>
  load: (id: string) => string | null
}

// How @nuxtjs/i18n imports locale files; other imports of them keep the raw JSON
const I18N_IMPORT_PREFIX = '#nuxt-i18n/'
const VIRTUAL_PREFIX = '\0micelio-messages:'

/** True for a .json file inside one of the directories (not inside a sibling like `themes-foo/`). */
export function isMessageFile(path: string, dirs: string[]): boolean {
  return path.endsWith('.json') && dirs.some(dir => path.startsWith(dir + sep))
}

/**
 * A parsed locale file as the messages `compileMessages` takes: strings stay, and anything else is read as a group of messages.
 *
 * @param value - The parsed file, or one of its groups.
 * @param file - The locale file, as an error names it.
 * @param path - Dotted prefix of the keys of `value`, empty at the top of the file; it only names the key in an error.
 * @throws `Error` for a `null`, which holds no messages.
 */
export function messagesOf(value: unknown, file: string, path = ''): Messages {
  if (value === null || value === undefined) throw new Error(`i18n messages of ${file}: ${path ? `"${path.slice(0, -1)}"` : 'the file'} is null`)
  return Object.fromEntries(entriesOf(value).map(([key, message]) => [key, typeof message === 'string' ? message : messagesOf(message, file, `${path}${key}.`)]))
}

/**
 * Nitro imports the locale files as raw JSON and serves them to the client, which then needs
 * the message compiler. This hands `@nuxtjs/i18n` the compiled AST instead (docs/performance.md).
 */
export default defineNuxtModule({
  meta: { name: 'precompile-messages' },
  setup(_options, nuxt): void {
    // The core locales and the /_theme messages (modules/theme/specimen/setup.ts); a theme's messages are compiled when it is installed
    const messageDirs = [
      resolve(nuxt.options.rootDir, 'i18n/locales'),
      resolve(nuxt.options.rootDir, 'modules/theme/specimen/locales'),
    ]
    const plugin: MessagesPlugin = {
      name: 'micelio:precompile-messages',
      async resolveId(this: ResolveContext, source: string, importer?: string): Promise<string | null> {
        if (!source.startsWith(I18N_IMPORT_PREFIX)) return null
        const resolved = await this.resolve(source, importer, { skipSelf: true })
        const path = resolved?.id.split('?')[0]
        return path && isMessageFile(path, messageDirs) ? `${VIRTUAL_PREFIX}${path}` : null
      },
      load(id: string): string | null {
        if (!id.startsWith(VIRTUAL_PREFIX)) return null
        const file = id.slice(VIRTUAL_PREFIX.length)
        const messages = messagesOf(JSON.parse(readFileSync(file, 'utf8')), file)
        return `export default ${JSON.stringify(compileMessages(messages))}`
      },
    }

    nuxt.hook('nitro:config', (config): void => {
      config.rollupConfig ??= {}
      config.rollupConfig.plugins = [plugin, ...[config.rollupConfig.plugins ?? []].flat()]
    })
  },
})
