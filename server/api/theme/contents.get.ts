import type { ThemeContents } from '~/interfaces/theme'
import { themeContentsQuerySchema } from '../../schemas/query'

// The page "What it ships" of the CMS reads this from its server (bogd3v/micelio-plugin-core#293). Answered from memory, like the catalogue: nothing calls the CMS or the registry.
export default defineEventHandler((event): ThemeContents => {
  const { id, version } = validQuery(event, themeContentsQuerySchema)
  const contents = themeContents(id, version)
  if (!contents) throw problem('notFound')
  setHeader(event, 'Cache-Control', 'public, s-maxage=60')
  return contents
})
