import { MCP_IMPORT_EMPTY_MESSAGE, MCP_IMPORT_MESSAGE } from "@/lib/mcp/messages"
import type { McpDraft, McpServerRecord, McpTransport } from "@/lib/mcp/types"

const MAX_SERVERS = 30
const MAX_NAME = 80
const MAX_URL = 2000
const MAX_COMMAND = 500
const MAX_ARG = 2000
const MAX_ARGS = 40
const MAX_CWD = 500

export function serverFingerprint(server: Pick<McpServerRecord, "transport" | "url" | "command" | "args" | "cwd">) {
  return JSON.stringify([server.transport, server.url, server.command, server.args, server.cwd])
}

export function parseDraft(draft: McpDraft): { ok: true; value: Omit<McpServerRecord, "id" | "updatedAt"> } | { ok: false; message: string } {
  const name = cleanLine(draft.name, MAX_NAME)
  if (!name) return { ok: false, message: "이름을 입력해 주세요." }
  if (draft.transport === "http") {
    const url = parseHttpUrl(draft.url)
    if (!url) return { ok: false, message: "서버 주소는 http 또는 https 여야 합니다." }
    return { ok: true, value: { name, transport: "http", url, command: "", args: [], cwd: "", headerKeys: [] } }
  }
  if (draft.transport !== "stdio") return { ok: false, message: "전송 방식을 선택해 주세요." }
  const command = parseCommand(draft.command)
  if (command === "empty") return { ok: false, message: "명령을 입력해 주세요." }
  if (command === "space") {
    return { ok: false, message: "명령에는 공백을 넣을 수 없습니다. 인수는 줄마다 하나씩 입력해 주세요." }
  }
  const args = parseArgs(draft.args)
  if (!args) return { ok: false, message: "인수는 줄마다 하나씩, 40개까지 입력할 수 있습니다." }
  const cwd = cleanLine(draft.cwd, MAX_CWD)
  if (draft.cwd.trim() && !cwd) return { ok: false, message: "작업 디렉터리를 확인해 주세요." }
  return { ok: true, value: { name, transport: "stdio", url: "", command, args, cwd, headerKeys: [] } }
}

export function sanitizeServer(value: unknown): McpServerRecord | null {
  if (!value || typeof value !== "object") return null
  const record = value as Partial<McpServerRecord>
  if (!isId(record.id) || typeof record.updatedAt !== "number" || !Number.isFinite(record.updatedAt)) return null
  const parsed = parseDraft({
    name: typeof record.name === "string" ? record.name : "",
    transport: record.transport === "stdio" ? "stdio" : "http",
    url: typeof record.url === "string" ? record.url : "",
    command: typeof record.command === "string" ? record.command : "",
    args: Array.isArray(record.args) ? record.args.filter((item) => typeof item === "string").join("\n") : "",
    cwd: typeof record.cwd === "string" ? record.cwd : "",
  })
  if (!parsed.ok || parsed.value.transport !== record.transport) return null
  return {
    ...parsed.value,
    headerKeys: record.transport === "http" ? storedHeaderKeys(record.headerKeys) : [],
    id: record.id,
    updatedAt: record.updatedAt,
  }
}

export function exportConfig(servers: McpServerRecord[]) {
  const mcpServers: Record<string, Record<string, unknown>> = {}
  for (const server of servers) {
    mcpServers[server.name] =
      server.transport === "http"
        ? {
            type: "streamable-http",
            url: server.url,
            ...(server.headerKeys.length > 0
              ? { headers: Object.fromEntries(server.headerKeys.map((key) => [key, ""])) }
              : {}),
          }
        : {
            type: "stdio",
            command: server.command,
            args: server.args,
            ...(server.cwd ? { cwd: server.cwd } : {}),
          }
  }
  return { mcpServers }
}

export function importConfig(
  current: McpServerRecord[],
  value: unknown,
):
  | {
      ok: true
      servers: McpServerRecord[]
      added: number
      updated: number
      skipped: number
      secretsOmitted: boolean
    }
  | { ok: false; message: string } {
  const entries = configEntries(value)
  if (!entries) return { ok: false, message: MCP_IMPORT_MESSAGE }

  const servers = current.slice(0, MAX_SERVERS)
  let added = 0
  let updated = 0
  let skipped = 0
  let secretsOmitted = false

  for (const entry of entries) {
    if (entry.secrets) secretsOmitted = true
    const parsed = entry.draft ? parseDraft(entry.draft) : null
    if (!parsed?.ok) {
      skipped += 1
      continue
    }
    const index = servers.findIndex((server) => server.name === parsed.value.name)
    const next = { ...parsed.value, headerKeys: entry.headerKeys }
    if (index >= 0) {
      servers[index] = { ...servers[index], ...next, updatedAt: Date.now() }
      updated += 1
      continue
    }
    if (servers.length >= MAX_SERVERS) {
      skipped += 1
      continue
    }
    servers.push({ ...next, id: crypto.randomUUID(), updatedAt: Date.now() })
    added += 1
  }

  if (added === 0 && updated === 0) return { ok: false, message: MCP_IMPORT_EMPTY_MESSAGE }
  return { ok: true, servers, added, updated, skipped, secretsOmitted }
}

