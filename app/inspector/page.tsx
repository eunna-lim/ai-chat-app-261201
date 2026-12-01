import type { Metadata } from "next"
import { InspectorScreen } from "@/components/inspector/inspector-screen"

export const metadata: Metadata = {
  title: "MCP Inspector",
  description: "MCP 서버를 등록하고 도구, 프롬프트, 리소스를 확인합니다.",
}

export default function InspectorPage() {
  return <InspectorScreen />
}
