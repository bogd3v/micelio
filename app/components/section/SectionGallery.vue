<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import { creditLine, galleryOf, lightboxLabels } from '~/helpers/gallery'
import type { GalleryBlock, GallerySlide } from '~/interfaces'

const props = withDefaults(defineProps<{
  /** A page's `section.gallery`, the same component in an article or in the About page, or a `shared.slider`: all of them are a gallery */
  section: GalleryBlock
  /** The number of the figure, when a slider of an article has captions or credits */
  figureNumber?: number
  /** A block of an article's or the About page's zone: no section wrapper, since it sits in the text column. A `shared.slider` always is */
  bare?: boolean | null
}>(), {
  // Absent is not `false`: a boolean prop would otherwise default to it
  bare: null,
})

const { getMediaUrl } = useStrapi()
const { t, locale } = useI18n()

const titleId = useId()
const view = computed(() => galleryOf(props.section))
const isBare = computed<boolean>(() => props.bare ?? props.section.__component === 'shared.slider')
// A `shared.slider` has no heading
const head = computed(() => props.section.__component === 'shared.slider' ? undefined : props.section)
// The lightbox opens a picture from its thumbnail; the page declares it once it has one
if (view.value.slides.length) useHeavyIsland('lightbox')

const labels = computed(() => lightboxLabels(t))

// A video plays where it is: only a picture links to its file
function isVideo(slide: GallerySlide): boolean {
  return slide.media.mime?.startsWith('video/') ?? false
}
</script>

<template>
  <SectionGallerySlider
    v-if="isBare && view.variant === 'slider' && view.slides.length"
    :slides="view.slides"
    data-section="gallery"
    data-variant="slider"
    v-bind="{ ...withoutUndefined({ figureNumber }), ...optionAttributes(section) }"
  />
  <component
    :is="isBare ? 'div' : 'section'"
    v-else-if="view.slides.length"
    :class="isBare ? undefined : 'myc-section'"
    data-section="gallery"
    v-bind="optionAttributes(section)"
    :data-variant="view.variant"
    :aria-labelledby="head?.title && !isBare ? (head.anchor || titleId) : undefined"
  >
    <div :class="isBare ? undefined : 'myc-section-inner'">
      <SectionHead v-if="head && !isBare" v-bind="withoutUndefined({ title: head.title ?? undefined, eyebrow: head.eyebrow ?? undefined, anchor: head.anchor ?? undefined })" :title-id="titleId" />
      <SectionGallerySlider v-if="view.variant === 'slider'" :slides="view.slides" v-bind="withoutUndefined({ figureNumber })" />
      <micelio-lightbox v-else v-bind="labels">
        <ul class="myc-section-items">
          <li v-for="(slide, index) in view.slides" :key="slide.key ?? index" class="myc-section-item">
            <figure>
              <component
                :is="isVideo(slide) ? 'div' : 'a'"
                :href="isVideo(slide) ? undefined : getMediaUrl(slide.media.url)"
                :data-lightbox="isVideo(slide) ? undefined : ''"
                :data-caption="slide.caption || undefined"
                :data-credit="slide.credit ? creditLine(slide.credit, locale, t) : undefined"
              >
                <SectionMedia :media="slide.media" sizes="100vw sm:50vw lg:33vw" :fallback-alt="t('common.ariaGalleryImage', 'Gallery image')" />
              </component>
              <figcaption v-if="slide.caption || slide.credit">
                <span v-if="slide.caption" class="myc-fig-cap">{{ slide.caption }}</span>
                <MycFigureCredit v-if="slide.credit" :credit="slide.credit" />
              </figcaption>
            </figure>
          </li>
        </ul>
      </micelio-lightbox>
    </div>
  </component>
</template>
