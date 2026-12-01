import "server-only"

import { EMPTY_RESPONSE_MESSAGE } from "@/lib/chat/errors"
import type { GeminiContent } from "@/lib/gemini/contents"
import { geminiParameters } from "@/lib/gemini/declarations"
import { geminiStreamUrl } from "@/lib/gemini/config"
import { UpstreamError } from "@/lib/gemini/errors"
import { fetchGeminiStream } from "@/lib/gemini/fetch-stream"
import { readGeminiTurn, type GeminiCall } from "@/lib/gemini/turn"
import { fitArguments } from "@/lib/mcp/fit-arguments"
import { callChatTool, listChatTools, McpNotConnected, type ChatToolSource } from "@/lib/mcp/session"
import { redactResultImages, resultImages } from "@/lib/mcp/result-media"

const MAX_ROUNDS = 3
const MAX_CALLS = 8

type BoundTool = ChatToolSource & { alias: string }

type ToolEvent = {
  type: "tool"
  id: string
  server: string
  name: string
  arguments: string
  status: "running" | "done" | "error"
  preview: string
  images?: string[]
}

type Send = (event: Record<string, unknown>) => void

export async function runChatStream(input: {
  contents: GeminiContent[]
  apiKey: string
  model: string
  signal: AbortSignal
  send: Send
}) {
  const bound = await bindTools(input.signal)
  const tools = bound.length > 0 ? [{ functionDeclarations: bound.map(declarationOf) }] : undefined
  const byAlias = new Map(bound.map((tool) => [tool.alias, tool]))
  const guide = bound.length > 0
  let contents = input.contents
  let emitted = false
  let toolAnswer = ""

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    if (input.signal.aborted) return
    let spoken = false
    const turn = await requestTurn(input, contents, tools, guide, (text) => {
      spoken = true
      emitted = true
      input.send({ type: "delta", text })
    }).catch((error: unknown) => {
      if (stopped(error, input.signal)) throw error
      if (toolAnswer) return null
      throw error
    })
    if (!turn) {
      deliverToolAnswer(input.send, toolAnswer)
      return
    }
    if (turn.calls.length === 0 || byAlias.size === 0) {
      finish(input.send, emitted || turn.text.length > 0)
      return
    }
    if (spoken) input.send({ type: "clear" })
    const responses = []
    for (const [index, call] of turn.calls.entries()) {
      if (input.signal.aborted) return
      const cardId = call.id || `round_${round}_${index}`
      if (index >= MAX_CALLS) {
        const preview = "한 번에 실행할 수 있는 도구 수를 넘겼습니다."
        input.send(toolEvent({ id: cardId, server: "MCP", name: call.name, arguments: argumentsTextOf(call.args), status: "error", preview }))
        responses.push(functionResponse(call, preview))
      } else {
        const outcome = await runCall(call, cardId, byAlias, input.signal, input.send)
        if (outcome.answer) toolAnswer = outcome.answer
        responses.push(outcome.response)
      }
      emitted = true
    }
    if (turn.modelParts.length === 0) break
    contents = [
      ...contents,
      { role: "model", parts: turn.modelParts },
      { role: "user", parts: responses },
    ]
  }

  if (input.signal.aborted) return
  let closingText = false
  const closing = await requestTurn(input, contents, undefined, guide, (text) => {
    closingText = true
    emitted = true
    input.send({ type: "delta", text })
  }).catch((error: unknown) => {
    if (stopped(error, input.signal)) throw error
    if (!closingText && toolAnswer) return null
    throw error
  })
  if (input.signal.aborted) return
  if (!closingText && toolAnswer) {
    deliverToolAnswer(input.send, toolAnswer)
    return
  }
  if (!closing) return
  if (!emitted && closing.text.length === 0) {
    input.send({ type: "delta", text: "도구 호출이 반복되어 여기서 멈췄습니다." })
  }
  input.send({ type: "done" })
}

async function bindTools(signal: AbortSignal) {
  try {
    const sources = await listChatTools(signal)
    const used = new Set<string>()
    return sources.map((tool, index) => {
      const alias = aliasOf(index, tool.name, used)
      used.add(alias)
      return { ...tool, alias }
    })
  } catch (error) {
    if (signal.aborted || (error instanceof Error && error.name === "AbortError")) throw error
    return []
  }
}

function declarationOf(tool: BoundTool) {
  const description = [`${tool.serverName}의 ${tool.name}`, tool.description].filter(Boolean).join(". ")
  return {
    name: tool.alias,
    description: description.slice(0, 800),
    parameters: geminiParameters(tool.inputSchema),
  }
}

