import type { ChatMessage, ChatSession, ChatStore, ChatToolUse } from "@/lib/chat/types"

export const NEW_CHAT_TITLE = "새 대화"
const MAX_SESSIONS = 20

export function createSession(): ChatSession {
  return {
    id: crypto.randomUUID(),
    title: NEW_CHAT_TITLE,
    updatedAt: Date.now(),
    messages: [],
  }
}

export function createEmptyStore(): ChatStore {
  const session = createSession()
  return { activeId: session.id, sessions: [session] }
}

export function sessionsByRecent(sessions: ChatSession[]): ChatSession[] {
  return [...sessions].sort((left, right) => right.updatedAt - left.updatedAt)
}

export function replaceMessages(
  store: ChatStore,
  sessionId: string,
  messages: ChatMessage[],
  stamp: boolean,
): ChatStore {
  return {
    ...store,
    sessions: store.sessions.map((session) => {
      if (session.id !== sessionId) return session
      return {
        ...session,
        messages,
        title: keptTitle(session, messages),
        updatedAt: stamp ? Date.now() : session.updatedAt,
      }
    }),
  }
}

export function appendDelta(
  store: ChatStore,
  sessionId: string,
  messageId: string,
  delta: string,
): ChatStore {
  return {
    ...store,
    sessions: store.sessions.map((session) => {
      if (session.id !== sessionId) return session
      return {
        ...session,
        messages: session.messages.map((message) =>
          message.id === messageId ? { ...message, content: message.content + delta } : message,
        ),
      }
    }),
  }
}

export function upsertTool(
  store: ChatStore,
  sessionId: string,
  messageId: string,
  tool: ChatToolUse,
): ChatStore {
  return {
    ...store,
    sessions: store.sessions.map((session) => {
      if (session.id !== sessionId) return session
      return {
        ...session,
        messages: session.messages.map((message) => {
          if (message.id !== messageId) return message
          const tools = message.tools ?? []
          const index = tools.findIndex((item) => item.id === tool.id)
          const next = index >= 0 ? tools.map((item, itemIndex) => (itemIndex === index ? tool : item)) : [...tools, tool]
          return { ...message, tools: next.slice(0, 12) }
        }),
      }
    }),
  }
}

export function clearMessageContent(
  store: ChatStore,
  sessionId: string,
  messageId: string,
): ChatStore {
  return {
    ...store,
    sessions: store.sessions.map((session) => {
      if (session.id !== sessionId) return session
      return {
        ...session,
        messages: session.messages.map((message) =>
          message.id === messageId ? { ...message, content: "" } : message,
        ),
      }
    }),
  }
}

export function removeMessageIfEmpty(
  store: ChatStore,
  sessionId: string,
  messageId: string,
): ChatStore {
  return {
    ...store,
    sessions: store.sessions.map((session) => {
      if (session.id !== sessionId) return session
      const messages = session.messages.filter(
        (message) => message.id !== messageId || message.content.length > 0 || (message.tools?.length ?? 0) > 0,
      )
      return {
        ...session,
        messages,
        title: keptTitle(session, messages),
      }
    }),
  }
}

export function limitSessions(store: ChatStore): ChatStore {
  const sessions = sessionsByRecent(store.sessions).slice(0, MAX_SESSIONS)
  const activeId = sessions.some((session) => session.id === store.activeId)
    ? store.activeId
    : (sessions[0]?.id ?? store.activeId)
  return { activeId, sessions }
}

export function renameSessionTitle(store: ChatStore, sessionId: string, title: string): ChatStore {
  const next = title.trim().slice(0, 80)
  if (!next) return store
  return {
    ...store,
    sessions: store.sessions.map((session) =>
      session.id === sessionId && session.title !== next ? { ...session, title: next } : session,
    ),
  }
}

function keptTitle(session: ChatSession, messages: ChatMessage[]): string {
  const previous = titleFromMessages(session.messages)
  if (session.title === NEW_CHAT_TITLE || session.title === previous) return titleFromMessages(messages)
  return session.title
}

export function titleFromMessages(messages: ChatMessage[]): string {
  const first = messages.find((message) => message.role === "user" && message.content.trim())
  if (!first) return NEW_CHAT_TITLE
  const line = first.content.trim().split("\n")[0]?.trim() ?? ""
  if (!line) return NEW_CHAT_TITLE
  return line.length > 28 ? `${line.slice(0, 28)}…` : line
}
