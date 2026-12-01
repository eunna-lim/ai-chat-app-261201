import { BlockedError, UpstreamError } from "@/lib/gemini/errors"

export type GeminiCall = {
  name: string
  id: string
  args: Record<string, unknown>
}

export type GeminiTurn = {
  text: string
  calls: GeminiCall[]
  modelParts: Record<string, unknown>[]
  pendingSignature: string
}

export async function readGeminiTurn(
  response: Response,
  onText: (text: string) => void,
  signal: AbortSignal,
): Promise<GeminiTurn> {
  const turn: GeminiTurn = { text: "", calls: [], modelParts: [], pendingSignature: "" }
  const contentType = response.headers.get("content-type") ?? ""
  if (contentType.includes("application/json")) {
    const payload = await response.json()
    absorbPayload(payload, turn, onText)
    if (isBlockedPayload(payload) && turn.text.length === 0 && turn.calls.length === 0) throw new BlockedError()
    return turn
  }

  if (!response.body) return turn
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  let blocked = false

  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const consumed = consume(buffer)
      buffer = consumed.rest
      blocked = consumed.blocked || blocked
      for (const payload of consumed.payloads) absorbPayload(payload, turn, onText)
    }
    if (!signal.aborted && buffer.trim()) {
      const flushed = consume(`${buffer}\n`)
      blocked = flushed.blocked || blocked
      for (const payload of flushed.payloads) absorbPayload(payload, turn, onText)
    }
  } catch (error) {
    if (signal.aborted || (error instanceof Error && error.name === "AbortError")) return turn
    throw error
  } finally {
    await reader.cancel().catch(() => undefined)
  }

  if (blocked && turn.text.length === 0 && turn.calls.length === 0) throw new BlockedError()
  return turn
}

function consume(buffer: string) {
  const lines = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n")
  const rest = lines.pop() ?? ""
  const payloads: unknown[] = []
  let blocked = false
  for (const line of lines) {
    if (!line.startsWith("data:")) continue
    const raw = line.slice(5).trim()
    if (!raw || raw === "[DONE]") continue
    try {
      const payload = JSON.parse(raw) as unknown
      if (isErrorPayload(payload)) throw new UpstreamError()
      if (isBlockedPayload(payload)) blocked = true
      payloads.push(payload)
    } catch (error) {
      if (error instanceof UpstreamError) throw error
    }
  }
  return { payloads, rest, blocked }
}

function absorbPayload(payload: unknown, turn: GeminiTurn, onText: (text: string) => void) {
  if (Array.isArray(payload)) {
    for (const item of payload) absorbPayload(item, turn, onText)
    return
  }
  if (!payload || typeof payload !== "object") return
  const record = payload as Record<string, unknown>
  if (isErrorPayload(record)) throw new UpstreamError()
  const candidates = Array.isArray(record.candidates) ? record.candidates : []
  for (const candidate of candidates) absorbCandidate(candidate, turn, onText)
}

function absorbCandidate(candidate: unknown, turn: GeminiTurn, onText: (text: string) => void) {
  if (!candidate || typeof candidate !== "object") return
  const content = (candidate as { content?: unknown }).content
  if (content && typeof content === "object") {
    const parts = (content as { parts?: unknown }).parts
    if (Array.isArray(parts)) {
      for (const part of parts) absorbPart(part, turn, onText)
    }
  }
  const signature = signatureOf(candidate as Record<string, unknown>)
  if (signature) holdSignature(turn, signature)
}

