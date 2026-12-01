import type { ChatTurn } from "@/lib/chat/types"

export type GeminiContent = {
  role: "user" | "model"
  parts: Record<string, unknown>[]
}

export function toGeminiContents(messages: ChatTurn[]): GeminiContent[] | null {
  const contents: GeminiContent[] = []

  for (const message of messages) {
    const role = message.role === "assistant" ? "model" : "user"
    const previous = contents.at(-1)
    if (previous && previous.role === role) {
      const previousText = typeof previous.parts[0]?.text === "string" ? previous.parts[0].text : ""
      previous.parts[0] = { text: `${previousText}\n\n${message.content}` }
      continue
    }
    contents.push({ role, parts: [{ text: message.content }] })
  }

  while (contents[0]?.role === "model") contents.shift()
  if (contents.length === 0 || contents.at(-1)?.role !== "user") return null
  return contents
}
