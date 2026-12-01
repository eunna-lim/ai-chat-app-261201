"use client"

import Link from "next/link"
import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { browserSupabase } from "@/lib/supabase/client"
import { leave } from "@/lib/supabase/account"

const FALLBACK = "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요."

export function AuthForm({ mode, confirmFailed = false }: { mode: "login" | "signup"; confirmFailed?: boolean }) {
  const login = mode === "login"
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(
    confirmFailed ? "확인 링크가 만료되었거나 올바르지 않습니다. 다시 시도해 주세요." : null,
  )
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setError(null)
    setNotice(null)
    const nextEmail = email.trim()
    if (!nextEmail || password.length < 6) {
      setError(password.length < 6 ? "비밀번호는 6자 이상이어야 합니다." : "이메일을 입력해 주세요.")
      return
    }
    const supabase = browserSupabase()
    if (!supabase) {
      setError("로그인 설정을 찾지 못했습니다.")
      return
    }
    setPending(true)
    if (login) {
      const { error: signError } = await supabase.auth.signInWithPassword({
        email: nextEmail,
        password,
      })
      if (signError) {
        setPending(false)
        setError(authErrorMessage(signError.code))
        return
      }
      leave("/")
      return
    }

    const { data, error: signError } = await supabase.auth.signUp({
      email: nextEmail,
      password,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    })
    if (signError) {
      setPending(false)
      setError(authErrorMessage(signError.code))
      return
    }
    if (data.session) {
      leave("/")
      return
    }
    setPending(false)
    setNotice("확인 메일을 보냈습니다. 메일의 링크로 들어오면 채팅을 사용할 수 있습니다.")
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 text-foreground">
      <form onSubmit={(event) => void submit(event)} className="w-full max-w-sm space-y-4 rounded-lg border border-border p-6">
        <div className="space-y-1">
          <h1 className="text-base font-medium">{login ? "로그인" : "회원가입"}</h1>
          <p className="text-sm text-muted-foreground">
            {login ? "이메일과 비밀번호로 들어갑니다." : "가입한 뒤 확인 메일로 로그인합니다."}
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">이메일</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            aria-invalid={error ? true : undefined}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">비밀번호</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={login ? "current-password" : "new-password"}
            required
            minLength={6}
            value={password}
            aria-invalid={error ? true : undefined}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "처리 중" : login ? "로그인" : "회원가입"}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          {login ? (
            <Link href="/signup" className="underline-offset-4 hover:underline">
              계정이 없으면 회원가입
            </Link>
          ) : (
            <Link href="/login" className="underline-offset-4 hover:underline">
              이미 계정이 있으면 로그인
            </Link>
          )}
        </p>
      </form>
    </main>
  )
}

function authErrorMessage(code: string | undefined) {
  switch (code) {
    case "invalid_credentials":
      return "이메일 또는 비밀번호가 올바르지 않습니다."
    case "email_not_confirmed":
      return "이메일 확인을 끝낸 뒤 로그인해 주세요."
    case "email_exists":
    case "user_already_exists":
      return "이미 가입한 이메일입니다. 로그인해 주세요."
    case "weak_password":
      return "비밀번호는 6자 이상이어야 합니다."
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요."
    case "email_address_invalid":
      return "이메일 주소가 올바르지 않습니다."
    case "email_provider_disabled":
    case "signup_disabled":
      return "이메일 가입이 꺼져 있습니다."
    default:
      return FALLBACK
  }
}
