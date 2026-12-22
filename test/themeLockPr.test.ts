import { afterEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// scripts/ci/theme-lock-pr.sh with stand-in `git` and `gh` (the image `npm run check` runs in has neither), and theme-lock.yml (#1022)
const ROOT = resolve(__dirname, '..')
const SCRIPT = join(ROOT, 'scripts/ci/theme-lock-pr.sh')
const folders: string[] = []

afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

/**
 * A checkout with stand-ins: `git status` answers like `git status --porcelain` by comparing the lock with the copy in `main`, and
 * `gh` keeps the pull request it created in `open`, lists it like `gh pr list --json ... --jq` and prints nothing when there is none.
 * A pull request of a fork's branch of the same name (`fork`) is listed too, unless the query drops cross-repository ones.
 */
function checkout(options: { changed?: boolean, fork?: boolean, statusFails?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'micelio-lock-pr-'))
  folders.push(dir)
  writeFileSync(join(dir, 'main'), 'old\n')
  writeFileSync(join(dir, 'themes.lock.json'), options.changed === false ? 'old\n' : 'new\n')
  writeFileSync(join(dir, 'raise.md'), '## Raised\n\n- `bogota` 1.0.0 → 1.1.0\n')
  const standIn = (name: string, lines: string[]): void => {
    // One line per call, its arguments joined by a unit separator (the body holds newlines)
    writeFileSync(join(dir, name), ['#!/bin/sh', `{ printf '%s' '${name}'; printf '\\037%s' "$@"; printf '\\036'; } >> '${join(dir, 'calls')}'`, ...lines].join('\n'))
    chmodSync(join(dir, name), 0o755)
  }
  standIn('git', [
    'case "$1" in',
    options.statusFails ? '  status) echo "fatal: not a git repository" >&2; exit 128 ;;' : '  status) cmp -s main themes.lock.json || echo " M themes.lock.json" ;;',
    'esac',
  ])
  standIn('gh', [
    'case "$1 $2" in',
    '  "api /users/micelio-bot[bot]") echo 4242 ;;',
    '  "pr list")',
    `    case "$*" in *isCrossRepository*) ;; *) ${options.fork ? 'echo 7; exit 0' : ':'} ;; esac`,
    '    if [ -f open ]; then echo 12; fi ;;',
    '  "pr create") : > open; echo https://github.com/bogd3v/micelio/pull/12 ;;',
    'esac',
  ])
  function run() {
    rmSync(join(dir, 'calls'), { force: true })
    const done = spawnSync('bash', [SCRIPT, 'raise.md'], { cwd: dir, encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, GH_TOKEN: 'stand-in', APP_SLUG: 'micelio-bot' } })
    const calls = existsSync(join(dir, 'calls')) ? readFileSync(join(dir, 'calls'), 'utf8').split('\x1e').filter(Boolean).map(line => line.split('\x1f')) : []
    return { status: done.status, stderr: done.stderr, stdout: done.stdout, calls, commands: calls.map(call => call.slice(0, 3).join(' ')) }
  }
  return run
}

