import { connectMcpServer, disconnectMcpServer, loadMcpCatalog, loadMcpSessions } from "@/lib/mcp/api"
import {
  clientSlot,
  hydrateClientSlot,
  IDLE_LINK,
  persistRemoteClient,
  rememberSelectedServer,
  type McpLinkState,
} from "@/lib/mcp/client-slot"
import { ensureHydrated } from "@/lib/persist/bootstrap"
import { headerValues } from "@/lib/mcp/header-vault"
import type { McpServerRecord } from "@/lib/mcp/types"

export type { McpLinkState }
export { IDLE_LINK }

const EMPTY_LINKS: Record<string, McpLinkState> = {}
const pending = new Set<Promise<unknown>>()

function track<T>(work: Promise<T>) {
  pending.add(work)
  void work.finally(() => pending.delete(work))
  return work
}

export async function settleMcpLinks() {
  const slot = hydrateClientSlot()
  if (typeof window !== "undefined" && !slot.sessionSyncStarted) {
    slot.sessionSyncStarted = true
    track(syncSessions())
  }
  while (pending.size > 0) await Promise.all([...pending])
}

type Listener = () => void

function emit() {
  persistRemoteClient()
  for (const listener of clientSlot().linkListeners) listener()
}

function setLink(id: string, next: McpLinkState) {
  const slot = hydrateClientSlot()
  slot.links = { ...slot.links, [id]: next }
  emit()
}

function begin(id: string) {
  const slot = clientSlot()
  const controller = new AbortController()
  const group = slot.controllers.get(id) ?? new Set()
  group.add(controller)
  slot.controllers.set(id, group)
  controller.signal.addEventListener("abort", () => group.delete(controller))
  return controller
}

function stop(id: string) {
  const slot = clientSlot()
  for (const controller of slot.controllers.get(id) ?? []) controller.abort()
  slot.controllers.delete(id)
}

export function subscribeMcpLinks(listener: Listener) {
  const slot = hydrateClientSlot()
  slot.linkListeners.add(listener)
  if (typeof window !== "undefined" && !slot.sessionSyncStarted) {
    slot.sessionSyncStarted = true
    track(syncSessions())
  }
  return () => clientSlot().linkListeners.delete(listener)
}

export function getMcpLinksSnapshot() {
  if (typeof window === "undefined") return EMPTY_LINKS
  return hydrateClientSlot().links
}

export function getMcpLinksServerSnapshot() {
  return EMPTY_LINKS
}

export function connectLink(server: McpServerRecord) {
  return track(connectServer(server))
}

async function connectServer(server: McpServerRecord) {
  stop(server.id)
  const controller = begin(server.id)
  setLink(server.id, { ...IDLE_LINK, status: "connecting" })
  const result = await connectMcpServer(server, headerValues(server.id), controller.signal)
  if (controller.signal.aborted) return
  if (!result.ok) {
    setLink(server.id, { ...IDLE_LINK, status: "error", message: result.message, detail: result.detail })
    return
  }
  setLink(server.id, {
    ...IDLE_LINK,
    status: "connected",
    serverLabel: result.data.serverLabel,
    instructions: result.data.instructions,
    catalogStatus: "loading",
  })
  await refreshLink(server.id, controller)
}

export function reloadLink(id: string) {
  stop(id)
  return refreshLink(id, begin(id))
}

export async function refreshLink(id: string, controller = begin(id)) {
  const current = hydrateClientSlot().links[id]
  if (current?.status !== "connected" && current?.status !== "connecting") return
  setLink(id, { ...(current ?? IDLE_LINK), status: "connected", catalogStatus: "loading", catalogMessage: null })
  const result = await loadMcpCatalog(id, controller.signal)
  if (controller.signal.aborted) return
  const links = clientSlot().links
  if (!result.ok) {
    const disconnected = result.message.includes("연결되어 있지")
    setLink(id, {
      ...(links[id] ?? IDLE_LINK),
      status: disconnected ? "idle" : "connected",
      catalog: null,
      catalogStatus: disconnected ? "idle" : "error",
      catalogMessage: disconnected ? null : result.message,
      message: disconnected ? result.message : links[id]?.message ?? null,
    })
    return
  }
  setLink(id, {
    ...(clientSlot().links[id] ?? IDLE_LINK),
    status: "connected",
    catalog: result.data,
    catalogStatus: "ready",
    catalogMessage: null,
  })
}

export async function disconnectLink(id: string) {
  stop(id)
  const slot = hydrateClientSlot()
  if (slot.links[id]) {
    const next = { ...slot.links }
    delete next[id]
    slot.links = next
    emit()
  }
  await disconnectMcpServer(id, new AbortController().signal)
}

async function syncSessions() {
  let hydrated: Awaited<ReturnType<typeof ensureHydrated>>
  try {
    hydrated = await ensureHydrated()
  } catch {
    return
  }
  const result = await loadMcpSessions(new AbortController().signal)
  if (!result.ok) return
  const slot = hydrateClientSlot()
  const live = new Set(result.data.ids ?? [])
  const servers = hydrated.servers
  const known = new Set(servers.map((item) => item.id))
  if (slot.selectedId && !known.has(slot.selectedId)) rememberSelectedServer(null)
  let next = slot.links
  let changed = false
  for (const id of live) {
    if (!known.has(id)) {
      void disconnectMcpServer(id, new AbortController().signal)
      continue
    }
    const current = next[id]
    if (current?.status === "connected" || current?.status === "connecting") continue
    next = { ...next, [id]: { ...IDLE_LINK, status: "connected" } }
    changed = true
  }
  if (changed) {
    slot.links = next
    emit()
  }
  for (const [id, link] of Object.entries(clientSlot().links)) {
    if (!known.has(id)) continue
    if (link.status !== "connected" && link.status !== "connecting") continue
    if (live.has(id) || link.status === "connecting") continue
    const server = servers.find((item) => item.id === id)
    if (server) void connectLink(server)
  }
}
