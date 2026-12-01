import "server-only"
import { preservedImageText } from "@/lib/mcp/result-media"
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import { serverFingerprint } from "@/lib/mcp/config"
import { redactDetail } from "@/lib/mcp/messages"
import { createStdioTransport } from "@/lib/mcp/stdio-transport"
import type {
  McpCatalog,
  McpPromptInfo,
  McpResourceInfo,
  McpResourceTemplateInfo,
  McpServerRecord,
  McpTestRequest,
  McpToolInfo,
} from "@/lib/mcp/types"

const CONNECT_TIMEOUT = 45_000
const REQUEST_TIMEOUT = 30_000
const TOOL_TIMEOUT = 45_000

type LiveSession = {
  client: Client
  fingerprint: string
  headers: string
  serverName: string
}

type Slot = {
  sessions: Map<string, LiveSession>
  generation: Map<string, number>
}

const slot: Slot = globalThis.__aiChatMcp ?? { sessions: new Map(), generation: new Map() }
globalThis.__aiChatMcp = slot

export class McpNotConnected extends Error {}

export class McpRequestError extends Error {
  constructor(readonly detail: string | null) {
    super("mcp-request")
  }
}

export function connectedIds() {
  return [...slot.sessions.keys()]
}

export async function connectMcp(server: McpServerRecord, signal: AbortSignal, headers: Record<string, string> = {}) {
  const fingerprint = serverFingerprint(server)
  const headerMark = headerFingerprint(server.transport === "http" ? headers : {})
  const ticket = slot.generation.get(server.id) ?? 0
  const existing = slot.sessions.get(server.id)
  if (existing?.fingerprint === fingerprint && existing.headers === headerMark) {
    try {
      await existing.client.ping({ signal, timeout: 3_000 })
      return describe(existing.client)
    } catch (error) {
      if (isAbort(error, signal)) throw error
      await closeQuiet(existing.client)
      slot.sessions.delete(server.id)
    }
  } else if (existing) {
    await closeQuiet(existing.client)
    slot.sessions.delete(server.id)
  }

  const client = new Client({ name: "ai-chat-app", version: "0.1.0" })
  const opened = openTransport(server, server.transport === "http" ? headers : {})
  try {
    await client.connect(opened.transport, { signal, timeout: CONNECT_TIMEOUT })
    if (signal.aborted || (slot.generation.get(server.id) ?? 0) !== ticket) {
      await closeQuiet(client)
      throw abortError()
    }
    slot.sessions.set(server.id, { client, fingerprint, headers: headerMark, serverName: server.name })
    return describe(client)
  } catch (error) {
    await closeQuiet(client)
    if (isAbort(error, signal)) throw error
    throw new McpRequestError(redactDetail(`${errorText(error)} ${opened.stderr()}`))
  }
}

export async function disconnectMcp(id: string) {
  slot.generation.set(id, (slot.generation.get(id) ?? 0) + 1)
  const session = slot.sessions.get(id)
  slot.sessions.delete(id)
  if (session) await closeQuiet(session.client)
}

export async function catalogMcp(id: string, signal: AbortSignal): Promise<McpCatalog> {
  const client = requireSession(id)
  const options = { signal, timeout: REQUEST_TIMEOUT }
  const [tools, prompts, resources, templates] = await Promise.all([
    listSection(signal, () => client.listTools(undefined, options)),
    listSection(signal, () => client.listPrompts(undefined, options)),
    listSection(signal, () => client.listResources(undefined, options)),
    listSection(signal, () => client.listResourceTemplates(undefined, options)),
  ])
  return {
    tools: tools.items.flatMap(toolInfo),
    prompts: prompts.items.flatMap(promptInfo),
    resources: resources.items.flatMap(resourceInfo),
    resourceTemplates: templates.items.flatMap(templateInfo),
    errors: {
      tools: tools.error,
      prompts: prompts.error,
      resources: resources.error ?? templates.error,
    },
  }
}

export type ChatToolSource = {
  serverId: string
  serverName: string
  name: string
  description: string
  inputSchema: unknown
}

