// SQL runtime of the playground: SQLite compiled to WebAssembly, in memory, one fresh database per run. The package finds its
// sqlite3.wasm next to itself, and the islands build emits it under /_islands/runtimes/ (modules/islands.ts).
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { splitStatements } from '../../helpers/sqlStatements'
import { cellLength, formatTable } from '../../helpers/sqlTable'
import type { SqlCell } from '../../helpers/sqlTable'
import type { Runtime, RunLimits } from '../types'

interface ResultSet {
  columns: string[]
  rows: SqlCell[][]
}

// What a query may allocate or build, by SQLite's own limits (sqlite3_limit): a `zeroblob(1e9)` or a `group_concat` over a
// recursive CTE fails with an error before the memory exists, instead of reaching the output cap
const LIMITS: Readonly<Record<string, number>> = {
  SQLITE_LIMIT_LENGTH: 1 << 20,
  SQLITE_LIMIT_SQL_LENGTH: 100_000,
  SQLITE_LIMIT_COLUMN: 100,
  SQLITE_LIMIT_EXPR_DEPTH: 100,
  SQLITE_LIMIT_COMPOUND_SELECT: 20,
  SQLITE_LIMIT_FUNCTION_ARG: 16,
  SQLITE_LIMIT_ATTACHED: 0,
  SQLITE_LIMIT_LIKE_PATTERN_LENGTH: 1000,
  SQLITE_LIMIT_VARIABLE_NUMBER: 100,
  SQLITE_LIMIT_TRIGGER_DEPTH: 10,
}
// All the engine may hold: tables built by a loop stop here with an error
const HEAP_LIMIT = 64 * 1024 * 1024

function isHeapLimit(value: unknown): value is (bytes: bigint | number) => unknown {
  return typeof value === 'function'
}

/**
 * Loads SQLite for SQL and returns the runtime that the playground Worker runs queries with.
 *
 * @remarks
 * Runs in the playground Worker, never on the page. The Worker imports this chunk on the first SQL run. Each run opens a new in-memory database with the engine limits of `LIMITS`; the heap cap of `HEAP_LIMIT` is set once, when the engine loads. `setup` runs first and its output is hidden; each statement of `code` runs on its own, and every statement that returns columns is shown as a table, even when it has no rows. A run stops early once its output would exceed twice the reader's output cap.
 */
export default async function load(): Promise<Runtime> {
  const sqlite3 = await sqlite3InitModule()
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the package types the id as a union of constants and the pointer as required; both are read at run time here
  const limit = sqlite3.capi.sqlite3_limit as unknown as (db: unknown, id: number, value: number) => number
  const complete = sqlite3.capi.sqlite3_complete
  // Not every build exports it
  const heap: unknown = Reflect.get(sqlite3.capi, 'sqlite3_hard_heap_limit64')
  if (isHeapLimit(heap)) {
    try {
      heap(BigInt(HEAP_LIMIT))
    } catch {
      heap(HEAP_LIMIT)
    }
  }
  return {
    run(code: string, setup: string, limits: RunLimits): string {
      const db = new sqlite3.oo1.DB(':memory:', 'c')
      try {
        for (const [name, value] of Object.entries(LIMITS)) {
          const id: unknown = Reflect.get(sqlite3.capi, name)
          if (typeof id === 'number') limit(db.pointer, id, value)
        }
        if (setup.trim()) db.exec(setup)
        const sets: ResultSet[] = []
        let size = 0
        let full = false
        // One statement per exec (`exec` only reports rows of the first statement that has columns): every statement with
        // columns is a result set, its header filled in even when it returns no rows; empty or comment-only ones run nothing
        for (const text of splitStatements(code, sql => complete(sql) === 1)) {
          const set: ResultSet = { columns: [], rows: [] }
          db.exec({
            sql: text,
            rowMode: 'array',
            columnNames: set.columns,
            callback: (row: unknown) => {
              // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- with `rowMode: 'array'` a row is the array of its values
              const cells = row as SqlCell[]
              set.rows.push(cells)
              size += cells.reduce<number>((sum, cell) => sum + cellLength(cell) + 3, 1)
              // Enough rows for the cap: a query that never ends stops here instead of filling memory
              full = size > limits.outputBytes * 2
              return full ? false : undefined
            },
          })
          if (set.columns.length) {
            sets.push(set)
            size += 16
          }
          if (full) break
        }
        return sets.map(set => formatTable(set.columns, set.rows)).join('\n\n')
      } finally {
        db.close()
      }
    },
  }
}
