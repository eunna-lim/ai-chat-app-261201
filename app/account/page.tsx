import type { Metadata } from "next"
import { AccountScreen } from "@/components/auth/account-screen"

export const metadata: Metadata = {
  title: "마이페이지",
  description: "로그인한 계정과 비밀번호를 관리합니다.",
}

export default function AccountPage() {
  return <AccountScreen />
}