export function createServerRecord(value: Omit<McpServerRecord, "id" | "updatedAt">): McpServerRecord {
  return { ...value, id: crypto.randomUUID(), updatedAt: Date.now() }
}

export type ImportMatchField = {
  label: string
  source: string
  value: string
  multiline?: boolean
}

export type ImportMatchItem = {
  name: string
  fields: ImportMatchField[]
  headerKeys: string[]
  omitted: string[]
  error: string | null
}

export function matchImport(text: string):
  | { ok: true; items: ImportMatchItem[]; hidden: number }
  | { ok: false; message: string } {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { ok: false, message: MCP_IMPORT_MESSAGE }
  }
  const entries = configEntries(value)
  if (!entries) return { ok: false, message: MCP_IMPORT_MESSAGE }
  if (entries.length === 0) return { ok: false, message: MCP_IMPORT_EMPTY_MESSAGE }
  return {
    ok: true,
    items: entries.slice(0, MAX_SERVERS).map((entry) => entry.item),
    hidden: Math.max(0, entries.length - MAX_SERVERS),
  }
}

type ConfigEntry = {
  draft: McpDraft | null
  headerKeys: string[]
  secrets: boolean
  omitted: string[]
  item: ImportMatchItem
}

function configEntries(value: unknown): ConfigEntry[] | null {
  if (!value || typeof value !== "object") return null
  const record = value as { mcpServers?: unknown; servers?: unknown }
  if (record.mcpServers && typeof record.mcpServers === "object" && !Array.isArray(record.mcpServers)) {
    return Object.entries(record.mcpServers).map(([name, spec]) => readSpec(name, spec, "mcpServers 키"))
  }
  if (Array.isArray(record.servers)) {
    return record.servers.map((spec) => {
      const name = spec && typeof spec === "object" && "name" in spec && typeof spec.name === "string" ? spec.name : ""
      return readSpec(name, spec, "name")
    })
  }
  return null
}

function readSpec(name: string, spec: unknown, nameSource: string): ConfigEntry {
  const nameField = { label: "이름", source: nameSource, value: name.trim() ? name : "없음" }
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    return {
      draft: null,
      headerKeys: [],
      secrets: false,
      omitted: [],
      item: { name, fields: [nameField], headerKeys: [], omitted: [], error: "서버 객체가 아닙니다." },
    }
  }
  const record = spec as Record<string, unknown>
  const transport = transportOf(record)
  const headerKeys = transport === "http" ? headerKeysFromRecord(record) : []
  const omitted = omittedLabels(record, transport === "http")
  const secrets = hasImportedSecrets(record)
  if (!transport) {
    const type = typeof record.type === "string" ? record.type.trim().slice(0, 40) : ""
    const fields = type
      ? [nameField, { label: "전송 방식", source: `type: ${type}`, value: "가져오지 않음" }]
      : [nameField]
    return {
      draft: null,
      headerKeys: [],
      secrets,
      omitted,
      item: {
        fields,
        headerKeys: [],
        name,
        omitted,
        error: type === "sse" ? "SSE 설정은 폼으로 가져오지 않습니다." : "전송 방식을 폼에 맞출 수 없습니다.",
      },
    }
  }
  const draft: McpDraft = {
    name,
    transport,
    url: typeof record.url === "string" ? record.url : "",
    command: typeof record.command === "string" ? record.command : "",
    args: Array.isArray(record.args) ? record.args.filter((item) => typeof item === "string").join("\n") : "",
    cwd: typeof record.cwd === "string" ? record.cwd : "",
  }
  const parsed = parseDraft(draft)
  const fields: ImportMatchField[] = [
    { label: "이름", source: nameSource, value: draft.name || "없음" },
    {
      label: "전송 방식",
      source: typeSource(record, transport),
      value: transport === "http" ? "Streamable HTTP" : "STDIO",
    },
    ...(transport === "http"
      ? [{ label: "서버 주소", source: "url", value: draft.url || "없음" }]
      : [
          { label: "명령", source: "command", value: draft.command || "없음" },
          { label: "인수", source: argsSource(record), value: draft.args || "없음", multiline: true },
          { label: "작업 디렉터리", source: "cwd", value: draft.cwd || "없음" },
        ]),
  ]
  return {
    draft,
    headerKeys,
    secrets,
    omitted,
    item: { name: parsed.ok ? parsed.value.name : name, fields, headerKeys, omitted, error: parsed.ok ? null : parsed.message },
  }
}

const MAX_HEADERS = 20
const MAX_HEADER_NAME = 100
const MAX_HEADER_VALUE = 4000

