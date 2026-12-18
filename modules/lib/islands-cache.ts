import { entriesOf, isRecord } from '../theme/fields'

/** What the islands cache keeps next to the built files. */
export interface CachedBuild {
  /** Entry name to built file, relative to the cache entry's folder. */
  files: Record<string, string>
  /** The source files the build read, relative to the project root. */
  modules: string[]
  /** Hash of the contents of `modules` when the build was made. */
  modulesHash: string
}

/** A parsed cache manifest as a `CachedBuild`, or `undefined` when its files or modules cannot be read as paths: a cache miss. */
export function cachedBuild(value: unknown): CachedBuild | undefined {
  if (!isRecord(value)) return undefined
  const { files, modules, modulesHash } = value
  if (files === null || files === undefined || typeof modulesHash !== 'string') return undefined
  const entries = entriesOf(files)
  const paths = entries.flatMap(([name, file]): [string, string][] => typeof file === 'string' ? [[name, file]] : [])
  if (paths.length !== entries.length) return undefined
  if (!Array.isArray(modules) || !modules.every(file => typeof file === 'string')) return undefined
  return { files: Object.fromEntries(paths), modules, modulesHash }
}
