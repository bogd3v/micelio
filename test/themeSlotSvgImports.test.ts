import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// theme:check and theme:pack apply the one module of the declarative slot SVG (bogd3v/micelio#1026) through their own imports, so
// the creator's machine runs the lists that the install and the render import, never a copy

const ROOT = process.cwd()
const MODULE = 'modules/theme/slot-svg.ts'

/** The specifiers a module imports at run time (`import … from`, `export … from`, `import '…'`); type-only imports are dropped. */
function runtimeSpecifiers(source: string): string[] {
  const withoutTypes = source.replace(/\b(?:import|export) type\s+(?:\{[^}]*\}|\*(?:\s+as\s+\w+)?|\w+)\s*from\s*['"][^'"]+['"]/g, '')
  return [...withoutTypes.matchAll(/^(?:import|export)\b[^'"]*?['"]([^'"]+)['"]/gm)].map(match => match[1] ?? '')
}

/** Every repository file a script reaches through its relative imports, as paths from the root. */
function reach(file: string, seen = new Set<string>()): Set<string> {
  const path = relative(ROOT, file)
  if (seen.has(path)) return seen
  seen.add(path)
  for (const specifier of runtimeSpecifiers(readFileSync(file, 'utf8'))) {
    if (!specifier.startsWith('.')) continue
    const base = resolve(dirname(file), specifier)
    const target = [`${base}.ts`, `${base}/index.ts`, base].find(candidate => existsSync(candidate) && /\.[mc]?ts$/.test(candidate))
    if (target) reach(target, seen)
  }
  return seen
}

describe('the declarative slot SVG module', () => {
  it('scripts/theme-check.ts and scripts/theme-pack.ts both reach the declarative slot SVG module', () => {
    for (const script of ['scripts/theme-check.ts', 'scripts/theme-pack.ts']) {
      expect(reach(join(ROOT, script)).has(MODULE), script).toBe(true)
    }
  })

  it('scripts/theme-admit.ts reaches the declarative slot SVG module', () => {
    expect([...reach(join(ROOT, 'scripts/theme-admit.ts'))]).toContain(MODULE)
  })

  it('the install worker reaches the declarative slot SVG module', () => {
    expect([...reach(join(ROOT, 'modules/theme/install/worker.ts'))]).toContain(MODULE)
  })

  it('the store entry loader reaches the declarative slot SVG module', () => {
    expect([...reach(join(ROOT, 'modules/theme/install/runtime.ts'))]).toContain(MODULE)
  })

  it('reads the forms of import the scripts use, and drops type-only ones', () => {
    expect(runtimeSpecifiers(`import { a } from './a'\nimport type { B } from './b'\nexport { c } from './c'\nimport './d'`)).toEqual(['./a', './c', './d'])
  })

  it('is a module of its own: it neither imports the package SVG check nor is imported by it', () => {
    expect([...reach(join(ROOT, MODULE))]).not.toContain('modules/theme/registry/svg.ts')
    expect([...reach(join(ROOT, 'modules/theme/registry/svg.ts'))]).not.toContain(MODULE)
  })
})
