import { isHeaderName } from "@/lib/mcp/config"
import { saveRemoteClient } from "@/lib/mcp/storage"
import type { McpCatalog, McpServerRecord } from "@/lib/mcp/types"
import { enqueueMcpWrite, whenMcpWritesFinish } from "@/lib/mcp/write-queue"

export type McpLinkState = {
  status: "idle" | "connecting" | "connected" | "error"
  message: string | null
  detail: string | null
  serverLabel: string | null
  instructions: string | null
  catalog: McpCatalog | null
  catalogStatus: "idle" | "loading" | "ready" | "error"
  catalogMessage: string | null
}

export const IDLE_LINK: McpLinkState = {
  status: "idle",
  message: null,
  detail: null,
  serverLabel: null,
  instructions: null,
  catalog: null,
  catalogStatus: "idle",
  catalogMessage: null,
}

type Listener = () => void

type ClientPrefs = {
  version: 1
  selectedId: string | null
  connectedIds: string[]
  headers: Record<string, Record<string, string>>
}

export type ClientSlot = {
  links: Record<string, McpLinkState>
  selectedId: string | null
  hydrated: boolean
  sessionSyncStarted: boolean
  linkListeners: Set<Listener>
  selectionListeners: Set<Listener>
  controllers: Map<string, Set<AbortController>>
  headers: Map<string, Record<string, string>>
  headersReady: boolean
  servers: McpServerRecord[] | null
  serverWarning: string | null
  serverListeners: Set<Listener>
  warningListeners: Set<Listener>
  saveTimer: number | null
  saveListening: boolean
}

export const HEADER_STORAGE_KEY = "ai-chat:mcp-headers"
export const LEGACY_CLIENT_KEY = "ai-chat:mcp-client"
const EMPTY_PREFS: ClientPrefs = { version: 1, selectedId: null, connectedIds: [], headers: {} }
const SAVE_WARNING = "서버 설정을 저장하지 못했습니다."

let lastClientMark = ""

export function clientSlot() {
  const root = globalThis as typeof globalThis & { __aiChatMcpClient?: ClientSlot }
  if (!root.__aiChatMcpClient) {
    root.__aiChatMcpClient = {
      links: {},
      selectedId: null,
      hydrated: false,
      sessionSyncStarted: false,
      linkListeners: new Set(),
      selectionListeners: new Set(),
      controllers: new Map(),
      headers: new Map(),
      headersReady: false,
      servers: null,
      serverWarning: null,
      serverListeners: new Set(),
      warningListeners: new Set(),
      saveTimer: null,
      saveListening: false,
    }
  }
  return root.__aiChatMcpClient
}

export function hydrateClientSlot() {
  const slot = clientSlot()
  if (slot.headersReady || typeof window === "undefined") return slot
  slot.headersReady = true
  const saved = readStoredHeaders()
  for (const [id, headers] of Object.entries(saved)) {
    if (!slot.headers.has(id)) slot.headers.set(id, headers)
  }
  return slot
}

export function installHydratedClient(
  headers: Record<string, Record<string, string>>,
  selectedId: string | null,
  connectedIds: string[],
) {
  const slot = clientSlot()
  if (!slot.headersReady) {
    slot.headersReady = true
    for (const [id, value] of Object.entries(headers)) slot.headers.set(id, value)
  }
  slot.hydrated = true
  slot.selectedId = selectedId
  let links = slot.links
  for (const id of connectedIds) {
    if (links[id]) continue
    links = { ...links, [id]: { ...IDLE_LINK, status: "connected" } }
  }
  slot.links = links
  for (const listener of slot.selectionListeners) listener()
  for (const listener of slot.linkListeners) listener()
}

export function persistHeaderValues() {
  if (typeof window === "undefined") return
  const slot = hydrateClientSlot()
  const headers: Record<string, Record<string, string>> = {}
  for (const [id, value] of slot.headers) {
    if (Object.keys(value).length > 0) headers[id] = value
  }
  try {
    window.localStorage.setItem(HEADER_STORAGE_KEY, JSON.stringify({ version: 1, headers }))
  } catch {
    setMcpStorageWarning("헤더 값을 이 브라우저에 저장하지 못했습니다.")
  }
}

