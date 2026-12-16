import type { Locale } from '~/interfaces'
import { localizedPath } from '~/helpers/locale'

export default defineNuxtRouteMiddleware(async (to) => {
  const user = await useAuth().ensure()
  if (user) return
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- i18n's locale is one of the codes nuxt.config.ts configures, the values of `Locale`. TODO(#1161): drop this once `Locale` is a union
  const locale = useNuxtApp().$i18n.locale.value as Locale
  return navigateTo({ path: localizedPath('/account/sign-in', locale), query: { redirect: to.fullPath } })
})
