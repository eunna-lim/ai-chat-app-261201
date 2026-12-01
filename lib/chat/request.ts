import type { ChatTurn } from "@/lib/chat/types"

const MAX_MESSAGES = 40
const MAX_CONTENT_LENGTH = 20_000

export function parseChatRequest(body: unknown): ChatTurn[] | null {
  if (!body || typeof body !== "object") return null
  const messages = (body as { messages?: unknown }).messages
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
    return null
  }

  const turns: ChatTurn[] = []
  for (const item of messages) {
    if (!item || typeof item !== "object") return null
    const role = (item as { role?: unknown }).role
    const content = (item as { content?: unknown }).content
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return null
    if (content.length > MAX_CONTENT_LENGTH) return null
    if (!content.trim()) continue
    turns.push({ role, content })
  }

  if (turns.length === 0 || turns.at(-1)?.role !== "user") return null
  return turns
}

export function contextMessages<T extends ChatTurn>(messages: T[]): ChatTurn[] {
  const sliced = messages.slice(-MAX_MESSAGES)
  while (sliced[0]?.role === "assistant") sliced.shift()
  return sliced.map(({ role, content }) => ({ role, content }))
}
