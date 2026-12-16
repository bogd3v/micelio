// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useCodeBlockCopy } from '../app/composables/useCodeBlockCopy'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useCodeBlockCopy', () => {
  it('copies nothing on a click whose target is not an element', async () => {
    const writeText = vi.fn()
    let listener: (event: MouseEvent) => unknown = () => 'not registered'
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }))
    vi.stubGlobal('onMounted', () => {})
    vi.stubGlobal('useEventListener', (_target: unknown, _type: string, handler: typeof listener) => {
      listener = handler
    })
    useCodeBlockCopy(ref(document.createElement('div')))

    const unhandled: unknown[] = []
    const record = (reason: unknown): void => {
      unhandled.push(reason)
    }
    const handlers = process.listeners('unhandledRejection')
    process.removeAllListeners('unhandledRejection')
    process.on('unhandledRejection', record)
    try {
      const event = new MouseEvent('click')
      Object.defineProperty(event, 'target', { value: document.createTextNode('text') })
      // The listener answers either the handler's promise or nothing, when it does not wait for it
      await listener(event)
      await new Promise(resolve => setTimeout(resolve, 20))
    } finally {
      process.removeListener('unhandledRejection', record)
      for (const handler of handlers) process.on('unhandledRejection', handler)
    }
    expect(unhandled).toEqual([])
    expect(writeText).not.toHaveBeenCalled()
  })
})
