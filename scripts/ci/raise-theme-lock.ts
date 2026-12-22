// `npx jiti scripts/ci/raise-theme-lock.ts`: raises the themes of themes.lock.json and prints what moved as Markdown, for theme-lock.yml (#1022).
import { fileURLToPath } from 'node:url'
import { createContext, formatRaise, raiseThemes } from '../../modules/theme/registry/commands'
import { errorMessage } from '../../modules/theme/fields'

const root = fileURLToPath(new URL('../..', import.meta.url))

try {
  // Progress goes to stderr: stdout is the body of the pull request
  const context = createContext(root, process.env, line => process.stderr.write(`${line}\n`))
  process.stdout.write(formatRaise(await raiseThemes(context)))
} catch (error) {
  process.stderr.write(`${errorMessage(error)}\n`)
  process.exit(1)
}
