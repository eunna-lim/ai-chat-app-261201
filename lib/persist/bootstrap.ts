import { CHAT_STORAGE_KEY, loadRemoteChat, readLocalChatStore, saveChatStore } from "@/lib/chat/storage"
import { createEmptyStore } from "@/lib/chat/store"
import type { ChatStore } from "@/lib/chat/types"
import {
  HEADER_STORAGE_KEY,
  installHydratedClient,
  LEGACY_CLIENT_KEY,
  readLegacyClientPrefs,
  readStoredHeaders,
} from "@/lib/mcp/client-slot"
import {
  loadRemoteClientState,
  loadRemoteServers,
  MCP_STORAGE_KEY,
  readLocalMcpServers,
  saveMcpServers,
  saveRemoteClient,
} from "@/lib/mcp/storage"
import type { McpServerRecord } from "@/lib/mcp/types"

export type HydratedApp = {
  chat: ChatStore
  servers: McpServerRecord[]
  selectedId: string | null
  connectedIds: string[]
}

let task: Promise<HydratedApp> | null = null

export function ensureHydrated(): Promise<HydratedApp> {
  if (typeof window === "undefined") return Promise.reject(new Error("browser"))
  if (!task) {
    task = hydrate().catch((error: unknown) => {
      task = null
      throw error
    })
  }
  return task
}

async function hydrate(): Promise<HydratedApp> {
  const [chatRemote, serverRemote, clientRemote] = await Promise.all([
    loadRemoteChat(),
    loadRemoteServers(),
    loadRemoteClientState(),
  ])
  if (!chatRemote || !serverRemote || !clientRemote) throw new Error("load")

  let chat = chatRemote.store
  let servers = serverRemote.servers
  let selectedId = clientRemote.selectedId
  let connectedIds = clientRemote.connectedIds

  const localChat = readLocalChatStore()
  if (chatRemote.empty && localChat) {
    const saved = await saveChatStore(localChat)
    if (!saved) throw new Error("import chat")
    window.localStorage.removeItem(CHAT_STORAGE_KEY)
    chat = localChat
  }

  const localServers = readLocalMcpServers()
  if (serverRemote.empty && localServers && localServers.length > 0) {
    const saved = await saveMcpServers(localServers)
    if (!saved) throw new Error("import servers")
    window.localStorage.removeItem(MCP_STORAGE_KEY)
    servers = localServers
  }

  const legacy = readLegacyClientPrefs()
  const headers = readStoredHeaders()
  const known = new Set(servers.map((server) => server.id))
  const clientEmpty = selectedId === null && connectedIds.length === 0
  const nextSelected = legacy.selectedId && known.has(legacy.selectedId) ? legacy.selectedId : null
  const nextConnected = legacy.connectedIds.filter((id) => known.has(id))
  if (clientEmpty && (nextSelected || nextConnected.length > 0)) {
    const saved = await saveRemoteClient(nextSelected, nextConnected)
    if (!saved) throw new Error("import client")
    selectedId = nextSelected
    connectedIds = nextConnected
    const headersKept = Object.keys(headers).length === 0 || window.localStorage.getItem(HEADER_STORAGE_KEY) !== null
    if (headersKept) window.localStorage.removeItem(LEGACY_CLIENT_KEY)
  }

  installHydratedClient(headers, selectedId, connectedIds)
  return {
    chat: chat ?? createEmptyStore(),
    servers,
    selectedId,
    connectedIds,
  }
}
