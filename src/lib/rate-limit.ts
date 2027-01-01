import { isIP } from 'node:net'
import { isCloudflare, proxyPeer } from './cloudflare'

const MAX_KEYS = 5000

/** Fixed-window in-memory rate limiter (per process; good enough for a single small instance). */
export function createRateLimiter({
  max,
  windowMs,
  now = Date.now,
  maxKeys = MAX_KEYS,
}: {
  max: number
  windowMs: number
  now?: () => number
  maxKeys?: number
}) {
  const hits = new Map<string, { count: number; resetAt: number }>()

  return {
    /** Counts an attempt for `key`; returns false once more than `max` attempts fall in the window. */
    attempt(key: string): boolean {
      const t = now()
      const entry = hits.get(key)
      if (!entry || entry.resetAt <= t) {
        hits.delete(key)
        if (hits.size >= maxKeys) {
          for (const [k, v] of hits) if (v.resetAt <= t) hits.delete(k)
          // Still full: drop the oldest entries (Map keeps insertion order).
          for (const k of hits.keys()) {
            if (hits.size < maxKeys) break
            hits.delete(k)
          }
        }
        hits.set(key, { count: 1, resetAt: t + windowMs })
        return true
      }
      entry.count += 1
      return entry.count <= max
    },
    size: () => hits.size,
  }
}

/**
 * Client IP behind a proxy: the proxy peer (see proxyPeer). When that peer is a Cloudflare edge, the
 * visitor is cf-connecting-ip; the header is ignored from anyone else, so a request that bypasses
 * Cloudflare cannot pick its own rate-limit key.
 */
export function clientIp(headers: { get(name: string): string | null }): string {
  const peer = proxyPeer(headers)
  if (isCloudflare(peer)) {
    const visitor = headers.get('cf-connecting-ip')?.trim()
    if (visitor && isIP(visitor)) return visitor
  }
  return peer
}
