"use client"

import { LogOut } from "lucide-react"
import Link from "next/link"
import { useEffect, useState, type FormEvent } from "react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { accountUsage, browserAccount, signOutAndLeave } from "@/lib/supabase/account"
import { browserSupabase } from "@/lib/supabase/client"
import { cn } from "@/lib/utils"

const FALLBACK = "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요."

export function AccountScreen() {
  const [email, setEmail] = useState<string | null>(null)
  const [chats, setChats] = useState(0)
  const [servers, setServers] = useState(0)
  const [lastSignIn, setLastSignIn] = useState<string | null>(null)
  const [lastChat, setLastChat] = useState<string | null>(null)
  const [phase, setPhase] = useState<"loading" | "ready" | "failed">("loading")
  const [reloadKey, setReloadKey] = useState(0)
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    let current = true
    void Promise.all([browserAccount(), accountUsage()]).then(([account, usage]) => {
      if (!current) return
      if (!account || !usage) {
        setPhase("failed")
        return
      }
      setEmail(account.email || "이메일 없음")
      setChats(usage.chats)
      setServers(usage.servers)
      setLastSignIn(usage.lastSignIn)
      setLastChat(usage.lastChat)
      setPhase("ready")
    })
    return () => {
      current = false
    }
  }, [reloadKey])

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setError(null)
    setNotice(null)
    if (password.length < 6) {
      setError("비밀번호는 6자 이상이어야 합니다.")
      return
    }
    if (password !== confirm) {
      setError("새 비밀번호가 서로 다릅니다.")
      return
    }
    const supabase = browserSupabase()
    if (!supabase) {
      setError("로그인 설정을 찾지 못했습니다.")
      return
    }
    setPending(true)
    const { error: updateError } = await supabase.auth.updateUser({ password })
    setPending(false)
    if (updateError) {
      setError(passwordErrorMessage(updateError.code))
      return
    }
    setPassword("")
    setConfirm("")
    setNotice("비밀번호를 바꿨습니다.")
  }

  async function signOut() {
    if (pending) return
    setError(null)
    setPending(true)
    const left = await signOutAndLeave()
    if (!left) {
      setPending(false)
      setError(FALLBACK)
    }
  }

  return (
    <div className="flex h-dvh min-h-0 flex-col bg-background text-foreground">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-sm font-medium">마이페이지</h1>
          <p className="truncate text-xs text-muted-foreground">계정과 비밀번호</p>
        </div>
        <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
          채팅
        </Link>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="로그아웃"
          disabled={pending}
          onClick={() => void signOut()}
        >
          <LogOut />
        </Button>
      </header>
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-8">
        {phase === "loading" ? <p className="text-sm text-muted-foreground">계정을 불러오는 중</p> : null}
        {phase === "failed" ? (
          <div className="space-y-3">
            <p className="text-sm text-destructive">계정을 불러오지 못했습니다.</p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPhase("loading")
                setReloadKey((value) => value + 1)
              }}
            >
              다시 시도
            </Button>
          </div>
        ) : null}
        {phase === "ready" ? (
          <>
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">이메일</p>
              <p className="truncate text-sm font-medium">{email}</p>
            </div>
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">마지막 로그인 일시</p>
              <p className="text-sm font-medium">
                <time dateTime={lastSignIn ?? undefined}>{formatWhen(lastSignIn)}</time>
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">대화 일시</p>
              <p className="text-sm font-medium">
                <time dateTime={lastChat ?? undefined}>{formatWhen(lastChat)}</time>
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-border px-3 py-2">
                <dt className="text-xs text-muted-foreground">대화</dt>
                <dd className="text-sm font-medium">{chats}건</dd>
              </div>
              <div className="rounded-lg border border-border px-3 py-2">
                <dt className="text-xs text-muted-foreground">MCP</dt>
                <dd className="text-sm font-medium">{servers}건</dd>
              </div>
            </dl>
            <form onSubmit={(event) => void changePassword(event)} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="new-password">새 비밀번호</Label>
                <Input
                  id="new-password"
                  name="new-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={password}
                  aria-invalid={error ? true : undefined}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-password">새 비밀번호 확인</Label>
                <Input
                  id="confirm-password"
                  name="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={confirm}
                  aria-invalid={error ? true : undefined}
                  onChange={(event) => setConfirm(event.target.value)}
                />
              </div>
              {error ? <p className="text-sm text-destructive">{error}</p> : null}
              {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
              <Button type="submit" className="w-full" disabled={pending}>
                {pending ? "처리 중" : "비밀번호 변경"}
              </Button>
            </form>
          </>
        ) : null}
        {phase !== "ready" && error ? <p className="text-sm text-destructive">{error}</p> : null}
      </main>
    </div>
  )
}

function formatWhen(value: string | null) {
  if (!value) return "없음"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "없음"
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date)
}

function passwordErrorMessage(code: string | undefined) {
  switch (code) {
    case "weak_password":
      return "비밀번호는 6자 이상이어야 합니다."
    case "same_password":
      return "지금 비밀번호와 다른 비밀번호를 입력해 주세요."
    case "reauthentication_needed":
      return "비밀번호를 바꾸려면 다시 로그인해 주세요."
    case "over_request_rate_limit":
      return "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요."
    default:
      return FALLBACK
  }
}