export function isHeaderName(value: string) {
  return value.length > 0 && value.length <= MAX_HEADER_NAME && /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(value)
}

export function normalizeHeaderDrafts(
  rows: { key: string; value: string }[],
): { ok: true; keys: string[]; values: Record<string, string> } | { ok: false; message: string } {
  const keys: string[] = []
  const values: Record<string, string> = {}
  const seen = new Set<string>()
  for (const row of rows) {
    const key = row.key.trim()
    const value = row.value.trim()
    if (!key && !value) continue
    if (!isHeaderName(key)) return { ok: false, message: "헤더 이름을 확인해 주세요." }
    const id = key.toLowerCase()
    if (seen.has(id)) return { ok: false, message: "헤더 이름이 중복되었습니다." }
    if (value.length > MAX_HEADER_VALUE || /[\r\n\0]/.test(value)) {
      return { ok: false, message: "헤더 값을 확인해 주세요." }
    }
    seen.add(id)
    keys.push(key)
    if (value) values[key] = value
    if (keys.length > MAX_HEADERS) return { ok: false, message: "헤더는 20개까지 입력할 수 있습니다." }
  }
  return { ok: true, keys, values }
}

function headerKeysFromRecord(record: Record<string, unknown>) {
  const keys: string[] = []
  const seen = new Set<string>()
  const push = (name: string) => {
    const key = name.trim()
    const id = key.toLowerCase()
    if (!isHeaderName(key) || seen.has(id) || keys.length >= MAX_HEADERS) return
    seen.add(id)
    keys.push(key)
  }
  if ("authorization" in record) push("Authorization")
  const headers = record.headers
  if (headers && typeof headers === "object" && !Array.isArray(headers)) {
    for (const key of Object.keys(headers)) push(key)
  }
  return keys
}

function storedHeaderKeys(value: unknown) {
  if (!Array.isArray(value)) return []
  const keys: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (typeof item !== "string") continue
    const key = item.trim()
    const id = key.toLowerCase()
    if (!isHeaderName(key) || seen.has(id) || keys.length >= MAX_HEADERS) continue
    seen.add(id)
    keys.push(key)
  }
  return keys
}

function omittedLabels(record: Record<string, unknown>, http: boolean) {
  const labels: string[] = []
  if ("env" in record) labels.push("env")
  if (!http && "headers" in record) labels.push("headers")
  if (!http && "authorization" in record) labels.push("authorization")
  if (
    http &&
    "headers" in record &&
    (record.headers === null || typeof record.headers !== "object" || Array.isArray(record.headers))
  ) {
    labels.push("headers")
  }
  return labels
}

function hasImportedSecrets(record: Record<string, unknown>) {
  if ("env" in record) return true
  if (typeof record.authorization === "string" && record.authorization.trim()) return true
  const headers = record.headers
  if (!headers || typeof headers !== "object" || Array.isArray(headers)) {
    return "headers" in record || "authorization" in record
  }
  return Object.values(headers).some((item) => (typeof item === "string" ? item.trim().length > 0 : item != null))
}

function typeSource(record: Record<string, unknown>, transport: McpTransport) {
  const type = typeof record.type === "string" ? record.type.trim() : ""
  if (type === "stdio" || type === "http" || type === "streamable-http") return `type: ${type}`
  if (transport === "stdio") return "type 없음, command 있음"
  return "type 없음, url 있음"
}

function argsSource(record: Record<string, unknown>) {
  if (!("args" in record)) return "args"
  return Array.isArray(record.args) ? "args" : "args (배열이 아님)"
}

function transportOf(record: Record<string, unknown>): McpTransport | null {
  const type = typeof record.type === "string" ? record.type : ""
  if (type === "sse") return null
  if (type === "stdio") return "stdio"
  if (type === "http" || type === "streamable-http") return "http"
  if (typeof record.command === "string" && record.command.trim()) return "stdio"
  if (typeof record.url === "string" && record.url.trim()) return "http"
  return null
}

function parseHttpUrl(value: string) {
  const text = value.trim()
  if (!text || text.length > MAX_URL) return null
  try {
    const url = new URL(text)
    if (url.protocol !== "http:" && url.protocol !== "https:") return null
    if (url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}

function parseCommand(value: string): string | "empty" | "space" {
  const command = value.trim()
  if (!command) return "empty"
  if (command.length > MAX_COMMAND || /[\s\0]/.test(command)) return "space"
  return command
}

function parseArgs(value: string) {
  const args = value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean)
  if (args.length > MAX_ARGS) return null
  if (args.some((item) => item.length > MAX_ARG || item.includes("\0"))) return null
  return args
}

function cleanLine(value: string, max: number) {
  const text = value.trim()
  if (!text || text.length > max || /[\r\n\0]/.test(text)) return ""
  return text
}

function isId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value)
}