function aliasOf(index: number, name: string, used: Set<string>) {
  if (/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(name) && !used.has(name)) return name
  const safe = name.replace(/[^A-Za-z0-9_]/g, "_").replace(/^[^A-Za-z_]+/, "")
  const body = safe ? safe.slice(0, 40) : "tool"
  const alias = `mcp_${index}_${body}`.slice(0, 64)
  return used.has(alias) ? `mcp_${index}_tool`.slice(0, 64) : alias
}

async function requestTurn(
  input: { apiKey: string; model: string; signal: AbortSignal },
  contents: GeminiContent[],
  tools: unknown,
  guide: boolean,
  onText: (text: string) => void,
) {
  const upstream = await fetchGeminiStream(
    geminiStreamUrl(input.model),
    input.apiKey,
    contents,
    input.signal,
    tools,
    guide,
  )
  if (!upstream.ok || !upstream.body) {
    await upstream.text().catch(() => "")
    throw new UpstreamError()
  }
  return readGeminiTurn(upstream, onText, input.signal)
}

async function runCall(
  call: GeminiCall,
  id: string,
  byAlias: Map<string, BoundTool>,
  signal: AbortSignal,
  send: Send,
) {
  const tool = byAlias.get(call.name)
  const args = tool ? fitArguments(tool.inputSchema, call.args) : call.args
  const argumentsText = argumentsTextOf(args)
  if (!tool) {
    send(toolEvent({ id, server: "MCP", name: call.name, arguments: argumentsText, status: "error", preview: "도구를 찾지 못했습니다." }))
    return { response: functionResponse(call, "도구를 찾지 못했습니다."), answer: "" }
  }
  send(toolEvent({ id, server: tool.serverName, name: tool.name, arguments: argumentsText, status: "running", preview: "" }))
  try {
    const called = await callChatTool(tool.serverId, tool.name, args, signal)
    const sent = argumentsTextOf(called.arguments)
    const preview = resultText(called.result, 500)
    const failed = isToolError(called.result)
    const images = failed ? undefined : toolImages(called.result)
    send(toolEvent({
      id,
      server: tool.serverName,
      name: tool.name,
      arguments: sent,
      status: failed ? "error" : "done",
      preview,
      ...(images ? { images } : {}),
    }))
    return {
      response: functionResponse(call, resultText(called.result, 8000)),
      answer: failed ? "" : preview,
    }
  } catch (error) {
    if (signal.aborted || (error instanceof Error && error.name === "AbortError")) throw error
    const preview = error instanceof McpNotConnected ? "서버에 연결되어 있지 않습니다." : "도구를 실행하지 못했습니다."
    send(toolEvent({ id, server: tool.serverName, name: tool.name, arguments: argumentsText, status: "error", preview }))
    return { response: functionResponse(call, preview), answer: "" }
  }
}

function functionResponse(call: GeminiCall, text: string) {
  const response: Record<string, unknown> = {
    name: call.name,
    response: { result: text },
  }
  if (call.id) response.id = call.id
  return { functionResponse: response }
}

function toolEvent(event: Omit<ToolEvent, "type">): ToolEvent {
  return { type: "tool", ...event }
}

function isToolError(value: unknown) {
  return Boolean(value && typeof value === "object" && (value as { isError?: unknown }).isError === true)
}

function toolImages(value: unknown) {
  const images = resultImages(value)
    .map((image) => image.src)
    .filter((src) => src.length <= 1_500_000)
    .slice(0, 2)
  return images.length > 0 ? images : undefined
}

function argumentsTextOf(args: Record<string, unknown>) {
  try {
    return JSON.stringify(args, null, 2).slice(0, 2000)
  } catch {
    return "{}"
  }
}

function resultText(value: unknown, limit: number) {
  const redacted = redactResultImages(value)
  const texts: string[] = []
  collectText(redacted, texts)
  const joined = texts.join("\n").trim()
  const body = joined || safeJson(redacted)
  return body.slice(0, limit) || "결과가 비어 있습니다."
}

function collectText(value: unknown, texts: string[]) {
  if (typeof value === "string") {
    const text = value.trim()
    if (text && text !== "[image]") texts.push(text)
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectText(item, texts)
    return
  }
  if (!value || typeof value !== "object") return
  const record = value as Record<string, unknown>
  if (typeof record.text === "string") texts.push(record.text)
  else {
    for (const item of Object.values(record)) collectText(item, texts)
  }
}

function safeJson(value: unknown) {
  try {
    return JSON.stringify(value)
  } catch {
    return ""
  }
}

function stopped(error: unknown, signal: AbortSignal) {
  return signal.aborted || (error instanceof Error && error.name === "AbortError")
}

function deliverToolAnswer(send: Send, answer: string) {
  send({ type: "delta", text: answer })
  send({ type: "done" })
}

function finish(send: Send, emitted: boolean) {
  if (emitted) send({ type: "done" })
  else send({ type: "error", code: "empty_response", message: EMPTY_RESPONSE_MESSAGE })
}
