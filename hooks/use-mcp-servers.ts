"use client"

import { useSyncExternalStore } from "react"
import { runMcpTest } from "@/lib/mcp/api"
import { createServerRecord, exportConfig, importConfig, normalizeHeaderDrafts, parseDraft, serverFingerprint } from "@/lib/mcp/config"
import { clearHeaderValues, headerValues, setHeaderValues } from "@/lib/mcp/header-vault"
import {
  getSelectedServerServerSnapshot,
  getSelectedServerSnapshot,
  rememberSelectedServer,
  subscribeSelectedServer,
} from "@/lib/mcp/client-slot"
import {
  connectLink,
  disconnectLink,
  getMcpLinksServerSnapshot,
  getMcpLinksSnapshot,
  reloadLink,
  subscribeMcpLinks,
} from "@/lib/mcp/link-store"
import {
  getMcpServersServerSnapshot,
  getMcpServersSnapshot,
  getMcpWarningServerSnapshot,
  getMcpWarningSnapshot,
  subscribeMcpServers,
  subscribeMcpWarning,
  updateMcpServers,
} from "@/lib/mcp/live-store"
import type { HeaderDraft, McpDraft, McpServerRecord, McpTestRequest } from "@/lib/mcp/types"

const MAX_SERVERS = 30

function headerDraft(draft: McpDraft, rows: HeaderDraft[]) {
  if (draft.transport !== "http") return { ok: true as const, keys: [] as string[], values: {} }
  return normalizeHeaderDrafts(rows)
}

function sameHeaders(left: Record<string, string>, right: Record<string, string>) {
  const entries = (headers: Record<string, string>) =>
    Object.entries(headers).sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey))
  return JSON.stringify(entries(left)) === JSON.stringify(entries(right))
}

async function reconnect(id: string, server: McpServerRecord, wasConnected: boolean) {
  await disconnectLink(id)
  if (wasConnected) await connectLink(server)
}

export function useMcpServers() {
  const servers = useSyncExternalStore(subscribeMcpServers, getMcpServersSnapshot, getMcpServersServerSnapshot)
  const storageWarning = useSyncExternalStore(
    subscribeMcpWarning,
    getMcpWarningSnapshot,
    getMcpWarningServerSnapshot,
  )
  const links = useSyncExternalStore(subscribeMcpLinks, getMcpLinksSnapshot, getMcpLinksServerSnapshot)
  const selectedId = useSyncExternalStore(
    subscribeSelectedServer,
    getSelectedServerSnapshot,
    getSelectedServerServerSnapshot,
  )
  const list = servers ?? []

  function createServer(draft: McpDraft, headerRows: HeaderDraft[] = []) {
    const headers = headerDraft(draft, headerRows)
    if (!headers.ok) return headers
    const parsed = parseDraft(draft)
    if (!parsed.ok) return parsed
    if (list.length >= MAX_SERVERS) return { ok: false as const, message: "서버는 30개까지 저장할 수 있습니다." }
    const server = createServerRecord({ ...parsed.value, headerKeys: headers.keys })
    setHeaderValues(server.id, headers.values)
    updateMcpServers((current) => [server, ...current].slice(0, MAX_SERVERS))
    return { ok: true as const, server }
  }

  function updateServer(id: string, draft: McpDraft, headerRows: HeaderDraft[] = []) {
    const headers = headerDraft(draft, headerRows)
    if (!headers.ok) return headers
    const parsed = parseDraft(draft)
    if (!parsed.ok) return parsed
    const previous = list.find((server) => server.id === id)
    if (!previous) return { ok: false as const, message: "서버를 찾지 못했습니다." }
    const previousHeaders = headerValues(id)
    const server: McpServerRecord = {
      ...previous,
      ...parsed.value,
      headerKeys: headers.keys,
      updatedAt: Date.now(),
    }
    updateMcpServers((current) => current.map((item) => (item.id === id ? server : item)))
    setHeaderValues(id, headers.values)
    const endpointChanged = serverFingerprint(previous) !== serverFingerprint(server)
    const headersChanged = !sameHeaders(previousHeaders, headers.values)
    if (endpointChanged || headersChanged) {
      const wasConnected = links[id]?.status === "connected"
      void reconnect(id, server, wasConnected)
    }
    return { ok: true as const, server }
  }

  function deleteServer(id: string) {
    void disconnectLink(id)
    clearHeaderValues(id)
    if (selectedId === id) rememberSelectedServer(null)
    updateMcpServers((current) => current.filter((server) => server.id !== id))
  }

  function importText(text: string, headersByName: Record<string, HeaderDraft[]> = {}) {
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      return { ok: false as const, message: "가져올 설정 형식이 올바르지 않습니다." }
    }
    const prepared: Record<string, { keys: string[]; values: Record<string, string> }> = {}
    for (const [name, rows] of Object.entries(headersByName)) {
      const normalized = normalizeHeaderDrafts(rows)
      if (!normalized.ok) return normalized
      prepared[name] = normalized
    }
    const result = importConfig(list, value)
    if (!result.ok) return result
    const servers = result.servers.map((server) => {
      const headers = prepared[server.name]
      if (!headers) return server
      setHeaderValues(server.id, headers.values)
      return { ...server, headerKeys: headers.keys }
    })
    updateMcpServers(() => servers)
    const notes = [`${result.added}개를 추가하고 ${result.updated}개를 수정했습니다.`]
    if (result.skipped) notes.push(`${result.skipped}개는 형식이 맞지 않아 건너뛰었습니다.`)
    if (result.secretsOmitted) notes.push("토큰과 비밀값은 가져오지 않았습니다.")
    return { ok: true as const, message: notes.join(" ") }
  }

  return {
    ready: servers !== null,
    servers: list,
    storageWarning,
    links,
    selectedId,
    selectServer: rememberSelectedServer,
    createServer,
    updateServer,
    deleteServer,
    importText,
    exportText: () => JSON.stringify(exportConfig(list), null, 2),
    connect: connectLink,
    disconnect: disconnectLink,
    refresh: reloadLink,
    test: (id: string, request: McpTestRequest, signal: AbortSignal) => runMcpTest(id, request, signal),
  }
}
