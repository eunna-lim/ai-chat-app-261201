import type { Metadata } from "next"
import { Suspense } from "react"
import { AuthForm } from "@/components/auth/auth-form"

export const metadata: Metadata = {
  title: "로그인",
  description: "이메일로 로그인합니다.",
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>
}) {
  return (
    <Suspense fallback={<AuthForm mode="login" />}>
      <ConfirmedLogin searchParams={searchParams} />
    </Suspense>
  )
}

async function ConfirmedLogin({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>
}) {
  const query = await searchParams
  const error = query.error
  const confirmFailed = error === "confirm" || (Array.isArray(error) && error.includes("confirm"))
  return <AuthForm mode="login" confirmFailed={confirmFailed} />
}
