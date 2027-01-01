import { describe, expect, it } from 'vitest'
import { cameThroughCloudflare, isCloudflare, proxyPeer, requireCloudflare } from './cloudflare'

const h = (o: Record<string, string>) => ({ get: (n: string) => o[n] ?? null })

describe('isCloudflare', () => {
  it('recognises Cloudflare edge addresses, IPv4 and IPv6', () => {
    expect(isCloudflare('172.68.1.2')).toBe(true)
    expect(isCloudflare('2606:4700:10::1')).toBe(true)
  })
  it('rejects other addresses and non-addresses', () => {
    expect(isCloudflare('203.0.113.7')).toBe(false)
    expect(isCloudflare('unknown')).toBe(false)
    expect(isCloudflare('')).toBe(false)
  })
})

describe('proxyPeer', () => {
  it('prefers x-real-ip, else the last x-forwarded-for entry', () => {
    expect(proxyPeer(h({ 'x-real-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' }))).toBe('1.1.1.1')
    expect(proxyPeer(h({ 'x-forwarded-for': '6.6.6.6, 203.0.113.7' }))).toBe('203.0.113.7')
    expect(proxyPeer(h({}))).toBe('unknown')
  })
})

describe('cameThroughCloudflare', () => {
  it('is true when the proxy peer is a Cloudflare edge', () => {
    expect(cameThroughCloudflare(h({ 'x-real-ip': '162.158.4.4' }))).toBe(true)
  })
  it('cannot be faked with client-set headers', () => {
    expect(cameThroughCloudflare(h({ 'x-real-ip': '203.0.113.7', 'cf-connecting-ip': '172.68.1.2' }))).toBe(false)
    expect(cameThroughCloudflare(h({ 'x-forwarded-for': '172.68.1.2, 203.0.113.7' }))).toBe(false)
    expect(cameThroughCloudflare(h({}))).toBe(false)
  })
})

describe('requireCloudflare', () => {
  it('is on only for REQUIRE_CLOUDFLARE=1', () => {
    expect(requireCloudflare({ REQUIRE_CLOUDFLARE: '1' })).toBe(true)
    expect(requireCloudflare({ REQUIRE_CLOUDFLARE: 'true' })).toBe(false)
    expect(requireCloudflare({})).toBe(false)
  })
})
