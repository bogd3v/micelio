import { afterEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// scripts/ci/changed-code.sh with a stand-in `git` (the image `npm run check` runs in has none), and how deploy.yml uses its answer (#1005)
const ROOT = resolve(__dirname, '..')
const SCRIPT = join(ROOT, 'scripts/ci/changed-code.sh')
const folders: string[] = []

afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

function folder(): string {
  const path = mkdtempSync(join(tmpdir(), 'micelio-changed-'))
  folders.push(path)
  return path
}

/**
 * Runs the script over a pull request that changes `files`. The stand-in answers like `git diff --name-only -z base...head`, and like git
 * it lists the old name of a renamed file only with `--no-renames`.
 */
function run(files: string[], options: { args?: string[], renamedFrom?: string, fails?: boolean } = {}): { stdout: string, stderr: string, status: number | null, gitArgs: string[] } {
  const bin = folder()
  const record = join(bin, 'args')
  const list = (names: string[]): string => names.map(name => `printf '%s\\0' '${name}'`).join('\n')
  writeFileSync(join(bin, 'git'), [
    '#!/bin/sh',
    `printf '%s\\n' "$@" > '${record}'`,
    ...(options.fails ? ['echo "fatal: Invalid symmetric difference expression" >&2', 'exit 128'] : []),
    ...(options.renamedFrom ? [`case " $* " in *' --no-renames '*) ${list([options.renamedFrom])} ;; esac`] : []),
    list(files),
    'exit 0',
  ].join('\n'))
  chmodSync(join(bin, 'git'), 0o755)
  const done = spawnSync('bash', [SCRIPT, ...(options.args ?? ['base111', 'head222'])], { cwd: bin, encoding: 'utf8', env: { PATH: `${bin}:${process.env.PATH}` } })
  return { stdout: done.stdout, stderr: done.stderr, status: done.status, gitArgs: existsSync(record) ? readFileSync(record, 'utf8').trim().split('\n') : [] }
}

const DOCS = ['docs/adr/0015-problem-details.md', 'README.md']

describe('scripts/ci/changed-code.sh', () => {
  it('says there is no code when every changed file is Markdown, comparing the head with its merge base', () => {
    const result = run(DOCS)
    expect(result.stdout).toBe('code=false\n')
    expect(result.status).toBe(0)
    expect(result.gitArgs).toContain('base111...head222')
  })

  it.each(['docs/openapi.json', 'app/app.vue', '.github/workflows/deploy.yml', 'docs/themes/reference/notes.mdx', 'README.MD'])('says there is code when the pull request also changes %s', (file) => {
    // First and last: no file decides alone
    expect(run([file, ...DOCS]).stdout).toBe('code=true\n')
    expect(run([...DOCS, file]).stdout).toBe('code=true\n')
  })

  it('reads a name with a space, a newline or a non-ASCII letter as one name', () => {
    expect(run(['docs/guía de uso.md', 'docs/two\nlines.md']).stdout).toBe('code=false\n')
    expect(run(['docs/notes.md\nrun.sh']).stdout).toBe('code=true\n')
  })

  it('counts a code file renamed to Markdown', () => {
    expect(run(['docs/app.md'], { renamedFrom: 'app/app.vue' }).stdout).toBe('code=true\n')
  })

  it.each([[[]], [['', '']], [['', 'head222']], [['base111']]])('says there is code, without asking git, when it lacks a base or a head (%j)', (args) => {
    const result = run(DOCS, { args })
    expect(result.stdout).toBe('code=true\n')
    expect(result.status).toBe(0)
    expect(result.gitArgs).toEqual([])
  })

  it('says there is code, and warns, when git cannot compare the two', () => {
    const result = run([], { fails: true })
    expect(result.stdout).toBe('code=true\n')
    expect(result.status).toBe(0)
    expect(result.stderr).toContain('::warning::changed-code: cannot compare base111 and head222; every job runs')
  })
})

describe('deploy.yml and a documentation-only pull request', () => {
  const workflow = readFileSync(join(ROOT, '.github/workflows/deploy.yml'), 'utf8')

  /** The lines of one job, without its comments. */
  function job(id: string): string {
    const lines = workflow.slice(workflow.indexOf('\njobs:\n')).split('\n')
    const start = lines.indexOf(`  ${id}:`)
    if (start < 0) return ''
    const end = lines.findIndex((line, index) => index > start && /^ {0,2}\S/.test(line))
    return lines.slice(start, end < 0 ? undefined : end).filter(line => !line.trimStart().startsWith('#')).join('\n')
  }

  /**
   * The shell of the only `run: |` step of a job, as the runner would run it. `--norc`: with the socket Node gives a child as stdin, bash
   * would otherwise read `~/.bashrc`, which can put another `git` before the stand-in.
   */
  function shell(id: string, env: Record<string, string>, cwd = ROOT): { stdout: string, stderr: string, status: number | null } {
    const script = job(id).match(/run: \|\n((?: {10}[^\n]*(?:\n|$))+)/)?.[1]
    if (!script) throw new Error(`no run step in job ${id}`)
    const done = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], { cwd, encoding: 'utf8', env: { PATH: process.env.PATH, ...env } })
    return { stdout: done.stdout, stderr: done.stderr, status: done.status }
  }

  /**
   * Runs the step of `changes` in a checkout whose own copy of the script answers `code=false`, as a hostile pull request would bring it.
   * The stand-in `git` holds `baseScript` as the base commit's script (none when undefined) and `files` as what the pull request changes.
   */
  function changesStep(baseScript: string | undefined, files: string[], baseSha = 'base111'): { output: string, stderr: string, status: number | null } {
    const checkout = folder()
    const bin = folder()
    const temp = folder()
    const output = join(temp, 'output')
    mkdirSync(join(checkout, 'scripts/ci'), { recursive: true })
    writeFileSync(join(checkout, 'scripts/ci/changed-code.sh'), '#!/bin/sh\necho code=false\n', { mode: 0o755 })
    if (baseScript !== undefined) writeFileSync(join(bin, 'base-script'), baseScript)
    writeFileSync(join(bin, 'git'), [
      '#!/bin/sh',
      'case "$1 $2 $3" in',
      `  'cat-file blob base111:scripts/ci/changed-code.sh') exec cat '${join(bin, 'base-script')}' ;;`,
      `  'diff --name-only '*) ${files.map(name => `printf '%s\\0' '${name}'`).join('; ')} ;;`,
      '  *) exit 128 ;;',
      'esac',
    ].join('\n'), { mode: 0o755 })
    const done = shell('changes', { BASE_SHA: baseSha, HEAD_SHA: 'head222', RUNNER_TEMP: temp, GITHUB_OUTPUT: output, PATH: `${bin}:${process.env.PATH}` }, checkout)
    return { output: existsSync(output) ? readFileSync(output, 'utf8') : '', stderr: done.stderr, status: done.status }
  }

  it('runs the script of the base commit, never the copy the pull request brings', () => {
    const base = readFileSync(SCRIPT, 'utf8')
    expect(changesStep(base, ['app/app.vue'])).toMatchObject({ output: 'code=true\n', status: 0 })
    expect(changesStep(base, DOCS)).toMatchObject({ output: 'code=false\n', status: 0 })
  })

  it('gives code=true, and warns, when the base commit has no script', () => {
    const result = changesStep(undefined, DOCS)
    expect(result).toMatchObject({ output: 'code=true\n', status: 0 })
    expect(result.stderr).toContain('::warning::changed-code: cannot read the script of the base commit base111; every job runs')
  })

  it('asks for no script when the event has no base commit', () => {
    // The stand-in knows no `cat-file blob :path`: asking for it would print the warning
    expect(changesStep(readFileSync(SCRIPT, 'utf8'), DOCS, '')).toEqual({ output: 'code=true\n', stderr: '', status: 0 })
  })

  it('fails the step when the script of the base commit fails', () => {
    expect(changesStep('exit 3\n', DOCS).status).not.toBe(0)
  })

  it('runs the script on the two commits of the pull request, and gives code=true on an event that has none', () => {
    const changes = job('changes')
    expect(changes).toContain('BASE_SHA: ${{ github.event.pull_request.base.sha }}')
    expect(changes).toContain('HEAD_SHA: ${{ github.event.pull_request.head.sha }}')
    expect(changes).toContain('code: ${{ steps.changed.outputs.code }}')
    expect(changes).toContain('fetch-depth: 0')
    // pipefail: without it `tee` hides a script that fails
    expect(changes).toContain('shell: bash')
    expect(changes).not.toMatch(/^ {4}(?:if|needs):/m)
    const output = join(folder(), 'output')
    expect(shell('changes', { BASE_SHA: '', HEAD_SHA: '', GITHUB_OUTPUT: output }).status).toBe(0)
    expect(readFileSync(output, 'utf8')).toBe('code=true\n')
  })

  it.each(['integration-tests', 'playwright-image'])('runs %s only when there is code', (id) => {
    expect(job(id)).toMatch(/^ {4}needs: changes\n {4}if: needs\.changes\.outputs\.code == 'true'$/m)
  })

  it.each(['e2e-tests-group', 'e2e-static', 'e2e-landing', 'performance'])('skips %s with the Playwright image it needs', (id) => {
    expect(job(id)).toMatch(/^ {4}needs: playwright-image$/m)
    // A condition of its own with a status function would run it after a skipped need
    expect(job(id)).not.toMatch(/^ {4}if:/m)
  })

  it('builds the images only on a pull request with code', () => {
    expect(job('images')).toMatch(/^ {4}needs: changes$/m)
    expect(job('images')).toMatch(/^ {4}if: github\.event_name == 'pull_request' && needs\.changes\.outputs\.code == 'true'$/m)
  })

  it('always runs check', () => {
    expect(job('check')).toContain('uses: bogd3v/micelio-engineering/.github/workflows/check.yml@')
    expect(job('check')).not.toMatch(/^ {4}(?:if|needs):/m)
  })

  it.each([
    ['success', 'true', 0],
    ['success', 'false', 0],
    ['skipped', 'false', 0],
    ['skipped', 'true', 1],
    // `changes` failed or was cancelled: no answer
    ['skipped', '', 1],
    ['failure', 'true', 1],
    ['failure', 'false', 1],
    ['cancelled', 'true', 1],
    ['cancelled', 'false', 1],
  ])('gives the verdict of E2E Tests when the groups ended in %s and code is "%s": exit %i', (result, code, status) => {
    expect(job('e2e-tests')).toContain('needs: [changes, e2e-tests-group]')
    expect(job('e2e-tests')).toContain('if: always()')
    expect(job('e2e-tests')).toContain('CODE: ${{ needs.changes.outputs.code }}')
    expect(job('e2e-tests')).toContain('RESULT: ${{ needs.e2e-tests-group.result }}')
    expect(shell('e2e-tests', { RESULT: result, CODE: code }).status).toBe(status)
  })
})