describe('scripts/ci/theme-lock-pr.sh', () => {
  it('opens the pull request of chore/theme-lock when the lock changed', () => {
    const result = checkout()()
    expect(result.status).toBe(0)
    expect(result.calls).toContainEqual(['git', 'switch', '--quiet', '-C', 'chore/theme-lock'])
    expect(result.calls).toContainEqual(['git', 'commit', '--quiet', '-m', 'chore(themes): raise the lock', '--', 'themes.lock.json'])
    expect(result.calls).toContainEqual(['git', 'config', 'user.name', 'micelio-bot[bot]'])
    expect(result.calls).toContainEqual(['git', 'config', 'user.email', '4242+micelio-bot[bot]@users.noreply.github.com'])
    expect(result.calls.filter(call => call[1] === 'push')).toEqual([['git', 'push', '--quiet', '--force', 'origin', 'chore/theme-lock']])
    const create = result.calls.find(call => call[1] === 'pr' && call[2] === 'create') ?? []
    expect(create.slice(3, 9)).toEqual(['--base', 'main', '--head', 'chore/theme-lock', '--title', 'chore(themes): raise the lock'])
    expect(create.at(-1)).toContain('- `bogota` 1.0.0 → 1.1.0')
    expect(result.commands.filter(command => command.startsWith('gh pr'))).toEqual(['gh pr list', 'gh pr create'])
    expect(result.calls.some(call => call.includes('merge'))).toBe(false)
  })

  it('updates the open pull request on a second run instead of opening another', () => {
    const run = checkout()
    run()
    const second = run()
    expect(second.status).toBe(0)
    expect(second.commands.filter(command => command.startsWith('gh pr'))).toEqual(['gh pr list', 'gh pr edit'])
    expect(second.calls.find(call => call[2] === 'edit')?.slice(3, 6)).toEqual(['12', '--title', 'chore(themes): raise the lock'])
  })

  it('leaves alone a pull request whose branch of the same name is in a fork', () => {
    const result = checkout({ fork: true })()
    expect(result.commands.filter(command => command.startsWith('gh pr'))).toEqual(['gh pr list', 'gh pr create'])
  })

  it('calls neither git push nor gh when the lock did not change', () => {
    const result = checkout({ changed: false })()
    expect(result.status).toBe(0)
    expect(result.commands).toEqual(['git status --porcelain'])
  })

  it('fails, and calls neither, when git cannot say whether the lock changed', () => {
    const result = checkout({ statusFails: true })()
    expect(result.status).not.toBe(0)
    expect(result.commands).toEqual(['git status --porcelain'])
  })

  it('theme-lock.yml runs on a schedule and by hand only, and mints the bot\'s token after the raise', () => {
    const workflow = readFileSync(join(ROOT, '.github/workflows/theme-lock.yml'), 'utf8')
      .split('\n').filter(line => !line.trimStart().startsWith('#')).join('\n')
    /** The lines under a top-level key. */
    const block = (key: string): string => workflow.match(new RegExp(`^${key}:\\n((?:(?: [^\\n]*)?\\n)+)`, 'm'))?.[1]?.trimEnd() ?? ''
    expect(block('on').match(/^ {2}\S[^:]*/gm)).toEqual(['  schedule', '  workflow_dispatch'])
    expect(block('permissions')).toBe('  contents: read')
    expect(workflow.match(/^\s*permissions:/gm)).toHaveLength(1)
    expect(workflow).toMatch(/uses: actions\/checkout@[0-9a-f]{40}[^\n]*\n {8}with:\n {10}ref: main\n {10}persist-credentials: false\n/)
    for (const used of workflow.matchAll(/uses: (\S+)/g)) expect(used[1]).toMatch(/@[0-9a-f]{40}$/)
    const steps = workflow.slice(workflow.indexOf('    steps:\n')).split(/^ {6}- /m).slice(1)
    const at = (text: string): number => steps.findIndex(step => step.includes(text))
    const [install, raise, token, pullRequest] = ['run: npm ci', 'raise-theme-lock.ts', 'actions/create-github-app-token@', 'theme-lock-pr.sh'].map(at)
    expect([install, raise, token, pullRequest]).toEqual([2, 3, 4, 5])
    expect(steps).toHaveLength(6)
    expect(steps.filter(step => step.includes('secrets.'))).toEqual([steps[4]])
    expect(steps.filter(step => step.includes('steps.token.'))).toEqual([steps[5]])
    expect(steps[4]).toContain('permission-contents: write')
    expect(steps[4]).toContain('permission-pull-requests: write')
    expect(steps[4]).toContain('repositories: micelio\n')
    expect(steps[4]?.match(/permission-/g)).toHaveLength(2)
  })
})
