import { NextResponse } from "next/server"
import type { EmailOtpType } from "@supabase/supabase-js"
import { serverSupabase } from "@/lib/supabase/server"

const OTP_TYPES = new Set<EmailOtpType>(["signup", "invite", "magiclink", "recovery", "email_change", "email"])

export async function GET(request: Request) {
  const url = new URL(request.url)
  const supabase = await serverSupabase()
  if (!supabase) return failed(url.origin)

  const code = url.searchParams.get("code")
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) return home(url.origin)
  }

  const tokenHash = url.searchParams.get("token_hash")
  const type = url.searchParams.get("type")
  if (tokenHash && isOtpType(type)) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
    if (!error) return home(url.origin)
  }

  return failed(url.origin)
}

function isOtpType(value: string | null): value is EmailOtpType {
  return value !== null && OTP_TYPES.has(value as EmailOtpType)
}

function home(origin: string) {
  return privateRedirect(new URL("/", origin))
}

function failed(origin: string) {
  return privateRedirect(new URL("/login?error=confirm", origin))
}

function privateRedirect(url: URL) {
  const response = NextResponse.redirect(url)
  response.headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate, max-age=0")
  response.headers.set("Expires", "0")
  response.headers.set("Pragma", "no-cache")
  return response
}
