export type ParsedChunk =
  | { type: "text"; text: string }
  | { type: "blocked" }
  | { type: "error" }

export function chunksFromPayload(payload: unknown): ParsedChunk[] {
  if (Array.isArray(payload)) return payload.flatMap((item) => chunksFromPayload(item))
  if (!payload || typeof payload !== "object") return []

  const record = payload as Record<string, unknown>
  if (record.error || record.event_type === "error") return [{ type: "error" }]

  const delta = record.delta
  if (delta && typeof delta === "object") {
    const value = delta as { type?: unknown; text?: unknown }
    if (value.type === "text" && typeof value.text === "string" && value.text.length > 0) {
      return [{ type: "text", text: value.text }]
    }
    return []
  }

  if (Array.isArray(record.candidates) || record.promptFeedback) {
    return chunksFromCandidates(record)
  }

  return []
}

export function consumeSseBuffer(buffer: string): { chunks: ParsedChunk[]; rest: string } {
  const lines = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n")
  const rest = lines.pop() ?? ""
  const chunks: ParsedChunk[] = []

  for (const line of lines) {
    if (!line.startsWith("data:")) continue
    const raw = line.slice(5).trim()
    if (!raw || raw === "[DONE]") continue
    try {
      chunks.push(...chunksFromPayload(JSON.parse(raw)))
    } catch {
      continue
    }
  }

  return { chunks, rest }
}

function chunksFromCandidates(record: Record<string, unknown>): ParsedChunk[] {
  const texts: string[] = []
  let blocked = hasBlockReason(record.promptFeedback)
  const candidates = Array.isArray(record.candidates) ? record.candidates : []

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object") continue
    const item = candidate as Record<string, unknown>
    if (item.finishReason === "SAFETY" || item.finishReason === "BLOCKLIST") blocked = true

    const content = item.content
    if (!content || typeof content !== "object") continue
    const parts = (content as { parts?: unknown }).parts
    if (!Array.isArray(parts)) continue

    for (const part of parts) {
      if (!part || typeof part !== "object") continue
      const value = part as { text?: unknown; thought?: unknown }
      if (value.thought === true) continue
      if (typeof value.text === "string" && value.text.length > 0) texts.push(value.text)
    }
  }

  if (texts.length > 0) return [{ type: "text", text: texts.join("") }]
  if (blocked) return [{ type: "blocked" }]
  return []
}

function hasBlockReason(feedback: unknown): boolean {
  if (!feedback || typeof feedback !== "object") return false
  const reason = (feedback as { blockReason?: unknown }).blockReason
  return typeof reason === "string" && reason.length > 0
}
