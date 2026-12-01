import { limitSessions, titleFromMessages } from "@/lib/chat/store"
import type { ChatMessage, ChatRole, ChatSession, ChatStore, ChatToolUse } from "@/lib/chat/types"
import type { Json } from "@/lib/supabase/database.types"
import { browserSupabase } from "@/lib/supabase/client"

export const CHAT_STORAGE_KEY = "ai-chat:sessions"
const MAX_STORED_MESSAGES = 200
const MAX_STORED_CONTENT = 100_000

type RemoteTool = {
  position: number
  tool_id: string
  server_name: string
  tool_name: string
  arguments: string
  status: string
  preview: string
}

type RemoteMessage = {
  id: string
  position: number
  role: string
  content: string
  chat_tool_uses: RemoteTool[] | null
}

type RemoteSession = {
  id: string
  title: string
  updated_at: string
  chat_messages: RemoteMessage[] | null
}

export type RemoteChat = { empty: true; store: null } | { empty: false; store: ChatStore }

export function readLocalChatStore(): ChatStore | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(CHAT_STORAGE_KEY)
    if (!raw) return null
    return sanitizeStore(JSON.parse(raw))
  } catch {
    return null
  }
}

export async function loadRemoteChat(): Promise<RemoteChat | null> {
  const supabase = browserSupabase()
  if (!supabase) return null
  const [sessionsResult, stateResult] = await Promise.all([
    supabase.from("chat_sessions").select(`
      id,
      title,
      updated_at,
      chat_messages (
        id,
        position,
        role,
        content,
        chat_tool_uses (
          position,
          tool_id,
          server_name,
          tool_name,
          arguments,
          status,
          preview
        )
      )
    `),
    supabase.from("app_state").select("active_session_id").eq("id", "default").maybeSingle(),
  ])
  if (sessionsResult.error || stateResult.error) return null
  const rows = (sessionsResult.data ?? []) as RemoteSession[]
  if (rows.length === 0) return { empty: true, store: null }
  const store = sessionsToStore(rows, stateResult.data?.active_session_id ?? null)
  if (!store) return null
  return { empty: false, store }
}

export async function saveChatStore(store: ChatStore): Promise<boolean> {
  const supabase = browserSupabase()
  if (!supabase) return false
  const prepared = sanitizeStore({ version: 1, ...limitSessions(stripToolImages(store)) })
  if (!prepared) return false
  const { error } = await supabase.rpc("save_chat_store", {
    active_id: prepared.activeId,
    sessions: prepared.sessions as unknown as Json,
  })
  return !error
}

function sessionsToStore(rows: RemoteSession[], activeId: string | null): ChatStore | null {
  const sessions = rows.map((row) => {
    const messages = [...(row.chat_messages ?? [])]
      .sort((left, right) => left.position - right.position)
      .map((message) => {
        const tools = [...(message.chat_tool_uses ?? [])]
          .sort((left, right) => left.position - right.position)
          .map((tool) => ({
            id: tool.tool_id,
            server: tool.server_name,
            name: tool.tool_name,
            arguments: tool.arguments,
            status: tool.status,
            preview: tool.preview,
          }))
        return tools.length > 0
          ? { id: message.id, role: message.role, content: message.content, tools }
          : { id: message.id, role: message.role, content: message.content }
      })
    const updatedAt = Date.parse(row.updated_at)
    return {
      id: row.id,
      title: row.title,
      updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now(),
      messages,
    }
  })
  return sanitizeStore({
    version: 1,
    activeId: activeId ?? sessions[0]?.id,
    sessions,
  })
}

function stripToolImages(store: ChatStore): ChatStore {
  return {
    ...store,
    sessions: store.sessions.map((session) => ({
      ...session,
      messages: session.messages.map((message) =>
        message.tools
          ? {
              ...message,
              tools: message.tools.map((tool) => ({
                id: tool.id,
                server: tool.server,
                name: tool.name,
                arguments: tool.arguments,
                status: tool.status,
                preview: tool.preview,
              })),
            }
          : message,
      ),
    })),
  }
}

function sanitizeStore(value: unknown): ChatStore | null {
  if (!value || typeof value !== "object") return null
  const record = value as { version?: unknown; activeId?: unknown; sessions?: unknown }
  if (record.version !== 1 || !Array.isArray(record.sessions)) return null

  const seen = new Set<string>()
  const sessions: ChatSession[] = []
  for (const item of record.sessions) {
    const session = sanitizeSession(item)
    if (!session || seen.has(session.id)) continue
    seen.add(session.id)
    sessions.push(session)
  }

  if (sessions.length === 0) return null
  const activeId =
    typeof record.activeId === "string" && seen.has(record.activeId)
      ? record.activeId
      : sessions[0].id
  return limitSessions({ activeId, sessions })
}

function sanitizeSession(value: unknown): ChatSession | null {
  if (!value || typeof value !== "object") return null
  const session = value as { id?: unknown; title?: unknown; updatedAt?: unknown; messages?: unknown }
  if (typeof session.id !== "string" || !session.id || !Array.isArray(session.messages)) return null

  const seen = new Set<string>()
  const messages: ChatMessage[] = []
  for (const item of session.messages) {
    const message = sanitizeMessage(item)
    if (!message || seen.has(message.id)) continue
    seen.add(message.id)
    messages.push(message)
  }

  const limited = messages.slice(-MAX_STORED_MESSAGES)
  const updatedAt =
    typeof session.updatedAt === "number" && Number.isFinite(session.updatedAt)
      ? session.updatedAt
      : Date.now()

  return {
    id: session.id,
    title:
      typeof session.title === "string" && session.title.trim()
        ? session.title.trim().slice(0, 80)
        : titleFromMessages(limited),
    updatedAt,
    messages: limited,
  }
}

function sanitizeMessage(value: unknown): ChatMessage | null {
  if (!value || typeof value !== "object") return null
  const message = value as { id?: unknown; role?: unknown; content?: unknown; tools?: unknown }
  if (typeof message.id !== "string" || !message.id || !isRole(message.role)) return null
  if (typeof message.content !== "string" || message.content.length > MAX_STORED_CONTENT) return null
  const tools = sanitizeTools(message.tools)
  if (!message.content.trim() && tools.length === 0) return null
  return tools.length > 0
    ? { id: message.id, role: message.role, content: message.content, tools }
    : { id: message.id, role: message.role, content: message.content }
}

function sanitizeTools(value: unknown): ChatToolUse[] {
  if (!Array.isArray(value)) return []
  const tools: ChatToolUse[] = []
  for (const item of value) {
    if (!item || typeof item !== "object") continue
    const tool = item as Partial<ChatToolUse>
    if (typeof tool.id !== "string" || !tool.id || typeof tool.name !== "string" || !tool.name) continue
    if (tool.status !== "running" && tool.status !== "done" && tool.status !== "error") continue
    const interrupted = tool.status === "running"
    tools.push({
      id: tool.id.slice(0, 80),
      server: typeof tool.server === "string" && tool.server.trim() ? tool.server.trim().slice(0, 80) : "MCP",
      name: tool.name.slice(0, 200),
      arguments: typeof tool.arguments === "string" ? tool.arguments.slice(0, 2000) : "",
      status: interrupted ? "error" : tool.status,
      preview: interrupted ? "중단되었습니다." : typeof tool.preview === "string" ? tool.preview.slice(0, 2000) : "",
    })
    if (tools.length >= 12) break
  }
  return tools
}

function isRole(value: unknown): value is ChatRole {
  return value === "user" || value === "assistant"
}
