import { cameThroughCloudflare, requireCloudflare } from '@/lib/cloudflare'
import { cookieOptions } from '@/lib/supabase/cookie-options'
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// 1. With REQUIRE_CLOUDFLARE=1, turns away every request that did not come through Cloudflare, such as
//    one sent straight to the *.up.railway.app address (bypassing Cloudflare's protection).
// 2. On /admin and /api/labels, refreshes the Supabase session cookies and sends signed-out visitors to
//    /admin/login. This is an optimistic check only; pages re-verify via requireRole().
export async function proxy(request: NextRequest) {
  if (requireCloudflare() && !cameThroughCloudflare(request.headers)) {
    return new NextResponse('Forbidden', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } })
  }
  const { pathname } = request.nextUrl
  if (!isAdminPath(pathname)) return NextResponse.next()

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) {
    return new NextResponse('Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.', {
      status: 500,
    })
  }

  let response = NextResponse.next({ request })
  const supabase = createServerClient(url, anonKey, {
    cookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
      },
    },
  })

  const { data } = await supabase.auth.getClaims()
  // The label route answers 401 itself instead of redirecting to the login page.
  // /admin/login/lenke is where the login e-mail's link lands (signed out by definition).
  const isPublic =
    pathname === '/admin/login' || pathname === '/admin/login/lenke' || pathname.startsWith('/api/labels/')

  if (!data?.claims && !isPublic) {
    const redirectUrl = request.nextUrl.clone()
    redirectUrl.pathname = '/admin/login'
    redirectUrl.search = ''
    const redirectResponse = NextResponse.redirect(redirectUrl)
    response.cookies.getAll().forEach((c) => redirectResponse.cookies.set(c))
    return redirectResponse
  }
  return response
}

// The paths the previous matcher ('/admin/:path*', '/api/labels/:path*') covered.
function isAdminPath(pathname: string): boolean {
  return /^\/(admin|api\/labels)(\/|$)/.test(pathname)
}

export const config = {
  // Every request except build assets (hashed JS/CSS and optimized images), which hold nothing to protect.
  matcher: ['/((?!_next/static|_next/image).*)'],
}
