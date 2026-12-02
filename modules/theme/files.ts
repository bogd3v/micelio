import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { relative, sep } from 'node:path'

/** The bytes of a file of the theme, or a problem when it is a symlink or resolves outside the theme folder (the images code rejects symlinks the same way). */
export function readThemeBytes(themeDir: string, path: string): { data: Buffer } | { problem: string } {
  const name = relative(themeDir, path)
  if (lstatSync(path).isSymbolicLink()) return { problem: `${name} is a symlink; copy the file instead` }
  const root = realpathSync(themeDir)
  const real = realpathSync(path)
  if (real !== root && !real.startsWith(root + sep)) return { problem: `${name} resolves outside the theme folder` }
  return { data: readFileSync(path) }
}

/** The text of a file of the theme, or a problem when it is a symlink or resolves outside the theme folder (`readThemeBytes`). */
export function readThemeFile(themeDir: string, path: string): { text: string } | { problem: string } {
  const read = readThemeBytes(themeDir, path)
  return 'problem' in read ? read : { text: read.data.toString('utf8') }
}
