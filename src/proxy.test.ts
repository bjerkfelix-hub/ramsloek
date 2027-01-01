import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { config, proxy } from './proxy'

const req = (path: string, headers: Record<string, string> = {}) =>
  new NextRequest(new URL(path, 'https://xn--ramslk-fya.no'), { headers })

// NextResponse.next() marks the request as passed on to the app.
const passedOn = (res: Response) => res.headers.get('x-middleware-next') === '1'

afterEach(() => vi.unstubAllEnvs())

describe('proxy: Cloudflare requirement', () => {
  it('lets every request through when REQUIRE_CLOUDFLARE is not set', async () => {
    vi.stubEnv('REQUIRE_CLOUDFLARE', '')
    expect(passedOn(await proxy(req('/', { 'x-real-ip': '203.0.113.7' })))).toBe(true)
  })

  it('turns away a request that bypassed Cloudflare when REQUIRE_CLOUDFLARE=1', async () => {
    vi.stubEnv('REQUIRE_CLOUDFLARE', '1')
    for (const path of ['/', '/en', '/admin/login']) {
      const res = await proxy(req(path, { 'x-real-ip': '203.0.113.7', 'cf-connecting-ip': '172.68.1.2' }))
      expect(res.status).toBe(403)
    }
  })

  it('lets a request from a Cloudflare edge through when REQUIRE_CLOUDFLARE=1', async () => {
    vi.stubEnv('REQUIRE_CLOUDFLARE', '1')
    expect(passedOn(await proxy(req('/en', { 'x-real-ip': '172.68.1.2' })))).toBe(true)
  })
})

describe('proxy: admin session check', () => {
  it('runs only on /admin and /api/labels, as before', async () => {
    vi.stubEnv('REQUIRE_CLOUDFLARE', '')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '')
    // Without Supabase settings the admin check answers 500, which shows that it ran.
    expect((await proxy(req('/admin'))).status).toBe(500)
    expect((await proxy(req('/admin/batches'))).status).toBe(500)
    expect((await proxy(req('/api/labels/abc'))).status).toBe(500)
    expect(passedOn(await proxy(req('/')))).toBe(true)
    expect(passedOn(await proxy(req('/administrasjon')))).toBe(true)
    expect(passedOn(await proxy(req('/api/receipts/1')))).toBe(true)
  })

  it('matches every path except build assets', () => {
    const re = new RegExp(`^${config.matcher[0]}$`)
    expect(re.test('/')).toBe(true)
    expect(re.test('/admin/login')).toBe(true)
    expect(re.test('/robots.txt')).toBe(true)
    expect(re.test('/_next/static/chunks/app.js')).toBe(false)
    expect(re.test('/_next/image')).toBe(false)
  })
})
