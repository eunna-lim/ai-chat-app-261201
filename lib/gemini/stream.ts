import { BlockedError, UpstreamError } from "@/lib/gemini/errors"
import { consumeSseBuffer, chunksFromPayload, type ParsedChunk } from "@/lib/gemini/parse-sse"

export async function emitGeminiText(
  response: Response,
  onText: (text: string) => void,
  signal: AbortSignal,
): Promise<boolean> {
  const contentType = response.headers.get("content-type") ?? ""
  if (contentType.includes("application/json")) {
    return applyChunks(chunksFromPayload(await response.json()), onText, false)
  }

  if (!response.body) return false

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  let emitted = false

  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const consumed = consumeSseBuffer(buffer)
      buffer = consumed.rest
      emitted = applyChunks(consumed.chunks, onText, emitted)
    }

    if (!signal.aborted && buffer.trim()) {
      const flushed = consumeSseBuffer(`${buffer}\n`)
      emitted = applyChunks(flushed.chunks, onText, emitted)
    }
  } catch (error) {
    if (signal.aborted || (error instanceof Error && error.name === "AbortError")) {
      return emitted
    }
    throw error
  } finally {
    await reader.cancel().catch(() => undefined)
  }

  return emitted
}

function applyChunks(chunks: ParsedChunk[], onText: (text: string) => void, emitted: boolean): boolean {
  let seen = emitted
  for (const chunk of chunks) {
    if (chunk.type === "text") {
      seen = true
      onText(chunk.text)
      continue
    }
    if (chunk.type === "error") throw new UpstreamError()
    if (chunk.type === "blocked" && !seen) throw new BlockedError()
  }
  return seen
}
