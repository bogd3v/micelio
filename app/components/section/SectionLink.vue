<script setup lang="ts">
import { MycButton, NuxtLink } from '#components'
import type { ButtonVariant, PageLink } from '~/interfaces'
import type { IconStyle } from '~/interfaces/icons'
import { resolveSectionLink } from '~/helpers/links'

const props = defineProps<{
  link?: PageLink | null
  /** A button variant renders a MycButton; without it, a plain link */
  variant?: ButtonVariant
  /** An arrow after the label, unless the link's icon takes that place or stands alone */
  arrow?: boolean
  /** The `iconStyle` of the section the link is in: the drawing of the link's icon, outline when absent */
  iconStyle?: IconStyle
}>()

const { getLocalePrefix, localizePath } = useLocaleUtils()

// A download names a file, which has no copy per locale: its path stays as written
const target = computed(() => props.link ? resolveSectionLink(props.link.url, getLocalePrefix(), props.link.download ? path => path : localizePath) : null)
const rel = computed<string | undefined>(() => {
  if (props.link?.external) return 'noopener noreferrer'
  // Another site gets noopener; mailto: and site paths need none
  return target.value?.external && !target.value.href.toLowerCase().startsWith('mailto:') ? 'noopener' : undefined
})
const iconPosition = computed(() => props.link?.icon ? props.link.iconPosition ?? 'start' : undefined)
// The router would take the click on a site path and look for a page: `external` leaves it to the browser. `true` would be written as the file name "true"
const download = computed(() => props.link?.download ? { download: '', external: true } : {})
const button = computed(() => props.variant ? { variant: props.variant, arrow: props.arrow && iconPosition.value !== 'end' && iconPosition.value !== 'only' } : {})
</script>

<template>
  <component :is="variant ? MycButton : NuxtLink" v-if="link && target" :href="target.href" :rel="rel" v-bind="{ ...button, ...download }">
    <template v-if="!link.icon">{{ link.label }}</template>
    <MycIcon v-else-if="iconPosition === 'only'" :name="link.icon" :icon-style="iconStyle ?? 'outline'" :label="link.label" />
    <template v-else-if="iconPosition === 'end'">{{ link.label }} <MycIcon :name="link.icon" :icon-style="iconStyle ?? 'outline'" /></template>
    <template v-else><MycIcon :name="link.icon" :icon-style="iconStyle ?? 'outline'" /> {{ link.label }}</template>
  </component>
</template>
