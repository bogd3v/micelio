<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import { optionAttributes } from '~/helpers/blockOptions'
import type { StrapiMedia } from '~/interfaces'
import { formatFigureNumber, mediaCaption } from '~/helpers/figures'

const props = defineProps<{
  block: StrapiMedia
  figureNumber?: number
}>()

const { getMediaUrl } = useStrapi()
const { t } = useI18n()

const src = computed<string>(() => props.block.file ? getMediaUrl(props.block.file.url) : '')
const caption = computed<string>(() => mediaCaption(props.block))
</script>

<template>
  <figure v-if="block.file" class="myc-fig" v-bind="optionAttributes(block)">
    <div class="myc-fig-media">
      <NuxtImg
        :src="src"
        :alt="block.file.alternativeText || 'Media'"
        :width="block.file.width || 1000"
        v-bind="withoutUndefined({ height: block.file.height ?? undefined })"
        format="webp"
        loading="lazy"
      />
    </div>
    <figcaption v-if="caption || block.credit">
      <span v-if="caption || figureNumber" class="myc-fig-cap">
        <span v-if="figureNumber" class="myc-fig-n">{{ t('myc.figure.number', { n: formatFigureNumber(figureNumber) }) }}</span>
        {{ caption }}
      </span>
      <MycFigureCredit v-if="block.credit" :credit="block.credit" />
    </figcaption>
  </figure>
</template>
