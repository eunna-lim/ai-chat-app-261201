import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { supabaseEnv } from "@/lib/supabase/env"

const PUBLIC_PATHS = new Set(["/login", "/signup"])

export async function proxy(request: NextRequest) {
  const env = supabaseEnv()
  if (!env) return NextResponse.next()

  let supabaseResponse = NextResponse.next({ request })
  let authCookies: { name: string; value: string; options: Parameters<typeof supabaseResponse.cookies.set>[2] }[] = []
  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value)
        })
        authCookies = cookiesToSet
        supabaseResponse = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options)
        })
        Object.entries(headers).forEach(([key, value]) => {
          supabaseResponse.headers.set(key, value)
        })
      },
    },
  })

  let signedIn = false
  try {
    const { data } = await supabase.auth.getClaims()
    signedIn = Boolean(data?.claims?.sub)
  } catch {
    signedIn = false
  }

  const path = request.nextUrl.pathname
  if (path.startsWith("/api/")) return supabaseResponse

  if (!signedIn && !isPublic(path)) {
    return carry(supabaseResponse, authCookies, NextResponse.redirect(new URL("/login", request.url)))
  }
  if (signedIn && (path === "/login" || path === "/signup")) {
    return carry(supabaseResponse, authCookies, NextResponse.redirect(new URL("/", request.url)))
  }
  return supabaseResponse
}

function isPublic(path: string) {
  return PUBLIC_PATHS.has(path) || path.startsWith("/auth/")
}

function carry(
  source: NextResponse,
  cookies: { name: string; value: string; options?: Parameters<NextResponse["cookies"]["set"]>[2] }[],
  target: NextResponse,
) {
  cookies.forEach(({ name, value, options }) => {
    target.cookies.set(name, value, options)
  })
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = source.headers.get(header)
    if (value) target.headers.set(header, value)
  }
  return target
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
}
