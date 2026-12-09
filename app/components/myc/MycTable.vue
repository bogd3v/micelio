<script setup lang="ts">
import type { StrapiTableColumn, StrapiTableRow } from '~/interfaces'

const props = withDefaults(defineProps<{
  columns: StrapiTableColumn[]
  rows: StrapiTableRow[]
  caption?: string
  /** The first column is a header: the first cell of each row names its row */
  headerColumn?: boolean
}>(), {
  caption: undefined,
  headerColumn: false,
})

const { t } = useI18n()
const captionId = useId()

const hasHead = computed<boolean>(() => props.columns.some(column => column.label?.trim()))

// One cell for each column: a row with fewer is completed and one with more is cut, so a header always names its column
function cellsOf(row: StrapiTableRow): string[] {
  return props.columns.map((_, at) => row.cells?.[at] ?? '')
}

function alignClass(column: StrapiTableColumn | undefined): string | undefined {
  return column?.align === 'center' ? 'myc-table-center' : undefined
}

// A header cell with nothing in it names nothing: it is a plain cell
function isRowHeader(cell: string, at: number): boolean {
  return props.headerColumn && at === 0 && Boolean(cell.trim())
}
</script>

<template>
  <!-- The box scrolls a table wider than the page, so it takes the focus for the keyboard to scroll it -->
  <div class="myc-table" role="group" tabindex="0" :aria-labelledby="caption ? captionId : undefined" :aria-label="caption ? undefined : t('myc.table.label')">
    <table>
      <caption v-if="caption" :id="captionId"><span class="myc-table-caption">{{ caption }}</span></caption>
      <thead v-if="hasHead">
        <tr>
          <component :is="column.label?.trim() ? 'th' : 'td'" v-for="(column, at) in columns" :key="column.itemId ?? at" :scope="column.label?.trim() ? 'col' : undefined" :class="alignClass(column)">{{ column.label }}</component>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in rows" :key="row.itemId ?? index">
          <component :is="isRowHeader(cell, at) ? 'th' : 'td'" v-for="(cell, at) in cellsOf(row)" :key="at" :scope="isRowHeader(cell, at) ? 'row' : undefined" :class="alignClass(columns[at])">{{ cell }}</component>
        </tr>
      </tbody>
    </table>
  </div>
</template>