export function persistRemoteClient() {
  const slot = clientSlot()
  if (!slot.hydrated || !slot.servers) return
  const known = new Set(slot.servers.map((server) => server.id))
  const selectedId = slot.selectedId && known.has(slot.selectedId) ? slot.selectedId : null
  const connectedIds = Object.entries(slot.links)
    .filter(([id, link]) => known.has(id) && (link.status === "connected" || link.status === "connecting"))
    .map(([id]) => id)
  const mark = JSON.stringify({ selectedId, connectedIds })
  if (mark === lastClientMark) return
  lastClientMark = mark
  void whenMcpWritesFinish().then(() => {
    enqueueMcpWrite(async () => {
      const ok = await saveRemoteClient(selectedId, connectedIds)
      if (!ok) {
        lastClientMark = ""
        setMcpStorageWarning(SAVE_WARNING)
      }
    })
  })
}

export function setMcpStorageWarning(next: string | null) {
  const slot = clientSlot()
  if (slot.serverWarning === next) return
  slot.serverWarning = next
  for (const listener of slot.warningListeners) listener()
}

export function rememberSelectedServer(id: string | null) {
  const slot = clientSlot()
  if (!slot.hydrated || slot.selectedId === id) return
  slot.selectedId = id
  persistRemoteClient()
  for (const listener of slot.selectionListeners) listener()
}

export function subscribeSelectedServer(listener: Listener) {
  const slot = clientSlot()
  slot.selectionListeners.add(listener)
  return () => slot.selectionListeners.delete(listener)
}

export function getSelectedServerSnapshot() {
  if (typeof window === "undefined") return null
  const slot = clientSlot()
  if (!slot.hydrated) return null
  return slot.selectedId
}

export function getSelectedServerServerSnapshot() {
  return null
}

export function readLegacyClientPrefs(): ClientPrefs {
  if (typeof window === "undefined") return EMPTY_PREFS
  return readPrefs(LEGACY_CLIENT_KEY)
}

export function readStoredHeaders() {
  const current = readHeaderDocument()
  if (current) return current
  const legacy = readLegacyClientPrefs()
  if (Object.keys(legacy.headers).length > 0) {
    try {
      window.localStorage.setItem(HEADER_STORAGE_KEY, JSON.stringify({ version: 1, headers: legacy.headers }))
    } catch {
      setMcpStorageWarning("헤더 값을 이 브라우저에 저장하지 못했습니다.")
    }
  }
  return legacy.headers
}

function readHeaderDocument() {
  try {
    const raw = window.localStorage.getItem(HEADER_STORAGE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as { version?: unknown; headers?: unknown }
    if (value.version !== 1) return null
    return readHeaders(value.headers)
  } catch {
    return null
  }
}

function readPrefs(key: string): ClientPrefs {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return EMPTY_PREFS
    const value = JSON.parse(raw) as Partial<ClientPrefs>
    if (value.version !== 1) return EMPTY_PREFS
    const connectedIds = Array.isArray(value.connectedIds)
      ? value.connectedIds.filter((id): id is string => typeof id === "string" && id.length > 0).slice(0, 30)
      : []
    const selectedId = typeof value.selectedId === "string" && value.selectedId ? value.selectedId : null
    return { version: 1, selectedId, connectedIds, headers: readHeaders(value.headers) }
  } catch {
    return EMPTY_PREFS
  }
}

function readHeaders(value: unknown) {
  const headers: Record<string, Record<string, string>> = {}
  if (!value || typeof value !== "object" || Array.isArray(value)) return headers
  for (const [id, rows] of Object.entries(value).slice(0, 30)) {
    if (!id || !rows || typeof rows !== "object" || Array.isArray(rows)) continue
    const next: Record<string, string> = {}
    for (const [key, item] of Object.entries(rows).slice(0, 20)) {
      const name = key.trim()
      if (!isHeaderName(name) || typeof item !== "string") continue
      const text = item.trim()
      if (!text || text.length > 4000 || /[\r\n]/.test(text)) continue
      next[name] = text
    }
    if (Object.keys(next).length > 0) headers[id] = next
  }
  return headers
}

declare global {
  var __aiChatMcpClient: ClientSlot | undefined
}
