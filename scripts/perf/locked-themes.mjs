// The runs of the Performance Budgets job of deploy.yml: every theme themes.lock.json pins, in each mode and display font run
// (docs/performance.md, "How it is measured"). Run as a script it prints `matrix=<JSON>`, a line for $GITHUB_OUTPUT.
// It imports only Node: the job that plans installs nothing.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = new URL('../../', import.meta.url).pathname

// Mirrors THEME_ID of modules/theme/constants.ts (a .ts file this script cannot import without installing)
const THEME_ID = /^(?=.{1,64}$)[a-z0-9]+(-[a-z0-9]+)*$/

/** The runs each theme gets, the same ones theme admission measures */
const RUNS = [
  { mode: 'dynamic', font: 'default' },
  { mode: 'dynamic', font: 'heaviest' },
  { mode: 'static', font: 'default' },
]

/**
 * Every theme of `<root>/themes.lock.json` in each run, with the name of the run's report and artifact.
 * Only the ids are read (`theme:pull` validates the rest of the lock). Throws when the lock pins no theme, so the job never passes
 * with nothing measured, or when a key is not a theme id, so none reaches a file name.
 */
export function lockedThemeRuns(root) {
  const themes = Object.keys(JSON.parse(readFileSync(join(root, 'themes.lock.json'), 'utf8')))
  if (!themes.length) throw new Error(`themes.lock.json under ${root} pins no theme: there is nothing to measure`)
  if (!themes.every(theme => THEME_ID.test(theme))) throw new Error(`themes.lock.json under ${root} has a key that is not a theme id`)
  return themes.flatMap(theme => RUNS.map(({ mode, font }) => ({ theme, mode, font, artifact: `perf-${theme}-${mode}-${font}` })))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(`matrix=${JSON.stringify({ include: lockedThemeRuns(ROOT) })}`)
}
