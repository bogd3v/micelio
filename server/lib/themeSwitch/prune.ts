import { join } from 'node:path'
import { compileKey } from '../../../modules/theme/install/key'
import { pruneStore } from '../../../modules/theme/install/store'
import { readInstallInputs } from '../builtInStore'
import { readPins } from './state'

/**
 * Removes from a deployment store the entries compiled for other core builds, the themes the site's list no longer holds and the kept packages nothing uses (ADR 0009, open question 3 and amendment of 2026-12-01).
 *
 * @remarks
 * The one cleanup there is: a request never evicts anything. The current compile key is the one of the built-in store's core build, and the
 * packages of the active and last good themes and of the site's list (`state.json`, which the server writes: this command does not read the CMS) are kept whatever
 * their entries say, so a core upgrade cannot remove the way back. With a list, even an empty one, the entries of every other package go; a `state.json` with no list
 * removes no entry of the current core build.
 *
 * @param storeDir - `MICELIO_THEME_STORE`.
 * @param builtInDir - The built-in store of the build this store is used with (`.output/server/micelio/store`).
 * @returns The digests of the entries and of the packages removed.
 */
export async function pruneDeploymentStore(storeDir: string, builtInDir: string): Promise<{ entries: string[], packages: string[] }> {
  const pins = await readPins(storeDir)
  const keep = new Set([pins.active, pins.lastGood, ...(pins.installed ?? [])].flatMap(pin => (pin === null ? [] : [pin.digest])))
  return pruneStore(storeDir, compileKey(readInstallInputs(join(builtInDir)).coreBuild), keep, { onlyKept: pins.installed !== undefined })
}
