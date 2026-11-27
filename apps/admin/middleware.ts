import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { type NextRequest, NextResponse } from 'next/server'
import { isDevOnlyEnvironment } from '@natural-intelligence/db/environment'

const PUBLIC_ROUTES = ['/login', '/auth/callback']

/** The one development-only route that renders without a session. It exists so
 *  the Cockpit's components can be photographed in states that are otherwise
 *  unphotographable — testing mode ON, and a failed switch read. */
const DEV_VISUAL_PREVIEW = '/dev/cockpit-visual'

export async function middleware(request: NextRequest) {
  // ── Development-only exemption ────────────────────────────────────────────
  //
  // THIS IS NOT A PRODUCTION AUTHENTICATION BYPASS, and it is worth being
  // precise about why, because it is the kind of line that deserves scrutiny.
  //
  //   · isDevOnlyEnvironment() fails closed: it refuses when VERCEL_ENV is
  //     'production', refuses when NODE_ENV is 'production' (which Vercel sets
  //     for PREVIEW builds too), and refuses an absent or unrecognised value.
  //     So in every deployed environment this branch is unreachable.
  //   · The page behind it independently returns notFound() under the same
  //     guard, and imports no database client at all — every value it renders
  //     is a literal in its own source.
  //
  // Two independent gates, both fail-closed, on a page with no data access.
  // Removing either one would still leave nothing to disclose.
  if (request.nextUrl.pathname === DEV_VISUAL_PREVIEW && isDevOnlyEnvironment()) {
    return NextResponse.next({ request })
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl
  const isPublic = PUBLIC_ROUTES.some(
    (r) => pathname === r || pathname.startsWith('/auth/')
  )

  // Helper: create a redirect response that carries any Supabase session
  // cookies written during getUser() — without this, stale tokens are never
  // cleared and the browser ends up in an infinite redirect loop.
  function redirectWithCookies(destination: string) {
    const url = request.nextUrl.clone()
    url.pathname = destination
    url.search = ''
    const response = NextResponse.redirect(url)
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      response.cookies.set(cookie.name, cookie.value, cookie as any)
    })
    return response
  }

  // No session → send to admin login
  if (!user && !isPublic) return redirectWithCookies('/login')

  // Role check happens in the protected layout (server component),
  // not here — avoids DB calls on every edge request.
  return supabaseResponse
}

export const config = {
  // Exclude /login and /auth/* from middleware — they must never be caught in
  // a redirect loop. Unauthenticated-to-login redirect is handled for all
  // other routes; login itself renders unconditionally.
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|login|auth|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
