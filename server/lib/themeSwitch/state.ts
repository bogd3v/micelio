import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { STORE_DIR } from '../../../modules/theme/install/constants'
import { assertPin, pinProblem } from '../../../modules/theme/registry/pin'
import type { ThemePin } from '../../../modules/theme/registry/types'
import { STATE_FILE } from './constants'
import { readPinList } from './pinList'
import type { PersistedPins } from './types'
import { fieldOf } from '../../../modules/theme/fields'

function pinOf(value: unknown): ThemePin | null {
  if (typeof value !== 'object' || value === null) return null
  const pin = { id: fieldOf(value, 'id'), version: fieldOf(value, 'version'), digest: fieldOf(value, 'digest') }
  return pinProblem(pin) === null ? assertPin(pin) : null
}

/**
 * The pins the deployment store remembers: the active and the last good theme, each `null` when none was saved or what was saved is not a valid pin,
 * and the site's list of installed themes, absent when none was saved or the saved one breaks a rule of `readPinList`.
 *
 * @remarks
 * Boot compiles the active and last good themes again for the new core build and activates the active one before the first request, so a restart does not show the default theme;
 * the listed ones are compiled again in the background. `theme:prune`, which does not read the CMS, reads the list here.
 * A missing, unreadable or malformed file is not an error: the site starts on the default theme and the site settings decide.
 */
export async function readPins(storeDir: string): Promise<PersistedPins> {
  try {
    const raw: unknown = JSON.parse(await readFile(join(storeDir, STORE_DIR, STATE_FILE), 'utf8'))
    const installed = readPinList(fieldOf(raw, 'installed'))
    return { active: pinOf(fieldOf(raw, 'active')), lastGood: pinOf(fieldOf(raw, 'lastGood')), ...('pins' in installed && { installed: installed.pins }) }
  } catch {
    // No state yet, or one cut short: the same as none
    return { active: null, lastGood: null }
  }
}

/**
 * Saves the pins by writing a file beside the state and renaming it into place, so a restart never reads half of it.
 *
 * @remarks
 * The name of that file is random, not the pid: two containers over one store are both PID 1. A save that fails removes it and throws.
 */
export async function writePins(storeDir: string, pins: PersistedPins): Promise<void> {
  const dir = join(storeDir, STORE_DIR)
  await mkdir(dir, { recursive: true })
  const staging = join(dir, `${STATE_FILE}.${randomUUID()}.tmp`)
  try {
    await writeFile(staging, JSON.stringify(pins), { mode: 0o600 })
    await rename(staging, join(dir, STATE_FILE))
  } catch (error) {
    await rm(staging, { force: true })
    throw error
  }
}
