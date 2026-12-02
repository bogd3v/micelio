<script setup lang="ts">
import type { CodeLine } from '~/interfaces'
import { copyableCode, splitCodeLines } from '~/helpers/code'

const props = withDefaults(defineProps<{
  code: string
  lang?: string
  filename?: string
  showCopy?: boolean
  codeAttrs?: Record<string, string>
  /** The text under the code, as a caption of the block */
  caption?: string
  /** The numbers of the lines to mark, from 1; they also turn on the line numbers */
  highlight?: number[]
  /** The sanitized HTML of each line, highlighted on the server and paired with the lines of `code`; with none the lines are plain text */
  lines?: string[]
}>(), {
  lang: undefined,
  filename: undefined,
  showCopy: true,
  codeAttrs: undefined,
  caption: undefined,
  highlight: undefined,
  lines: undefined,
})

const { t } = useI18n()

const copied = ref(false)
const canCopy = ref(false)

const codeLines = computed<CodeLine[]>(() => splitCodeLines(props.code))
// The text of a highlighted line is the server's; a block without it, or whose lines do not pair with the code, is plain text
const paired = computed<boolean>(() => props.lines?.length === codeLines.value.length)

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(copyableCode(codeLines.value))
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 1600)
  } catch {
    copied.value = false
  }
}

onMounted(() => {
  canCopy.value = typeof navigator !== 'undefined' && !!navigator.clipboard
})
</script>

<template>
  <figure class="myc-code not-prose" :data-line-numbers="highlight?.length ? '' : undefined">
    <div class="myc-code-head">
      <span v-if="lang" class="myc-code-lang">{{ lang }}</span>
      <span v-if="filename" class="myc-code-filename">{{ filename }}</span>
      <button
        v-if="showCopy && canCopy"
        type="button"
        class="myc-code-copy"
        :aria-label="copied ? t('myc.code.copied') : t('myc.code.copyAria')"
        aria-live="polite"
        @click="copy"
      >
        {{ copied ? t('myc.code.copied') : t('myc.code.copy') }}
      </button>
    </div>
    <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (app/helpers/highlight.ts) -->
    <pre tabindex="0"><code v-bind="codeAttrs" :class="lang ? `language-${lang}` : undefined"><template v-for="(line, index) in codeLines" :key="index"><span class="myc-code-line" :data-highlighted="highlight?.includes(index + 1) ? '' : undefined"><span v-if="line.prompt" class="myc-prompt">$ </span><span v-if="paired" class="myc-code-text" v-html="lines![index]" /><template v-else>{{ line.text }}</template></span><template v-if="index < codeLines.length - 1">{{ '\n' }}</template></template></code></pre>
    <figcaption v-if="caption" class="myc-code-caption">{{ caption }}</figcaption>
  </figure>
</template>