export async function listChatTools(signal: AbortSignal): Promise<ChatToolSource[]> {
  const found: ChatToolSource[] = []
  for (const [id, session] of slot.sessions) {
    if (signal.aborted) throw abortError()
    try {
      const listed = await session.client.listTools(undefined, { signal, timeout: REQUEST_TIMEOUT })
      const tools = Array.isArray(listed.tools) ? listed.tools : []
      for (const tool of tools) {
        if (!tool || typeof tool.name !== "string" || !tool.name) continue
        found.push({
          serverId: id,
          serverName: session.serverName || "MCP",
          name: tool.name,
          description: typeof tool.description === "string" ? tool.description : "",
          inputSchema: tool.inputSchema ?? { type: "object", properties: {} },
        })
        if (found.length >= 32) return found
      }
    } catch (error) {
      if (isAbort(error, signal)) throw error
    }
  }
  return found
}

export async function callChatTool(
  serverId: string,
  name: string,
  args: Record<string, unknown>,
  signal: AbortSignal,
) {
  const client = requireSession(serverId)
  const called = await invokeTool(client, name, args, { signal, timeout: TOOL_TIMEOUT })
  return { result: shrink(called.result), arguments: called.arguments }
}

export async function testMcp(id: string, request: McpTestRequest, signal: AbortSignal) {
  const client = requireSession(id)
  const options = { signal, timeout: REQUEST_TIMEOUT }
  try {
    if (request.kind === "tool") {
      const called = await invokeTool(client, request.name, request.arguments, { ...options, timeout: TOOL_TIMEOUT })
      return shrink(called.result)
    }
    if (request.kind === "prompt") {
      return shrink(await client.getPrompt({ name: request.name, arguments: request.arguments }, options))
    }
    return shrink(await client.readResource({ uri: request.uri }, options))
  } catch (error) {
    if (isAbort(error, signal)) throw error
    throw new McpRequestError(redactDetail(errorText(error)))
  }
}

async function invokeTool(
  client: Client,
  name: string,
  args: Record<string, unknown>,
  options: { signal: AbortSignal; timeout: number },
) {
  const first = await client.callTool({ name, arguments: args }, options)
  const dropped = rejectedArgumentKeys(first).filter((key) => Object.prototype.hasOwnProperty.call(args, key))
  if (dropped.length === 0) return { result: first, arguments: args }
  const next = { ...args }
  for (const key of dropped) delete next[key]
  return { result: await client.callTool({ name, arguments: next }, options), arguments: next }
}

function rejectedArgumentKeys(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return []
  if ((value as { isError?: unknown }).isError !== true) return []
  const text = textsOf(value).join("\n")
  if (!/additional or unevaluated properties/i.test(text)) return []
  return [...text.matchAll(/'\/([A-Za-z_][A-Za-z0-9_]*)'/g)].map((match) => match[1])
}

function textsOf(value: unknown): string[] {
  if (typeof value === "string") return [value]
  if (Array.isArray(value)) return value.flatMap(textsOf)
  if (!value || typeof value !== "object") return []
  return Object.values(value).flatMap(textsOf)
}

function requireSession(id: string) {
  const session = slot.sessions.get(id)
  if (!session) throw new McpNotConnected()
  return session.client
}

function openTransport(server: McpServerRecord, headers: Record<string, string>) {
  if (server.transport === "stdio") {
    const opened = createStdioTransport(server)
    return { transport: opened.transport, stderr: opened.stderr }
  }
  const requestHeaders = headerFingerprint(headers) === "[]" ? undefined : headers
  return {
    transport: new StreamableHTTPClientTransport(new URL(server.url), {
      requestInit: requestHeaders ? { headers: requestHeaders } : undefined,
    }),
    stderr: () => "",
  }
}

function headerFingerprint(headers: Record<string, string>) {
  return JSON.stringify(Object.entries(headers).sort(([left], [right]) => left.localeCompare(right)))
}

