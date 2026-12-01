import { knownChatError, STREAM_ERROR_MESSAGE } from "@/lib/chat/errors"
import type { ChatToolUse } from "@/lib/chat/types"

export async function readChatEvents(
  response: Response,
  signal: AbortSignal,
  onDelta: (text: string) => void,
  onTool: (tool: ChatToolUse) => void,
  onClear: () => void,
): Promise<"done" | "aborted" | "empty"> {
  if (signal.aborted) return "aborted"

  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null)
    throw new Error(knownChatError(payload) ?? STREAM_ERROR_MESSAGE)
  }

  if (!response.body) throw new Error(STREAM_ERROR_MESSAGE)

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  let emitted = false

  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n").replace(/\r/g, "\n")
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        const result = takeLine(line, onDelta, onTool, onClear)
        if (result === "done") return emitted ? "done" : "empty"
        if (result === "delta") emitted = true
      }
    }
  } catch (error) {
    if (signal.aborted || (error instanceof Error && error.name === "AbortError")) return "aborted"
    throw error
  } finally {
    await reader.cancel().catch(() => undefined)
  }

  if (signal.aborted) return "aborted"
  return emitted ? "done" : "empty"
}

function takeLine(
  line: string,
  onDelta: (text: string) => void,
  onTool: (tool: ChatToolUse) => void,
  onClear: () => void,
): "delta" | "done" | "skip" {
  if (!line.startsWith("data:")) return "skip"
  const raw = line.slice(5).trim()
  if (!raw) return "skip"

  let event: unknown
  try {
    event = JSON.parse(raw)
  } catch {
    throw new Error(STREAM_ERROR_MESSAGE)
  }

  if (!event || typeof event !== "object") return "skip"
  const record = event as { type?: unknown; text?: unknown; message?: unknown }
  if (record.type === "delta" && typeof record.text === "string" && record.text.length > 0) {
    onDelta(record.text)
    return "delta"
  }
  if (record.type === "clear") {
    onClear()
    return "skip"
  }
  if (record.type === "tool") {
    const tool = toolFrom(record)
    if (tool) onTool(tool)
    return tool ? "delta" : "skip"
  }
  if (record.type === "error") {
    throw new Error(knownChatError(event) ?? STREAM_ERROR_MESSAGE)
  }
  if (record.type === "done") return "done"
  return "skip"
}

function toolFrom(value: object): ChatToolUse | null {
  const record = value as Partial<ChatToolUse> & { type?: unknown }
  if (typeof record.id !== "string" || !record.id || record.id.length > 200) return null
  if (typeof record.name !== "string" || !record.name || record.name.length > 200) return null
  if (record.status !== "running" && record.status !== "done" && record.status !== "error") return null
  const images = imageSrcs(record.images)
  return {
    id: record.id,
    server: typeof record.server === "string" ? record.server.slice(0, 80) : "MCP",
    name: record.name,
    arguments: typeof record.arguments === "string" ? record.arguments.slice(0, 2000) : "",
    status: record.status,
    preview: typeof record.preview === "string" ? record.preview.slice(0, 2000) : "",
    ...(images ? { images } : {}),
  }
}

function imageSrcs(value: unknown) {
  if (!Array.isArray(value)) return null
  const images = value
    .filter((item): item is string => (
      typeof item === "string" &&
      item.length <= 1_500_000 &&
      /^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(item)
    ))
    .slice(0, 2)
  return images.length > 0 ? images : null
}
