export type ChatRole = "user" | "assistant"

export type ChatToolUse = {
  id: string
  server: string
  name: string
  arguments: string
  status: "running" | "done" | "error"
  preview: string
  images?: string[]
}

export type ChatMessage = {
  id: string
  role: ChatRole
  content: string
  tools?: ChatToolUse[]
}

export type ChatTurn = {
  role: ChatRole
  content: string
}

export type ChatSession = {
  id: string
  title: string
  updatedAt: number
  messages: ChatMessage[]
}

export type ChatStore = {
  activeId: string
  sessions: ChatSession[]
}
