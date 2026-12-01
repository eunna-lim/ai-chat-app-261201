import { sanitizeServer } from "@/lib/mcp/config"
import type { McpServerRecord } from "@/lib/mcp/types"
import type { Json } from "@/lib/supabase/database.types"
import { browserAccount } from "@/lib/supabase/account"
import { browserSupabase } from "@/lib/supabase/client"

export const MCP_STORAGE_KEY = "ai-chat:mcp-servers"
const MAX_SERVERS = 30
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type StoredServers = {
  version: 1
  servers: McpServerRecord[]
}

export type RemoteServers = { empty: true; servers: McpServerRecord[] } | { empty: false; servers: McpServerRecord[] }

export type RemoteClientState = {
  selectedId: string | null
  connectedIds: string[]
}

export function readLocalMcpServers(): McpServerRecord[] | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(MCP_STORAGE_KEY)
    if (raw === null) return null
    return sanitizeList(JSON.parse(raw))
  } catch {
    return null
  }
}

export async function loadRemoteServers(): Promise<RemoteServers | null> {
  const supabase = browserSupabase()
  if (!supabase) return null
  const { data, error } = await supabase.from("mcp_servers").select("*")
  if (error) return null
  const servers = (data ?? [])
    .map((row) =>
      sanitizeServer({
        id: row.id,
        name: row.name,
        transport: row.transport,
        url: row.url,
        command: row.command,
        args: row.args,
        cwd: row.cwd,
        headerKeys: row.header_keys,
        updatedAt: Date.parse(row.updated_at),
      }),
    )
    .filter((server): server is McpServerRecord => server !== null)
    .slice(0, MAX_SERVERS)
  return { empty: (data ?? []).length === 0, servers }
}

export async function saveMcpServers(servers: McpServerRecord[]): Promise<boolean> {
  const supabase = browserSupabase()
  if (!supabase) return false
  const payload: StoredServers = { version: 1, servers: servers.slice(0, MAX_SERVERS) }
  const clean = sanitizeList(payload)
  const { error } = await supabase.rpc("save_mcp_servers", {
    servers: clean.map((server) => ({
      id: server.id,
      name: server.name,
      transport: server.transport,
      url: server.url,
      command: server.command,
      args: server.args,
      cwd: server.cwd,
      headerKeys: server.headerKeys,
      updatedAt: server.updatedAt,
    })) as unknown as Json,
  })
  return !error
}

export async function loadRemoteClientState(): Promise<RemoteClientState | null> {
  const supabase = browserSupabase()
  if (!supabase) return null
  const [stateResult, connectionResult] = await Promise.all([
    supabase.from("user_state").select("selected_mcp_server_id").maybeSingle(),
    supabase.from("mcp_connections").select("server_id"),
  ])
  if (stateResult.error || connectionResult.error) return null
  return {
    selectedId: stateResult.data?.selected_mcp_server_id ?? null,
    connectedIds: (connectionResult.data ?? []).map((row) => row.server_id),
  }
}

export async function saveRemoteClient(selectedId: string | null, connectedIds: string[]): Promise<boolean> {
  const supabase = browserSupabase()
  if (!supabase) return false
  const account = await browserAccount()
  if (!account) return false
  const selected = isUuid(selectedId) ? selectedId : null
  const connected = connectedIds.filter(isUuid)
  const { error: stateError } = await supabase.from("user_state").upsert(
    { user_id: account.id, selected_mcp_server_id: selected },
    { onConflict: "user_id" },
  )
  if (stateError) return false
  const { error: clearError } = await supabase.from("mcp_connections").delete().eq("user_id", account.id)
  if (clearError) return false
  if (connected.length === 0) return true
  const { error: insertError } = await supabase
    .from("mcp_connections")
    .insert(connected.map((server_id) => ({ user_id: account.id, server_id })))
  return !insertError
}

function isUuid(value: string | null): value is string {
  return typeof value === "string" && UUID.test(value)
}

function sanitizeList(value: unknown) {
  if (!value || typeof value !== "object") return []
  const record = value as { version?: unknown; servers?: unknown }
  if (record.version !== 1 || !Array.isArray(record.servers)) return []
  const seen = new Set<string>()
  const servers: McpServerRecord[] = []
  for (const item of record.servers) {
    const server = sanitizeServer(item)
    if (!server || seen.has(server.id)) continue
    seen.add(server.id)
    servers.push(server)
  }
  return servers.slice(0, MAX_SERVERS)
}
