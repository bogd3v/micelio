import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lockedThemeRuns } from '../scripts/perf/locked-themes.mjs'

const FIXTURE = join(process.cwd(), 'test/fixtures/perf-lock')

const BOGOTA_RUNS = [
  { theme: 'bogota', mode: 'dynamic', font: 'default', artifact: 'perf-bogota-dynamic-default' },
  { theme: 'bogota', mode: 'dynamic', font: 'heaviest', artifact: 'perf-bogota-dynamic-heaviest' },
  { theme: 'bogota', mode: 'static', font: 'default', artifact: 'perf-bogota-static-default' },
]

describe('lockedThemeRuns', () => {
  it('plans each theme of the lock in every mode and font run', () => {
    const runs = lockedThemeRuns(FIXTURE)
    expect(runs.map(({ theme, mode, font }) => `${theme} ${mode} ${font}`)).toEqual([
      'first dynamic default',
      'first dynamic heaviest',
      'first static default',
      'other-theme dynamic default',
      'other-theme dynamic heaviest',
      'other-theme static default',
    ])
  })

  it('names each run\'s artifact after its theme, mode and font', () => {
    const runs = lockedThemeRuns(FIXTURE)
    expect(runs.map(run => run.artifact)).toEqual([
      'perf-first-dynamic-default',
      'perf-first-dynamic-heaviest',
      'perf-first-static-default',
      'perf-other-theme-dynamic-default',
      'perf-other-theme-dynamic-heaviest',
      'perf-other-theme-static-default',
    ])
  })

  it('plans bogota alone as today\'s three runs', () => {
    expect(lockedThemeRuns(process.cwd())).toEqual(BOGOTA_RUNS)
  })

  /** The plan of a scratch folder whose `themes.lock.json` is `lock`. */
  function planOf(lock: string): () => unknown {
    return () => {
      const root = mkdtempSync(join(tmpdir(), 'perf-lock-'))
      try {
        writeFileSync(join(root, 'themes.lock.json'), lock)
        return lockedThemeRuns(root)
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    }
  }

  it('refuses a lock that pins no theme', () => {
    expect(planOf('{}\n')).toThrow('pins no theme')
  })

  it('refuses a lock with a key that is not a theme id', () => {
    expect(planOf('{ "../first": {} }\n')).toThrow('not a theme id')
  })

  it('prints the matrix of the repository\'s lock as a step output when run as a script', () => {
    const output = execFileSync(process.execPath, ['scripts/perf/locked-themes.mjs'], { encoding: 'utf8' })
    expect(output).toBe(`matrix=${JSON.stringify({ include: BOGOTA_RUNS })}\n`)
  })
})
