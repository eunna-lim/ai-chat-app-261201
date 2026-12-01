"use client"

import { useRef, useState, useSyncExternalStore } from "react"
import { acceptChatError, EMPTY_RESPONSE_MESSAGE, STREAM_ERROR_MESSAGE } from "@/lib/chat/errors"
import { contextMessages } from "@/lib/chat/request"
import { readChatEvents } from "@/lib/chat/read-sse"
import {
  getChatStoreServerSnapshot,
  getChatStoreSnapshot,
  getStorageWarningServerSnapshot,
  flushChatStore,
  getStorageWarningSnapshot,
  subscribeChatStore,
  subscribeStorageWarning,
  updateChatStore,
} from "@/lib/chat/live-store"
import {
  appendDelta,
  clearMessageContent,
  createEmptyStore,
  createSession,
  limitSessions,
  removeMessageIfEmpty,
  renameSessionTitle,
  replaceMessages,
  sessionsByRecent,
  upsertTool,
} from "@/lib/chat/store"
import { settleMcpLinks } from "@/lib/mcp/link-store"
import type { ChatMessage } from "@/lib/chat/types"

export function useChat() {
  const store = useSyncExternalStore(
    subscribeChatStore,
    getChatStoreSnapshot,
    getChatStoreServerSnapshot,
  )
  const storageWarning = useSyncExternalStore(
    subscribeStorageWarning,
    getStorageWarningSnapshot,
    getStorageWarningServerSnapshot,
  )
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const runRef = useRef(0)
  const streamingRef = useRef(false)
  const active = store?.sessions.find((session) => session.id === store.activeId) ?? null

  function stop() {
    runRef.current += 1
    abortRef.current?.abort()
    streamingRef.current = false
    setStreaming(false)
  }

  async function streamMessages(sessionId: string, messages: ChatMessage[]) {
    abortRef.current?.abort()
    const run = ++runRef.current
    const controller = new AbortController()
    abortRef.current = controller
    streamingRef.current = true
    setStreaming(true)
    setError(null)

    const assistantId = crypto.randomUUID()
    const nextMessages: ChatMessage[] = [
      ...messages,
      { id: assistantId, role: "assistant", content: "" },
    ]
    updateChatStore((current) => replaceMessages(current, sessionId, nextMessages, true))

    const dropEmpty = () => {
      updateChatStore((current) => removeMessageIfEmpty(current, sessionId, assistantId))
      flushChatStore()
    }

    try {
      await settleMcpLinks()
      if (controller.signal.aborted || runRef.current !== run) {
        dropEmpty()
        return
      }
      const response = await fetch("/api/chat/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({ messages: contextMessages(messages) }),
        signal: controller.signal,
      })
      const result = await readChatEvents(
        response,
        controller.signal,
        (delta) => {
          if (runRef.current !== run) return
          updateChatStore((current) => appendDelta(current, sessionId, assistantId, delta))
        },
        (tool) => {
          if (runRef.current !== run) return
          updateChatStore((current) => upsertTool(current, sessionId, assistantId, tool))
        },
        () => {
          if (runRef.current !== run) return
          updateChatStore((current) => clearMessageContent(current, sessionId, assistantId))
        },
      )

      if (controller.signal.aborted || runRef.current !== run) {
        dropEmpty()
        return
      }
      if (result !== "done") {
        dropEmpty()
        setError(EMPTY_RESPONSE_MESSAGE)
      }
    } catch (caught) {
      if (controller.signal.aborted || runRef.current !== run) {
        dropEmpty()
        return
      }
      const answer = completedToolAnswer(sessionId, assistantId)
      if (answer) {
        const content = messageContent(sessionId, assistantId)
        if (!content.trim()) updateChatStore((current) => appendDelta(current, sessionId, assistantId, answer))
        return
      }
      dropEmpty()
      setError(errorText(caught))
    } finally {
      if (runRef.current === run) {
        streamingRef.current = false
        setStreaming(false)
        flushChatStore()
      }
    }
  }

  function send(text: string) {
    if (streamingRef.current) return false
    const content = text.trim()
    if (!content) return false
    const current = getChatStoreSnapshot()
    if (!current) return false
    const session = current.sessions.find((item) => item.id === current.activeId)
    if (!session) return false
    const user: ChatMessage = { id: crypto.randomUUID(), role: "user", content }
    void streamMessages(session.id, [...session.messages, user])
    return true
  }

  function retry() {
    if (streamingRef.current) return
    const current = getChatStoreSnapshot()
    if (!current) return
    const session = current.sessions.find((item) => item.id === current.activeId)
    if (!session) return
    const history =
      session.messages.at(-1)?.role === "assistant"
        ? session.messages.slice(0, -1)
        : session.messages
    if (history.at(-1)?.role !== "user") return
    void streamMessages(session.id, history)
  }

  function newChat() {
    const current = getChatStoreSnapshot()
    if (!current) return
    const activeSession = current.sessions.find((session) => session.id === current.activeId)
    if (activeSession && activeSession.messages.length === 0) return
    stop()
    setError(null)
    const session = createSession()
    updateChatStore((value) =>
      limitSessions({ activeId: session.id, sessions: [session, ...value.sessions] }),
    )
  }

  function selectSession(id: string) {
    const current = getChatStoreSnapshot()
    if (!current || current.activeId === id) return
    stop()
    setError(null)
    updateChatStore((value) => ({ ...value, activeId: id }))
  }

  function renameSession(id: string, title: string) {
    updateChatStore((value) => renameSessionTitle(value, id, title))
  }

  function removeSession(id: string) {
    const current = getChatStoreSnapshot()
    if (!current) return
    const target = current.sessions.find((session) => session.id === id)
    if (!target || !window.confirm("이 대화를 삭제할까요?")) return
    if (current.activeId === id) stop()
    setError(null)
    updateChatStore((value) => {
      const sessions = value.sessions.filter((session) => session.id !== id)
      if (sessions.length === 0) return createEmptyStore()
      const activeId = value.activeId === id ? sessionsByRecent(sessions)[0].id : value.activeId
      return { activeId, sessions }
    })
  }

  return {
    ready: store !== null,
    sessions: store ? sessionsByRecent(store.sessions) : [],
    active,
    streaming,
    error,
    storageWarning,
    send,
    stop,
    retry,
    newChat,
    selectSession,
    renameSession,
    removeSession,
  }
}

function completedToolAnswer(sessionId: string, messageId: string) {
  const message = storedMessage(sessionId, messageId)
  const done = message?.tools?.filter((tool) => tool.status === "done" && tool.preview.trim()) ?? []
  return done.map((tool) => tool.preview.trim()).join("\n\n")
}

function messageContent(sessionId: string, messageId: string) {
  return storedMessage(sessionId, messageId)?.content ?? ""
}

function storedMessage(sessionId: string, messageId: string) {
  const current = getChatStoreSnapshot()
  return current?.sessions
    .find((session) => session.id === sessionId)
    ?.messages.find((message) => message.id === messageId)
}

function errorText(error: unknown) {
  if (error instanceof Error) return acceptChatError(error.message) ?? STREAM_ERROR_MESSAGE
  return STREAM_ERROR_MESSAGE
}
