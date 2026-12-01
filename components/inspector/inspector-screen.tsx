"use client"

import { Plus } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { AccountMenu } from "@/components/auth/account-menu"
import { ConfigTransfer } from "@/components/inspector/config-transfer"
import { ServerDetail } from "@/components/inspector/server-detail"
import { ServerForm } from "@/components/inspector/server-form"
import { ServerList } from "@/components/inspector/server-list"
import { Button, buttonVariants } from "@/components/ui/button"
import { useMcpServers } from "@/hooks/use-mcp-servers"
import { EMPTY_DRAFT } from "@/lib/mcp/draft"
import { IDLE_LINK } from "@/lib/mcp/link-store"
import type { HeaderDraft, McpDraft } from "@/lib/mcp/types"
import { cn } from "@/lib/utils"

type Editor = { key: number } | null

export function InspectorScreen() {
  const mcp = useMcpServers()
  const [creating, setCreating] = useState<Editor>(null)
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null)
  const selected =
    !creating && mcp.selectedId ? mcp.servers.find((server) => server.id === mcp.selectedId) ?? null : null
  const connectedIds = new Set(
    Object.entries(mcp.links)
      .filter(([, link]) => link.status === "connected")
      .map(([id]) => id),
  )

  function save(draft: McpDraft, headers: HeaderDraft[] = []) {
    const result = selected ? mcp.updateServer(selected.id, draft, headers) : mcp.createServer(draft, headers)
    if (!result.ok) return result.message
    setCreating(null)
    mcp.selectServer(result.server.id)
    return null
  }

  function remove(id: string) {
    const server = mcp.servers.find((item) => item.id === id)
    if (!server) return
    if (!window.confirm(`${server.name} 서버를 삭제할까요?`)) return
    mcp.deleteServer(id)
  }

  return (
    <div className="flex h-dvh min-h-0 flex-col bg-background text-foreground">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-sm font-medium">MCP Inspector</h1>
          <p className="truncate text-xs text-muted-foreground">
            서버 설정은 데이터베이스에 저장되고, 헤더 값은 이 브라우저에 남습니다.
          </p>
        </div>
        <ConfigTransfer
          onExport={mcp.exportText}
          onImport={(text, headers) => {
            const result = text
              ? mcp.importText(text, headers)
              : { ok: false as const, message: "가져올 설정 형식이 올바르지 않습니다." }
            setNotice(result)
            return result
          }}
        />
        <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
          채팅
        </Link>
        <AccountMenu />
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside className="flex w-full shrink-0 flex-col border-b border-border md:w-80 md:border-r md:border-b-0">
          <div className="flex items-center justify-between gap-2 px-4 py-3">
            <p className="text-sm font-medium">서버</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCreating({ key: Date.now() })}
            >
              <Plus />
              추가
            </Button>
          </div>
          <div className="max-h-64 overflow-y-auto md:max-h-none md:min-h-0 md:flex-1">
            {mcp.storageWarning && !mcp.ready ? (
              <p className="px-4 py-3 text-sm text-destructive">{mcp.storageWarning}</p>
            ) : mcp.ready ? (
              <ServerList
                servers={mcp.servers}
                activeId={selected?.id ?? null}
                connectedIds={connectedIds}
                onSelect={(id) => {
                  setCreating(null)
                  mcp.selectServer(id)
                }}
                onDelete={remove}
              />
            ) : (
              <p className="px-4 py-3 text-sm text-muted-foreground">서버 목록을 불러오는 중</p>
            )}
          </div>
        </aside>
        <main className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
          {mcp.ready && mcp.storageWarning ? (
            <p className="mx-auto mb-4 max-w-xl text-sm text-destructive">{mcp.storageWarning}</p>
          ) : null}
          {notice ? (
            <p
              role={notice.ok ? "status" : "alert"}
              className={cn(
                "mx-auto mb-4 max-w-xl text-sm",
                notice.ok ? "text-muted-foreground" : "text-destructive",
              )}
            >
              {notice.message}
            </p>
          ) : null}
          {creating ? (
            <ServerForm
              key={`new-${creating.key}`}
              initial={EMPTY_DRAFT}
              submitLabel="추가"
              onSubmit={save}
            />
          ) : selected ? (
            <ServerDetail
              server={selected}
              link={mcp.links[selected.id] ?? IDLE_LINK}
              onSave={save}
              onConnect={() => void mcp.connect(selected)}
              onDisconnect={() => void mcp.disconnect(selected.id)}
              onRefresh={() => void mcp.refresh(selected.id)}
              onTest={(request) => mcp.test(selected.id, request, new AbortController().signal)}
            />
          ) : (
            <div className="mx-auto flex h-full max-w-sm flex-col items-center justify-center text-center">
              <p className="text-sm font-medium">MCP 서버를 추가해 보세요</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Streamable HTTP 주소 또는 STDIO 명령을 저장한 뒤 연결하면 도구, 프롬프트, 리소스를 조회하고 실행할 수 있습니다.
                내보낸 설정에는 토큰과 비밀값을 넣지 않습니다.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
