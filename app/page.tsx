import { ChatScreen } from "@/components/chat/chat-screen"
import { readModelLabel } from "@/lib/gemini/config"

export default function Home() {
  return <ChatScreen model={readModelLabel()} />
}
