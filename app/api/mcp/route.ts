import { connection } from "next/server"
import { isHeaderName, sanitizeServer } from "@/lib/mcp/config"
import {
  MCP_AUTH_MESSAGE,
  MCP_CONNECT_MESSAGE,
  MCP_INVALID_MESSAGE,
  MCP_NOT_CONNECTED_MESSAGE,
  MCP_REQUEST_MESSAGE,
  redactDetail,
} from "@/lib/mcp/messages"
import { catalogMcp, connectMcp, connectedIds, disconnectMcp, McpNotConnected, McpRequestError, testMcp } from "@/lib/mcp/session"
import type { McpTestRequest } from "@/lib/mcp/types"
import { requireUser } from "@/lib/supabase/server"

export const maxDuration = 60

const MAX_BODY = 200_000

export async function GET() {
  await connection()
  if (!(await requireUser())) return mcpError(401, MCP_AUTH_MESSAGE)
  return Response.json({ ids: connectedIds() })
}

export async function POST(request: Request) {
  await connection()
  if (!(await requireUser())) return mcpError(401, MCP_AUTH_MESSAGE)
  const length = Number(request.headers.get("content-length") ?? 0)
  if (length > MAX_BODY) return mcpError(400, MCP_INVALID_MESSAGE)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return mcpError(400, MCP_INVALID_MESSAGE)
  }
  if (!body || typeof body !== "object" || !("action" in body)) return mcpError(400, MCP_INVALID_MESSAGE)

  try {
    if (body.action === "connect") {
      const server = sanitizeServer("server" in body ? body.server : null)
      if (!server) return mcpError(400, MCP_INVALID_MESSAGE)
      const headers = parseHeaders("headers" in body ? body.headers : undefined)
      if (!headers) return mcpError(400, MCP_INVALID_MESSAGE)
      const info = await connectMcp(server, request.signal, headers)
      return Response.json(info)
    }
    if (body.action === "disconnect") {
      const id = idOf(body)
      if (!id) return mcpError(400, MCP_INVALID_MESSAGE)
      await disconnectMcp(id)
      return Response.json({ disconnected: true })
    }
    if (body.action === "catalog") {
      const id = idOf(body)
      if (!id) return mcpError(400, MCP_INVALID_MESSAGE)
      return Response.json(await catalogMcp(id, request.signal))
    }
    if (body.action === "test") {
      const id = idOf(body)
      const test = parseTest("request" in body ? body.request : null)
      if (!id || !test) return mcpError(400, MCP_INVALID_MESSAGE)
      return Response.json({ result: await testMcp(id, test, request.signal) })
    }
    return mcpError(400, MCP_INVALID_MESSAGE)
  } catch (error) {
    if (request.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
      return new Response(null, { status: 204 })
    }
    if (error instanceof McpNotConnected) return mcpError(409, MCP_NOT_CONNECTED_MESSAGE)
    if (error instanceof McpRequestError) {
      const message = body.action === "connect" ? MCP_CONNECT_MESSAGE : MCP_REQUEST_MESSAGE
      return mcpError(502, message, error.detail)
    }
    return mcpError(502, body.action === "connect" ? MCP_CONNECT_MESSAGE : MCP_REQUEST_MESSAGE)
  }
}

function parseHeaders(value: unknown): Record<string, string> | null {
  if (value == null) return {}
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const entries = Object.entries(value)
  if (entries.length > 20) return null
  const headers: Record<string, string> = {}
  for (const [key, item] of entries) {
    const name = key.trim()
    if (!isHeaderName(name) || typeof item !== "string") return null
    const text = item.trim()
    if (!text || text.length > 4000 || /[\r\n\0]/.test(text)) return null
    headers[name] = text
  }
  return headers
}

function idOf(body: object) {
  if (!("id" in body) || typeof body.id !== "string") return null
  return /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null
}

function parseTest(value: unknown): McpTestRequest | null {
  if (!value || typeof value !== "object" || !("kind" in value)) return null
  if (value.kind === "tool") {
    if (!("name" in value) || typeof value.name !== "string" || !value.name || value.name.length > 200) return null
    const args = "arguments" in value ? value.arguments : {}
    if (!args || typeof args !== "object" || Array.isArray(args)) return null
    return { kind: "tool", name: value.name, arguments: args as Record<string, unknown> }
  }
  if (value.kind === "prompt") {
    if (!("name" in value) || typeof value.name !== "string" || !value.name || value.name.length > 200) return null
    const args = "arguments" in value ? value.arguments : {}
    if (!args || typeof args !== "object" || Array.isArray(args)) return null
    const arguments_: Record<string, string> = {}
    for (const [key, item] of Object.entries(args)) {
      if (!key || key.length > 200 || typeof item !== "string" || item.length > 20_000) return null
      arguments_[key] = item
    }
    return { kind: "prompt", name: value.name, arguments: arguments_ }
  }
  if (value.kind === "resource") {
    if (!("uri" in value) || typeof value.uri !== "string") return null
    const uri = value.uri.trim()
    if (!uri || uri.length > 2000) return null
    return { kind: "resource", uri }
  }
  return null
}

function mcpError(status: number, message: string, detail?: string | null) {
  return Response.json({ message, detail: detail ? redactDetail(detail) : null }, { status })
}
