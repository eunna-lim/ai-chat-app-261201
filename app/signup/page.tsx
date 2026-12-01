import type { Metadata } from "next"
import { AuthForm } from "@/components/auth/auth-form"

export const metadata: Metadata = {
  title: "회원가입",
  description: "이메일로 회원가입합니다.",
}

export default function SignupPage() {
  return <AuthForm mode="signup" />
}
