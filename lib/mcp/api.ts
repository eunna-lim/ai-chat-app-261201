import { MCP_CONNECT_MESSAGE, MCP_REQUEST_MESSAGE, knownMcpMessage } from "@/lib/mcp/messages"
import type { McpCatalog, McpServerRecord, McpTestRequest } from "@/lib/mcp/types"

export type McpApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; aborted: boolean; message: string; detail: string | null }

export function connectMcpServer(server: McpServerRecord, headers: Record<string, string>, signal: AbortSignal) {
  return postMcp<{ serverLabel: string | null; instructions: string | null }>(
    { action: "connect", server, ...(Object.keys(headers).length > 0 ? { headers } : {}) },
    signal,
    MCP_CONNECT_MESSAGE,
  )
}

export function disconnectMcpServer(id: string, signal: AbortSignal) {
  return postMcp<{ disconnected: true }>({ action: "disconnect", id }, signal, MCP_REQUEST_MESSAGE)
}

export function loadMcpSessions(signal: AbortSignal) {
  return readMcp<{ ids: string[] }>("/api/mcp", signal)
}

export function loadMcpCatalog(id: string, signal: AbortSignal) {
  return postMcp<McpCatalog>({ action: "catalog", id }, signal, MCP_REQUEST_MESSAGE)
}

export function runMcpTest(id: string, request: McpTestRequest, signal: AbortSignal) {
  return postMcp<{ result: unknown }>({ action: "test", id, request }, signal, MCP_REQUEST_MESSAGE)
}

async function readMcp<T>(path: string, signal: AbortSignal): Promise<McpApiResult<T>> {
  try {
    const response = await fetch(path, { signal, cache: "no-store" })
    return parseResponse<T>(response, MCP_REQUEST_MESSAGE)
  } catch (error) {
    if (isAbort(error)) return { ok: false, aborted: true, message: "", detail: null }
    return { ok: false, aborted: false, message: MCP_REQUEST_MESSAGE, detail: null }
  }
}

async function postMcp<T>(body: unknown, signal: AbortSignal, fallback: string): Promise<McpApiResult<T>> {
  try {
    const response = await fetch("/api/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
      cache: "no-store",
    })
    return parseResponse<T>(response, fallback)
  } catch (error) {
    if (isAbort(error)) return { ok: false, aborted: true, message: "", detail: null }
    return { ok: false, aborted: false, message: fallback, detail: null }
  }
}

async function parseResponse<T>(response: Response, fallback: string): Promise<McpApiResult<T>> {
  if (response.status === 204) return { ok: false, aborted: true, message: "", detail: null }
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  if (!response.ok) {
    const error = body && typeof body === "object" ? (body as { message?: unknown; detail?: unknown }) : {}
    return {
      ok: false,
      aborted: false,
      message: knownMcpMessage(error.message, fallback),
      detail: typeof error.detail === "string" ? error.detail.slice(0, 300) : null,
    }
  }
  return { ok: true, data: body as T }
}

function isAbort(error: unknown) {
  return error instanceof Error && error.name === "AbortError"
}
