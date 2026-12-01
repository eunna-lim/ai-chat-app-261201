"use client"

import { Menu, Plug } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { AccountMenu } from "@/components/auth/account-menu"
import { Composer } from "@/components/chat/composer"
import { EmptyThread, NewChatButton, SessionList } from "@/components/chat/session-list"
import { MessageList } from "@/components/chat/message-list"
import { Button, buttonVariants } from "@/components/ui/button"
import { useChat } from "@/hooks/use-chat"
import { useMcpServers } from "@/hooks/use-mcp-servers"
import { cn } from "@/lib/utils"

export function ChatScreen({ model }: { model: string }) {
  const chat = useChat()
  const mcp = useMcpServers()
  const connected = Object.values(mcp.links).filter((link) => link.status === "connected").length
  const [listOpen, setListOpen] = useState(false)
  const messages = chat.active?.messages ?? []

  return (
    <div className="flex h-dvh min-h-0 bg-background text-foreground">
      {listOpen ? (
        <button
          type="button"
          className="fixed inset-0 z-20 bg-foreground/40 md:hidden"
          aria-label="목록 닫기"
          onClick={() => setListOpen(false)}
        />
      ) : null}
      <aside
        className={cn(
          "z-30 min-h-0 w-72 shrink-0 flex-col border-r border-border bg-background",
          listOpen ? "fixed inset-y-0 flex" : "hidden",
          "md:static md:flex",
        )}
      >
        <SessionList
          sessions={chat.sessions}
          activeId={chat.active?.id ?? null}
          onSelect={(id) => {
            chat.selectSession(id)
            setListOpen(false)
          }}
          onRename={chat.renameSession}
          onDelete={chat.removeSession}
          onClose={() => setListOpen(false)}
        />
      </aside>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label="최근 대화"
            aria-expanded={listOpen}
            onClick={() => setListOpen(true)}
          >
            <Menu />
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="text-sm font-medium">채팅</h1>
            <p className="truncate font-mono text-xs text-muted-foreground">
              {model}
              {connected > 0 ? " · MCP 도구 사용" : ""}
            </p>
          </div>
          <Link href="/inspector" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            <Plug />
            MCP
          </Link>
          <NewChatButton onClick={chat.newChat} />
          <AccountMenu />
        </header>
        {chat.ready && messages.length > 0 ? (
          <MessageList messages={messages} streaming={chat.streaming} />
        ) : (
          <div className="min-h-0 flex-1">
            <EmptyThread loading={!chat.ready && !chat.storageWarning} failed={!chat.ready && Boolean(chat.storageWarning)} />
          </div>
        )}
        {chat.ready && chat.storageWarning ? (
          <p className="px-4 pt-3 text-center text-xs text-destructive">{chat.storageWarning}</p>
        ) : null}
        <div className="shrink-0 border-t border-border px-4 py-4">
          <Composer
            key={chat.active?.id ?? "pending"}
            disabled={!chat.ready}
            streaming={chat.streaming}
            error={chat.error}
            onSend={chat.send}
            onStop={chat.stop}
            onRetry={chat.retry}
          />
        </div>
      </section>
    </div>
  )
}
