import { randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'
import type { RateLimitRule } from '~/helpers/rateLimit'
import { createRateLimiter } from '~/helpers/rateLimit'
import { internalClientIp, parseTrustProxy, resolveClientIp } from '../lib/clientIp'
import { INTERNAL_IP_HEADER, INTERNAL_NONCE_HEADER } from '../lib/constants'
import type { TrustProxy } from '../lib/clientIp'

const limiter = createRateLimiter()

const RATE_LIMITS = {
  commentPerIp: { limit: 10, windowMs: 10 * 60 * 1000 },
  newsletterPerIp: { limit: 10, windowMs: 60 * 60 * 1000 },
  newsletterPerEmail: { limit: 3, windowMs: 60 * 60 * 1000 },
  // Every confirmation email the site sends, whoever asks: the limits above count per address, and a client that rotates both must still not be able to mail the world
  newsletterGlobal: { limit: 100, windowMs: 60 * 60 * 1000 },
  // The preview token is a one-use secret: guessing it is as hard as the CMS makes it, but each try costs a call to the CMS
  previewPerIp: { limit: 30, windowMs: 60 * 1000 },
  // A report renders the draft once more for each of its blocks: far dearer than a preview, and the admin asks once per save
  previewWeightPerIp: { limit: 12, windowMs: 60 * 1000 },
  // The CMS asks for a report at every publish, from one address and with a grant it minted, so one address bulk publishes: this bounds what a caller of the system header costs while its grant is unverified (ADR 0019, amendment of 2026-10-25)
  previewWeightSystemPerIp: { limit: 120, windowMs: 60 * 1000 },
  // Counted only once the CMS confirmed a `system` grant: two modes of one publish and a few retries, so a `documentId` alone cannot use up the publish of its document
  previewWeightPerDocument: { limit: 8, windowMs: 60 * 1000 },
  // A card is one raster of 1200 by 630 pixels, far cheaper than a report, and the admin asks for it when an editor generates one
  previewCardPerIp: { limit: 30, windowMs: 60 * 1000 },
  // The Customize page asks for the matrix when the editor stops changing an accent; each answer costs one draft read of the CMS
  previewContrastPerIp: { limit: 60, windowMs: 60 * 1000 },
  webfingerPerIp: { limit: 30, windowMs: 60 * 1000 },
  // The CMS counts every forwarded lookup against the frontend's own address, with the site settings and feeds: half of its default `api` rule (600 a minute) stays for them
  webfingerGlobal: { limit: 300, windowMs: 60 * 1000 },
} satisfies Record<string, RateLimitRule>

let parsedTrust: { raw: string, value: TrustProxy } | undefined

/** The `NUXT_TRUST_PROXY` setting `raw`, parsed once and cached until it changes. */
export function trustProxy(raw: unknown): TrustProxy {
  // eslint-disable-next-line @typescript-eslint/no-base-to-string -- the setting is a string, or the boolean or number destr made of it; any other value reads as its text
  const key = String(raw ?? '')
  if (parsedTrust?.raw !== key) parsedTrust = { raw: key, value: parseTrustProxy(key) }
  return parsedTrust.value
}

/** Per process, never leaves it: proves that an internal (SSR) call really is one. */
export const INTERNAL_NONCE = randomBytes(32).toString('hex')

/**
 * The visitor's address under `NUXT_TRUST_PROXY` (docs/security.md); `unknown`
 * when there is none. An in-process call (SSR, no socket address) takes the
 * address its outer request resolved from the internal headers, if the nonce matches.
 */
export function clientIp(event: H3Event): string {
  // Resolved once: the internal headers are removed after the first read so nothing carries them onward
  const cached = event.context.micelioClientIp
  if (cached) return cached
  const ip = resolveEventIp(event)
  event.context.micelioClientIp = ip
  return ip
}

function resolveEventIp(event: H3Event): string {
  const config = useRuntimeConfig(event)
  const peer = event.node.req.socket?.remoteAddress
  const internal = internalClientIp(
    peer,
    getRequestHeader(event, INTERNAL_IP_HEADER),
    getRequestHeader(event, INTERNAL_NONCE_HEADER),
    INTERNAL_NONCE,
  )
  Reflect.deleteProperty(event.node.req.headers, INTERNAL_IP_HEADER)
  Reflect.deleteProperty(event.node.req.headers, INTERNAL_NONCE_HEADER)
  if (internal) return internal
  const header = getRequestHeader(event, String(config.proxyIpHeader || 'x-forwarded-for'))
  return resolveClientIp(trustProxy(config.trustProxy), peer, header).ip
}

/**
 * Counts one attempt in `bucket` for `key` and throws a 429 when the bucket is full.
 *
 * @remarks
 * The counts are in memory (docs/security.md): they reset on a restart and are not shared between instances. `key` is a visitor's address bucket (`ipBucket`: an IPv6 address counts by its /64), an email address for the email limit, or a fixed word for the global one. The limits of each bucket are in `RATE_LIMITS`. On a 429 the response carries `Retry-After` with the seconds left in the window, and the hit is logged as `limit.rate` with the bucket as `cause`.
 */
export function assertRateLimit(event: H3Event, bucket: keyof typeof RATE_LIMITS, key: string): void {
  const result = limiter.consume(`${bucket}:${key}`, RATE_LIMITS[bucket])
  if (result.allowed) return
  setHeader(event, 'Retry-After', result.retryAfterSeconds)
  logWarn('limit.rate', 'Rate limit reached', { event, cause: bucket })
  throw problem('tooManyRequests')
}

/** Longest `Retry-After` echoed to the browser, whatever the CMS says. */
const MAX_RETRY_AFTER_SECONDS = 3600

/** Whether an error from a CMS call is a 429, read from `response.status` or from `statusCode`. */
export function isUpstreamRateLimit(error: unknown): boolean {
  const upstream = asUpstreamError(error)
  return (upstream.response?.status ?? upstream.statusCode) === 429
}

/** Copies the CMS's `Retry-After` (validated, clamped) onto the response. */
export function copyRetryAfter(event: H3Event, error: unknown): void {
  const retryAfter = Number(asUpstreamError(error).response?.headers?.get('retry-after'))
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    setHeader(event, 'Retry-After', Math.min(Math.ceil(retryAfter), MAX_RETRY_AFTER_SECONDS))
  }
}

/**
 * Passes a 429 of the CMS on to the browser with its `Retry-After`, as the
 * route's own limit does, and never cacheable. No-op for any other error.
 */
export function rethrowUpstreamRateLimit(event: H3Event, error: unknown): void {
  if (!isUpstreamRateLimit(error)) return
  copyRetryAfter(event, error)
  setHeader(event, 'Cache-Control', 'no-store')
  throw problem('tooManyRequests')
}

/** A degraded answer given because the CMS limited us must not be cached. */
export function noStoreOnUpstreamRateLimit(event: H3Event, error: unknown): void {
  if (isUpstreamRateLimit(error)) setHeader(event, 'Cache-Control', 'no-store')
}
