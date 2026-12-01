"use client"

import { MessageSquare, Pencil, Plus, Trash2, X } from "lucide-react"
import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NEW_CHAT_TITLE } from "@/lib/chat/store"
import type { ChatSession } from "@/lib/chat/types"
import { cn } from "@/lib/utils"

type SessionListProps = {
  sessions: ChatSession[]
  activeId: string | null
  onSelect: (id: string) => void
  onRename: (id: string, title: string) => void
  onDelete: (id: string) => void
  onClose?: () => void
}

export function SessionList({
  sessions,
  activeId,
  onSelect,
  onRename,
  onDelete,
  onClose,
}: SessionListProps) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex h-14 items-center justify-between border-b border-border px-4">
        <p className="text-sm font-medium">최근 대화</p>
        {onClose ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label="목록 닫기"
            onClick={onClose}
          >
            <X />
          </Button>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
        {sessions.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">저장된 대화가 없습니다.</p>
        ) : (
          sessions.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              active={session.id === activeId}
              onSelect={onSelect}
              onRename={onRename}
              onDelete={onDelete}
            />
          ))
        )}
      </div>
    </div>
  )
}

function SessionRow({
  session,
  active,
  onSelect,
  onRename,
  onDelete,
}: {
  session: ChatSession
  active: boolean
  onSelect: (id: string) => void
  onRename: (id: string, title: string) => void
  onDelete: (id: string) => void
}) {
  const label = session.title || NEW_CHAT_TITLE
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(label)
  const skipBlur = useRef(false)

  function commit() {
    if (skipBlur.current) return
    skipBlur.current = true
    const next = draft.trim().slice(0, 80)
    setEditing(false)
    if (next && next !== label) onRename(session.id, next)
  }

  function cancel() {
    skipBlur.current = true
    setEditing(false)
  }

  if (editing) {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault()
          commit()
        }}
      >
        <Input
          value={draft}
          aria-label={`${label} 대화명`}
          maxLength={80}
          autoFocus
          className="h-8 text-sm"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return
            event.preventDefault()
            cancel()
          }}
        />
      </form>
    )
  }

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        className={cn(
          "min-w-0 flex-1 truncate rounded-lg px-2.5 py-2 text-left text-sm",
          active ? "bg-muted font-medium text-foreground" : "text-foreground hover:bg-muted",
        )}
        aria-current={active ? "page" : undefined}
        onClick={() => onSelect(session.id)}
      >
        {label}
      </button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={`${label} 이름 바꾸기`}
        onClick={() => {
          skipBlur.current = false
          setDraft(label)
          setEditing(true)
        }}
      >
        <Pencil />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={`${label} 삭제`}
        onClick={() => onDelete(session.id)}
      >
        <Trash2 />
      </Button>
    </div>
  )
}

export function EmptyThread({ loading, failed = false }: { loading: boolean; failed?: boolean }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <MessageSquare />
      </div>
      <div className="max-w-sm">
        {failed ? (
          <p className="text-sm text-muted-foreground">대화를 불러오지 못했습니다.</p>
        ) : loading ? (
          <p className="text-sm text-muted-foreground">대화를 불러오는 중</p>
        ) : (
          <>
            <p className="text-sm font-medium">대화를 시작해 보세요</p>
            <p className="mt-1 text-sm text-muted-foreground">
              메시지를 입력하면 응답이 이어서 나타납니다. 대화는 데이터베이스에 저장됩니다.
            </p>
          </>
        )}
      </div>
    </div>
  )
}

export function NewChatButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" variant="outline" size="sm" onClick={onClick}>
      <Plus />
      새 대화
    </Button>
  )
}
