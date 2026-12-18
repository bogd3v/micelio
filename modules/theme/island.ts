import { createRequire } from 'node:module'
import type * as CompilerSfc from '@vue/compiler-sfc'
import { errorMessage, fieldOf, isRecord } from './fields'

let compilerSfc: typeof CompilerSfc | undefined

/** `@vue/compiler-sfc`, loaded on the first slot component checked: a data-only theme has no slot component, so the installer never loads it. */
function sfc(): typeof CompilerSfc {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- `require` answers `any`; the type is the package's own, and a static import would load it in the installer
  compilerSfc ??= createRequire(import.meta.url)('@vue/compiler-sfc') as typeof CompilerSfc
  return compilerSfc
}

// ADR 0005, section 12: a slot that is not declared an island ships no interactivity, and no slot ships <style>.
// A contract lint over the slot's own file (slot components are operator-trusted code; the CSP is the boundary).
// The slot still hydrates like any component: lazy hydration is a later step.

/** Calls that make a component interactive or schedule work on the client. */
const CALLS = new Set([
  'onMounted', 'onBeforeMount', 'onUpdated', 'onBeforeUpdate', 'onUnmounted', 'onBeforeUnmount', 'onActivated', 'onDeactivated', 'onErrorCaptured',
  'useState', 'watch', 'watchEffect', 'watchPostEffect', 'watchSyncEffect',
  'setInterval', 'setTimeout', 'requestAnimationFrame', 'addEventListener',
])

/** Options API hooks, as keys of the component object. */
const OPTION_HOOKS = new Set(['mounted', 'beforeMount', 'updated', 'beforeUpdate', 'unmounted', 'beforeUnmount', 'activated', 'deactivated', 'errorCaptured'])

const SIMPLE_EXPRESSION = 4
const ELEMENT_ATTRIBUTE = 6
const DIRECTIVE = 7
const EVENT_PROP = /^on[A-Z]/
const INLINE_HANDLER = /^on[a-z]+$/i

type TemplateRoot = NonNullable<CompilerSfc.SFCTemplateBlock['ast']>
type TemplateNode = TemplateRoot | TemplateRoot['children'][number]

function directives(node: TemplateNode, found: Set<string>): void {
  for (const prop of 'props' in node ? node.props : []) {
    if (prop.type === ELEMENT_ATTRIBUTE && prop.name && INLINE_HANDLER.test(prop.name)) found.add(prop.name)
    if (prop.type !== DIRECTIVE) continue
    const content = fieldOf(prop.arg, 'content')
    if (prop.name === 'on') found.add(typeof content === 'string' && content ? `@${content}` : 'v-on')
    else if (prop.name === 'model') found.add('v-model')
    else if (prop.name === 'bind') {
      if (!prop.arg) found.add('v-bind with an object')
      else if (!fieldOf(prop.arg, 'isStatic')) found.add('v-bind with a dynamic argument')
      else if (typeof content === 'string' && EVENT_PROP.test(content)) found.add(`:${content}`)
    }
  }
  for (const child of 'children' in node ? node.children ?? [] : []) {
    if (typeof child === 'object' && child.type !== SIMPLE_EXPRESSION) directives(child, found)
  }
}

function keyName(key: unknown): string | undefined {
  const type = fieldOf(key, 'type')
  const name = fieldOf(key, type === 'StringLiteral' ? 'value' : 'name')
  return (type === 'Identifier' || type === 'StringLiteral') && typeof name === 'string' ? name : undefined
}

function calleeName(callee: unknown): string | undefined {
  const type = fieldOf(callee, 'type')
  if (type === 'Identifier') return keyName(callee)
  if ((type === 'MemberExpression' || type === 'OptionalMemberExpression') && !fieldOf(callee, 'computed')) return keyName(fieldOf(callee, 'property'))
  return undefined
}

function walk(node: unknown, found: Set<string>): void {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, found)
    return
  }
  if (!isRecord(node)) return
  const ast = node
  if (ast.type === 'CallExpression' || ast.type === 'OptionalCallExpression') {
    const name = calleeName(ast.callee)
    if (name && CALLS.has(name)) found.add(name)
  } else if ((ast.type === 'ObjectMethod' || ast.type === 'ObjectProperty') && !ast.computed) {
    const name = keyName(ast.key)
    const isFunction = ast.type === 'ObjectMethod' || ['FunctionExpression', 'ArrowFunctionExpression'].some(type => type === fieldOf(ast.value, 'type'))
    if (name && OPTION_HOOKS.has(name) && isFunction) found.add(`${name}()`)
  }
  for (const [key, value] of Object.entries(node)) {
    if (key !== 'loc' && key !== 'extra' && value && typeof value === 'object') walk(value, found)
  }
}

/** Problems of a slot component; `file` is its name in messages (e.g. slots/ThemeMark.vue). A declared island may be interactive, but no slot ships <style>. */
export function slotProblems(source: string, file: string, island: boolean): string[] {
  const { descriptor, errors } = sfc().parse(source, { filename: file })
  if (errors.length) return [`${file}: cannot parse the component: ${errors[0]!.message}`]
  const problems: string[] = []
  if (descriptor.styles.length) problems.push(`${file}: has a <style> block; a slot's CSS goes in slots/*.css, which is imported into the myc.theme layer and checked against the hooks (a <style> block is bundled outside the layer)`)
  if (island) return problems
  const found = new Set<string>()
  if (descriptor.template?.ast) directives(descriptor.template.ast, found)
  for (const block of [descriptor.script, descriptor.scriptSetup]) {
    if (!block) continue
    try {
      walk(sfc().babelParse(block.content, { sourceType: 'module', plugins: ['typescript'], allowAwaitOutsideFunction: true }).program, found)
    } catch (error) {
      return [...problems, `${file}: cannot parse the script: ${errorMessage(error)}`]
    }
  }
  const hint = 'a slot that needs JavaScript declares "island": true in theme.json (ADR 0005, section 12)'
  return [...problems, ...[...found].sort().map(what => `${file}: uses ${what}, which is interactive; ${hint}`)]
}
