/**
 * The cells of a row of a `table` block, as text: the CMS stores them as free JSON, so anything that is not a list is no cells,
 * and an entry that is neither text nor a number is an empty cell, which keeps the cells after it in their columns.
 */
export function tableCells(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map(cell => typeof cell === 'string' ? cell : typeof cell === 'number' ? String(cell) : '')
}
