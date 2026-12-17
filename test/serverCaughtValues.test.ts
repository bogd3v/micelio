// What the server does with a caught or untyped value of no expected shape, where reading a member of it directly would throw a `TypeError`.
import type { H3Event } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { fetchRedirects } from '../server/lib/redirects'
import { validBody } from '../server/utils/validation'

const raw = vi.hoisted(() => vi.fn())
vi.mock('../server/lib/strapiRequest', () => ({ strapiRequestRaw: raw }))
vi.mock('../server/utils/email', () => ({}))
vi.mock('../server/utils/subscribers', () => ({}))

function throwing(value: unknown): () => Promise<never> {
  return async () => {
    await Promise.resolve()
    throw value
  }
}

type Handler = (event: unknown) => Promise<unknown>

function stubRoute(): void {
  vi.stubGlobal('defineEventHandler', (handler: Handler) => handler)
  vi.stubGlobal('assertSameOrigin', () => undefined)
  vi.stubGlobal('logWarn', () => undefined)
  vi.stubGlobal('problem', (code: string) => new Error(code))
  vi.stubGlobal('getQuery', () => ({}))
  vi.stubGlobal('readLimitedBody', throwing(null))
}

function stubUmami(headers: unknown): { sendProxy: ReturnType<typeof vi.fn>, logError: ReturnType<typeof vi.fn> } {
  const sendProxy = vi.fn().mockResolvedValue('sent')
  const logError = vi.fn()
  stubRoute()
  vi.stubGlobal('useRuntimeConfig', () => ({ umamiUrl: 'https://umami.test', umamiCollectPath: '/collect', public: { umamiScriptPath: '/script.js' } }))
  vi.stubGlobal('clientIp', () => 'unknown')
  vi.stubGlobal('getProxyRequestHeaders', () => headers)
  vi.stubGlobal('readLimitedRaw', throwing(null))
  vi.stubGlobal('sendProxy', sendProxy)
  vi.stubGlobal('logError', logError)
  return { sendProxy, logError }
}

afterEach(() => {
  vi.unstubAllGlobals()
  raw.mockReset()
})

describe('a thrown null', () => {
  it('is validated as an empty body by validBody', async () => {
    vi.stubGlobal('getRequestHeader', () => undefined)
    const event = { node: { req: { [Symbol.asyncIterator]: () => ({ next: throwing(null) }) } } } as unknown as H3Event
    await expect(validBody(event, z.object({}), error => error)).resolves.toEqual({})
  })

  it('reads as a missing token when confirming a subscription', async () => {
    stubRoute()
    const { default: handler } = await import('../server/api/newsletter/confirm.post') as unknown as { default: Handler }
    await expect(handler({})).rejects.toThrow('invalidToken')
  })

  it('reads as a missing token when unsubscribing', async () => {
    stubRoute()
    const { default: handler } = await import('../server/api/newsletter/unsubscribe.post') as unknown as { default: Handler }
    await expect(handler({})).rejects.toThrow('invalidToken')
  })

  it('while reading the body leaves the analytics call without one', async () => {
    const { sendProxy } = stubUmami({})
    const { default: handler } = await import('../server/middleware/umami') as unknown as { default: Handler }
    await expect(handler({ path: '/script.js', method: 'POST' })).resolves.toBe('sent')
    expect(sendProxy).toHaveBeenCalledOnce()
  })

  it('from the analytics call is logged and thrown on as it is', async () => {
    const { sendProxy, logError } = stubUmami({})
    sendProxy.mockRejectedValue(null)
    const { default: handler } = await import('../server/middleware/umami') as unknown as { default: Handler }
    await expect(handler({ path: '/script.js', method: 'GET' })).rejects.toBeNull()
    expect(logError).toHaveBeenCalledWith('analytics.proxy', expect.any(String), expect.objectContaining({ cause: 'upstream 502' }))
  })

  it('from the redirects request is thrown on as it is', async () => {
    raw.mockImplementation(throwing(null))
    await expect(fetchRedirects({ strapiUrl: 'https://cms.test' }, '', null)).rejects.toBeNull()
  })
})

describe('the analytics proxy', () => {
  it('sends no visitor header when h3 gives no headers object', async () => {
    const { sendProxy } = stubUmami(undefined)
    const { default: handler } = await import('../server/middleware/umami') as unknown as { default: Handler }
    await handler({ path: '/script.js', method: 'GET' })
    expect(sendProxy).toHaveBeenCalledWith(expect.anything(), 'https://umami.test/script.js', expect.objectContaining({ fetchOptions: { method: 'GET', headers: {} } }))
  })
})

describe('the error log', () => {
  it('logs an unhandled error whose context has tags that are not a list', async () => {
    const logError = vi.fn()
    let hook: ((error: Error, context: unknown) => void) | undefined
    vi.stubGlobal('logError', logError)
    vi.stubGlobal('defineNitroPlugin', (plugin: unknown) => plugin)
    const { default: plugin } = await import('../server/plugins/errorLog') as unknown as { default: (app: unknown) => void }
    plugin({ hooks: { hook: (_name: string, fn: typeof hook) => {
      hook = fn
    } } })
    hook?.(new Error('boom'), { tags: 'request' })
    expect(logError).toHaveBeenCalledWith('server.unhandled', expect.any(String), { cause: 'Error' })
  })

  it('logs a crash that threw null', async () => {
    const logError = vi.fn()
    let hook: ((error: unknown, context: unknown) => void) | undefined
    vi.stubGlobal('logError', logError)
    vi.stubGlobal('defineNitroPlugin', (plugin: unknown) => plugin)
    const { default: plugin } = await import('../server/plugins/errorLog') as unknown as { default: (app: unknown) => void }
    plugin({ hooks: { hook: (_name: string, fn: typeof hook) => {
      hook = fn
    } } })
    hook?.(null, { tags: ['unhandledRejection'] })
    expect(logError).toHaveBeenCalledWith('server.unhandled', expect.any(String), { cause: 'unknown error' })
  })
})
