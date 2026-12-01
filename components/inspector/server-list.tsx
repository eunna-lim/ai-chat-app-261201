"use client"

import { Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { McpServerRecord } from "@/lib/mcp/types"
import { cn } from "@/lib/utils"

type ServerListProps = {
  servers: McpServerRecord[]
  activeId: string | null
  connectedIds: ReadonlySet<string>
  onSelect: (id: string) => void
  onDelete: (id: string) => void
}

export function ServerList({ servers, activeId, connectedIds, onSelect, onDelete }: ServerListProps) {
  if (servers.length === 0) {
    return <p className="px-4 py-3 text-sm text-muted-foreground">등록된 서버가 없습니다.</p>
  }

  return (
    <ul className="flex flex-col gap-1 p-2">
      {servers.map((server) => {
        const active = server.id === activeId
        const connected = connectedIds.has(server.id)
        return (
          <li key={server.id} className="flex items-center gap-1">
            <button
              type="button"
              className={cn(
                "min-w-0 flex-1 rounded-lg px-2.5 py-2 text-left",
                active ? "bg-muted text-foreground" : "text-foreground hover:bg-muted",
              )}
              aria-current={active ? "true" : undefined}
              onClick={() => onSelect(server.id)}
            >
              <span className="block truncate text-sm">{server.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {server.transport === "http" ? "Streamable HTTP" : "STDIO"}
                {connected ? " · 연결됨" : ""}
              </span>
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`${server.name} 삭제`}
              onClick={() => onDelete(server.id)}
            >
              <Trash2 />
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
