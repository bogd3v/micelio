import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkTheme } from '../modules/theme/check'
import { loadHooks } from '../modules/theme/hooks'
import { discoverThemes } from '../modules/theme/themes'
import { parseJson } from '../e2e/fixtures/json'

// The examples of docs/themes/creating-a-theme.md, "Declarative slots" (#1030): the check says of each what the guide says

const ROOT = process.cwd()
const GUIDE = readFileSync(join(ROOT, 'docs/themes/creating-a-theme.md'), 'utf8')
const EXAMPLES = GUIDE.slice(GUIDE.indexOf('<!-- test/themeGuide.test.ts reads'), GUIDE.indexOf('**`mark`** says'))
const scratch: string[] = []

/** The fenced blocks of the examples in one language (none for a plain fence), in the order of the guide. */
function blocks(language: string): string[] {
  return [...EXAMPLES.matchAll(/^```(\w*)\n([\s\S]*?)^```$/gm)].filter(match => match[1] === language).map(match => match[2]!)
}

/** What the check says of a theme that declares 2.6 and holds these files. */
function errorsWith(files: Record<string, string>): string[] {
  const root = mkdtempSync(join(tmpdir(), 'myc-guide-'))
  scratch.push(root)
  const dir = join(root, 'my-theme')
  cpSync(join(ROOT, 'test/fixtures/themes/minimal'), dir, { recursive: true })
  const manifest = parseJson<Record<string, unknown>>(readFileSync(join(dir, 'theme.json'), 'utf8'))
  writeFileSync(join(dir, 'theme.json'), JSON.stringify({ ...manifest, id: 'my-theme', contract: '2.6' }))
  mkdirSync(join(dir, 'slots'))
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text)
  return checkTheme(discoverThemes([root])[0]!, loadHooks(join(ROOT, 'app'))).errors.map(error => error.message)
}

afterEach(() => {
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('the drawings of the theme guide', () => {
  it('the drawing the guide shows as accepted passes theme:check', () => {
    const [accepted] = blocks('svg')
    const css = blocks('css')
    expect(accepted).toContain('<svg')
    expect(css).toHaveLength(2)
    // With the CSS that colors and animates it
    expect(errorsWith({ 'slots/ThemeEmptyState.svg': accepted!, 'slots/empty-state.css': css.join('\n') })).toEqual([])
  })

  it('the drawing the guide shows as refused fails with the message the guide shows', () => {
    const [, refused, ...others] = blocks('svg')
    const [message] = blocks('')
    expect(others).toEqual([])
    expect(message).toMatch(/^slots\/ThemeEmptyState\.svg:\d+: /)
    expect(errorsWith({ 'slots/ThemeEmptyState.svg': refused! })).toEqual([message!.trim()])
  })
})
