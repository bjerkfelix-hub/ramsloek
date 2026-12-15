import { BlockList, isIP, isIPv6 } from 'node:net'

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

// Cloudflare's published edge ranges (https://www.cloudflare.com/ips/, checked 2026-12-15).
const CLOUDFLARE_RANGES = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
  '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32',
  '2a06:98c0::/29', '2c0f:f248::/32',
]

const cloudflare = new BlockList()
for (const range of CLOUDFLARE_RANGES) {
  const [net, prefix] = range.split('/')
  cloudflare.addSubnet(net, Number(prefix), isIPv6(net) ? 'ipv6' : 'ipv4')
}

function isCloudflare(ip: string): boolean {
  const v = isIP(ip)
  return v !== 0 && cloudflare.check(ip, v === 6 ? 'ipv6' : 'ipv4')
}

/**
 * Client IP behind a proxy. The peer is x-real-ip if set, else the LAST x-forwarded-for entry (the proxy
 * appends the real peer; earlier entries are client-controlled), else 'unknown'. When that peer is a
 * Cloudflare edge, the visitor is cf-connecting-ip; the header is ignored from anyone else, so a request
 * that bypasses Cloudflare cannot pick its own rate-limit key.
 */
export function clientIp(headers: { get(name: string): string | null }): string {
  const peer = proxyPeer(headers)
  if (isCloudflare(peer)) {
    const visitor = headers.get('cf-connecting-ip')?.trim()
    if (visitor && isIP(visitor)) return visitor
  }
  return peer
}

function proxyPeer(headers: { get(name: string): string | null }): string {
  const real = headers.get('x-real-ip')?.trim()
  if (real) return real
  const parts = (headers.get('x-forwarded-for') ?? '').split(',').map((p) => p.trim()).filter(Boolean)
  return parts[parts.length - 1] ?? 'unknown'
}
