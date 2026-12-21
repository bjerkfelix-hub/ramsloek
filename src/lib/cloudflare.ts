import { BlockList, isIP, isIPv6 } from 'node:net'

type Headers = { get(name: string): string | null }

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

export function isCloudflare(ip: string): boolean {
  const v = isIP(ip)
  return v !== 0 && cloudflare.check(ip, v === 6 ? 'ipv6' : 'ipv4')
}

/**
 * The address that connected to our hosting proxy (Railway): x-real-ip if set, else the LAST
 * x-forwarded-for entry (the proxy appends the real peer; earlier entries are client-controlled),
 * else 'unknown'.
 */
export function proxyPeer(headers: Headers): string {
  const real = headers.get('x-real-ip')?.trim()
  if (real) return real
  const parts = (headers.get('x-forwarded-for') ?? '').split(',').map((p) => p.trim()).filter(Boolean)
  return parts[parts.length - 1] ?? 'unknown'
}

/** True when the request reached the hosting proxy from a Cloudflare edge, i.e. it did not bypass Cloudflare. */
export function cameThroughCloudflare(headers: Headers): boolean {
  return isCloudflare(proxyPeer(headers))
}

/**
 * Whether to turn away requests that bypass Cloudflare (e.g. sent straight to the *.up.railway.app address).
 * Off unless REQUIRE_CLOUDFLARE=1, so local development and the e2e tests are unaffected.
 */
export function requireCloudflare(env: Record<string, string | undefined> = process.env): boolean {
  return env.REQUIRE_CLOUDFLARE === '1'
}
