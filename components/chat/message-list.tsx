"use client"

import { useEffect, useRef } from "react"
import { MarkdownMessage } from "@/components/chat/markdown-message"
import type { ChatMessage, ChatToolUse } from "@/lib/chat/types"
import { cn } from "@/lib/utils"

type MessageListProps = {
  messages: ChatMessage[]
  streaming: boolean
}

export function MessageList({ messages, streaming }: MessageListProps) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const stickRef = useRef(true)

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller || !stickRef.current) return
    scroller.scrollTop = scroller.scrollHeight
  }, [messages, streaming])

  if (messages.length === 0) return null

  return (
    <div
      ref={scrollerRef}
      className="min-h-0 flex-1 overflow-y-auto"
      onScroll={(event) => {
        const element = event.currentTarget
        stickRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80
      }}
    >
      <div
        role="log"
        aria-label="대화"
        aria-busy={streaming}
        className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6"
      >
        {messages.map((message, index) => {
          const pending =
            streaming && index === messages.length - 1 && message.role === "assistant"
          return <MessageBubble key={message.id} message={message} pending={pending} />
        })}
      </div>
    </div>
  )
}

function MessageBubble({ message, pending }: { message: ChatMessage; pending: boolean }) {
  const mine = message.role === "user"

  return (
    <article className={cn("flex w-full flex-col gap-2", mine ? "items-end" : "items-start")}>
      <span className="px-1 text-xs text-muted-foreground">{mine ? "나" : "AI"}</span>
      {message.tools && message.tools.length > 0 ? <ToolCards tools={message.tools} /> : null}
      {message.content || pending ? (
        <div
          className={cn(
            "max-w-[85%] rounded-lg px-3 py-2 text-sm wrap-break-word",
            mine ? "bg-primary text-primary-foreground whitespace-pre-wrap" : "bg-muted text-foreground",
          )}
        >
          {message.content ? (
            mine ? (
              message.content
            ) : (
              <MarkdownMessage text={message.content} />
            )
          ) : (
            <span className="text-muted-foreground">응답 생성 중</span>
          )}
          {pending && message.content ? (
            <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-foreground align-middle" />
          ) : null}
        </div>
      ) : null}
    </article>
  )
}

function ToolCards({ tools }: { tools: ChatToolUse[] }) {
  return (
    <div className="flex w-full max-w-[85%] flex-col gap-2">
      {tools.map((tool) => (
        <article key={tool.id} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
          <p className="text-xs text-muted-foreground">사용 도구</p>
          <p className="font-medium">{tool.name}</p>
          <p className="text-xs text-muted-foreground">{tool.server}</p>
          <p className="mt-2 text-xs text-muted-foreground">매개변수</p>
          <pre className="mt-1 overflow-x-auto font-mono text-xs wrap-break-word whitespace-pre-wrap">{tool.arguments || "{}"}</pre>
          {tool.status === "running" ? <p className="mt-2 text-xs text-muted-foreground">이 도구를 사용하고 있습니다</p> : null}
          {tool.images && tool.images.length > 0 ? (
            <div className="mt-2 flex flex-col gap-2">
              {tool.images.map((src, index) => (
                // The image comes from the connected MCP server, not a known remote host.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={index}
                  src={src}
                  alt="생성된 이미지"
                  className="max-h-80 max-w-full rounded-md border border-border object-contain"
                />
              ))}
            </div>
          ) : null}
          {tool.status === "done" ? (
            <>
              <p className="mt-2 text-xs text-muted-foreground">결과</p>
              <pre className="mt-1 overflow-x-auto font-mono text-xs wrap-break-word whitespace-pre-wrap">{tool.preview}</pre>
            </>
          ) : null}
          {tool.status === "error" ? <p className="mt-2 text-sm text-destructive">{tool.preview || "도구를 실행하지 못했습니다."}</p> : null}
        </article>
      ))}
    </div>
  )
}
