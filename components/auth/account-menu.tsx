"use client"

import { User } from "lucide-react"
import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function AccountMenu() {
  return (
    <Link
      href="/account"
      aria-label="마이페이지"
      className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}
    >
      <User />
    </Link>
  )
}
