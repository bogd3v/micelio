<script setup lang="ts">
import type { PageSection, PageSectionKind } from '~/interfaces'
import SectionRenderer from '~/components/section/SectionRenderer.vue'
import { TRUSTED_MEDIA_PREFIX } from '~/constants/media'
import { withoutUndefined } from '~/helpers/site'
import { PAGE_SECTIONS } from '../fixtures'

// One group per section kind: every variant goes through the real SectionRenderer
const props = defineProps<{ kind: PageSectionKind }>()

// The specimen's own images: the only provider of a trusted media prefix (app/helpers/trustedMedia.ts)
provide(TRUSTED_MEDIA_PREFIX, '/_theme/media/')

const { t } = useI18n()
const newsletter = useModule('newsletter')

// The gallery takes its links and its slider's pictures from getMediaUrl(), which puts the CMS origin before a path. The specimen's files
// are the site's own, so a gallery gets them as absolute URLs of the page's origin. A copy: every request shares the fixtures
const { origin } = useRequestURL()
function withOwnOrigin(section: PageSection): PageSection {
  if (section.__component !== 'section.gallery') return section
  return withoutUndefined({ ...section, items: section.items?.map(item => ({ ...item, file: { ...item.file, url: `${origin}${item.file.url}` } })) })
}

const entries = computed<typeof PAGE_SECTIONS>(() => PAGE_SECTIONS
  .filter(entry => entry.kind === props.kind)
  .map(entry => ({ ...entry, section: withOwnOrigin(entry.section) })))
const unavailable = computed<boolean>(() => props.kind === 'newsletter' && !newsletter.value)
</script>

<template>
  <p v-if="unavailable" class="myc-body-s">{{ t('specimen.pageSections.newsletterOff') }}</p>
  <div v-else class="myc-specimen-stack">
    <div v-for="entry in entries" :key="entry.variant" :data-specimen-variant="entry.variant || undefined">
      <h3 class="myc-specimen-label">{{ entry.variant || t('specimen.pageSections.noVariant') }}</h3>
      <div class="myc-specimen-frame">
        <SectionRenderer :sections="[entry.section]" />
      </div>
    </div>
  </div>
</template>