function describe(client: Client) {
  const version = client.getServerVersion()
  const instructions = client.getInstructions()?.slice(0, 500) ?? null
  const serverLabel = version ? `${version.name} ${version.version}`.trim() : null
  return { serverLabel, instructions }
}

async function listSection(
  signal: AbortSignal,
  read: () => Promise<unknown>,
): Promise<{ items: unknown[]; error: string | null }> {
  try {
    const result = await read()
    const record = result as { tools?: unknown[]; prompts?: unknown[]; resources?: unknown[]; resourceTemplates?: unknown[] }
    return {
      items: record.tools ?? record.prompts ?? record.resources ?? record.resourceTemplates ?? [],
      error: null,
    }
  } catch (error) {
    if (isAbort(error, signal)) throw error
    return { items: [], error: redactDetail(errorText(error)) }
  }
}

function toolInfo(value: unknown): McpToolInfo[] {
  if (!value || typeof value !== "object" || !("name" in value) || typeof value.name !== "string") return []
  const record = value as { name: string; description?: unknown; inputSchema?: unknown }
  return [{ name: record.name, description: text(record.description), inputSchema: cloneJson(record.inputSchema) }]
}

function promptInfo(value: unknown): McpPromptInfo[] {
  if (!value || typeof value !== "object" || !("name" in value) || typeof value.name !== "string") return []
  const record = value as { name: string; description?: unknown; arguments?: unknown }
  const args = Array.isArray(record.arguments) ? record.arguments.flatMap(argumentInfo) : []
  return [{ name: record.name, description: text(record.description), arguments: args }]
}

function argumentInfo(value: unknown) {
  if (!value || typeof value !== "object" || !("name" in value) || typeof value.name !== "string") return []
  const record = value as { name: string; description?: unknown; required?: unknown }
  return [{ name: record.name, description: text(record.description), required: record.required === true }]
}

function resourceInfo(value: unknown): McpResourceInfo[] {
  if (!value || typeof value !== "object" || !("uri" in value) || typeof value.uri !== "string") return []
  const record = value as { uri: string; name?: unknown; description?: unknown; mimeType?: unknown }
  return [{
    uri: record.uri,
    name: text(record.name) || record.uri,
    description: text(record.description),
    mimeType: text(record.mimeType),
  }]
}

function templateInfo(value: unknown): McpResourceTemplateInfo[] {
  if (!value || typeof value !== "object" || !("uriTemplate" in value) || typeof value.uriTemplate !== "string") return []
  const record = value as { uriTemplate: string; name?: unknown; description?: unknown }
  return [{ uriTemplate: record.uriTemplate, name: text(record.name) || record.uriTemplate, description: text(record.description) }]
}

function shrink(value: unknown) {
  const cloned = cloneJson(value) ?? { text: "결과를 표시할 수 없습니다." }
  return trimLarge(cloned)
}

function trimLarge(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(trimLarge)
  if (!value || typeof value !== "object") return value
  const record = value as Record<string, unknown>
  const next: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(record)) {
    if (typeof item === "string" && (key === "blob" || key === "text" || key === "data")) {
      const image = preservedImageText(item)
      if (image) {
        next[key] = image
        continue
      }
      if ((key === "blob" || key === "text") && item.length > 20_000) {
        next[key] = `${item.slice(0, 20_000)}\n… (${item.length}자 중 일부)`
        continue
      }
    }
    next[key] = trimLarge(item)
  }
  return next
}

function cloneJson(value: unknown) {
  try {
    return JSON.parse(JSON.stringify(value)) as unknown
  } catch {
    return null
  }
}

function text(value: unknown) {
  return typeof value === "string" ? value.slice(0, 500) : ""
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : ""
}

function isAbort(error: unknown, signal: AbortSignal) {
  return signal.aborted || (error instanceof Error && error.name === "AbortError")
}

function abortError() {
  const error = new Error("aborted")
  error.name = "AbortError"
  return error
}

async function closeQuiet(client: Client) {
  await client.close().catch(() => undefined)
}

declare global {
  var __aiChatMcp: Slot | undefined
}