function absorbPart(part: unknown, turn: GeminiTurn, onText: (text: string) => void) {
  if (!part || typeof part !== "object") return
  const record = part as Record<string, unknown>
  const call = functionCallOf(record)
  if (call) {
    const signature = signatureOf(record) || turn.pendingSignature
    turn.pendingSignature = ""
    const existing = findCall(turn, call)
    if (existing >= 0) {
      const current = turn.calls[existing]
      current.args = richerArgs(current.args, call.args)
      if (call.id) current.id = call.id
      const stored = functionPartAt(turn, existing)
      if (stored) {
        const functionCall = stored.functionCall as Record<string, unknown>
        functionCall.args = current.args
        if (current.id) functionCall.id = current.id
        if (signature) stored.thoughtSignature = signature
      }
      return
    }
    const functionCall: Record<string, unknown> = { name: call.name, args: call.args }
    if (call.id) functionCall.id = call.id
    const stored: Record<string, unknown> = { functionCall }
    if (signature) stored.thoughtSignature = signature
    turn.modelParts.push(stored)
    turn.calls.push(call)
    return
  }
  const signature = signatureOf(record)
  if (record.thought === true || (signature && typeof record.text !== "string")) {
    if (signature) holdSignature(turn, signature)
    return
  }
  if (typeof record.text !== "string" || record.text.length === 0) return
  turn.text += record.text
  onText(record.text)
  const last = turn.modelParts.at(-1)
  if (last && typeof last.text === "string" && !last.functionCall) {
    last.text = `${last.text}${record.text}`
    if (signature && typeof last.thoughtSignature !== "string") last.thoughtSignature = signature
    return
  }
  const stored: Record<string, unknown> = { text: record.text }
  if (signature) stored.thoughtSignature = signature
  turn.modelParts.push(stored)
}

function functionCallOf(part: Record<string, unknown>): GeminiCall | null {
  const raw = part.functionCall ?? part.function_call
  if (!raw || typeof raw !== "object") return null
  const call = raw as { name?: unknown; args?: unknown; id?: unknown }
  if (typeof call.name !== "string" || !call.name) return null
  const id = typeof call.id === "string" && call.id ? call.id : ""
  return { name: call.name, id, args: argsOf(call.args) }
}

function findCall(turn: GeminiTurn, call: GeminiCall) {
  if (call.id) {
    const byId = turn.calls.findIndex((item) => item.id === call.id)
    if (byId >= 0) return byId
  }
  return turn.calls.findIndex(
    (item) => item.name === call.name && (!item.id || !call.id || item.id === call.id) && relatedArgs(item.args, call.args),
  )
}

function functionPartAt(turn: GeminiTurn, index: number) {
  let seen = 0
  for (const part of turn.modelParts) {
    if (!part.functionCall || typeof part.functionCall !== "object") continue
    if (seen === index) return part
    seen += 1
  }
  return undefined
}

function holdSignature(turn: GeminiTurn, signature: string) {
  const open = turn.modelParts.find((part) => part.functionCall && typeof part.thoughtSignature !== "string")
  if (open) {
    open.thoughtSignature = signature
    return
  }
  if (turn.calls.length === 0) turn.pendingSignature = signature
}

function argsOf(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      return argsOf(JSON.parse(value) as unknown)
    } catch {
      return {}
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  return value as Record<string, unknown>
}

function relatedArgs(left: Record<string, unknown>, right: Record<string, unknown>) {
  if (Object.keys(left).length === 0 || Object.keys(right).length === 0) return true
  return containsArgs(left, right) || containsArgs(right, left)
}

function containsArgs(inner: Record<string, unknown>, outer: Record<string, unknown>) {
  return Object.entries(inner).every(([key, value]) => key in outer && stableValue(outer[key]) === stableValue(value))
}

function richerArgs(current: Record<string, unknown>, next: Record<string, unknown>) {
  const currentSize = Object.keys(current).length
  const nextSize = Object.keys(next).length
  if (nextSize !== currentSize) return nextSize > currentSize ? next : current
  return stableValue(next).length >= stableValue(current).length ? next : current
}

function stableValue(value: unknown) {
  try {
    return JSON.stringify(value)
  } catch {
    return ""
  }
}

function signatureOf(part: Record<string, unknown>) {
  const value = part.thoughtSignature ?? part.thought_signature
  return typeof value === "string" && value ? value : ""
}

function isErrorPayload(payload: unknown) {
  if (!payload || typeof payload !== "object") return false
  const record = payload as { error?: unknown; event_type?: unknown }
  return Boolean(record.error) || record.event_type === "error"
}

function isBlockedPayload(payload: unknown) {
  if (!payload || typeof payload !== "object") return false
  const record = payload as { promptFeedback?: { blockReason?: unknown }; candidates?: unknown }
  const reason = record.promptFeedback?.blockReason
  if (typeof reason === "string" && reason) return true
  if (!Array.isArray(record.candidates)) return false
  return record.candidates.some((candidate) => {
    if (!candidate || typeof candidate !== "object") return false
    const finish = (candidate as { finishReason?: unknown }).finishReason
    return finish === "SAFETY" || finish === "BLOCKLIST"
  })
}
