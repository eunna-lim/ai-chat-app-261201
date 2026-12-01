"use client"

import { useEffect } from "react"
import { CatalogPanel } from "@/components/inspector/catalog-panel"
import { ServerForm } from "@/components/inspector/server-form"
import { Button } from "@/components/ui/button"
import { draftFromServer } from "@/lib/mcp/draft"
import type { McpLinkState } from "@/lib/mcp/link-store"
import type { McpApiResult } from "@/lib/mcp/api"
import type { HeaderDraft, McpDraft, McpServerRecord, McpTestRequest } from "@/lib/mcp/types"

type ServerDetailProps = {
  server: McpServerRecord
  link: McpLinkState
  onSave: (draft: McpDraft, headers: HeaderDraft[]) => string | null
  onConnect: () => void
  onDisconnect: () => void
  onRefresh: () => void
  onTest: (request: McpTestRequest) => Promise<McpApiResult<{ result: unknown }>>
}

export function ServerDetail({
  server,
  link,
  onSave,
  onConnect,
  onDisconnect,
  onRefresh,
  onTest,
}: ServerDetailProps) {
  useEffect(() => {
    if (link.status === "connected" && link.catalogStatus === "idle") onRefresh()
  }, [link.catalogStatus, link.status, onRefresh])

  const target = server.transport === "http" ? server.url : [server.command, ...server.args].join(" ")
  const connecting = link.status === "connecting" || link.catalogStatus === "loading"

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div>
          <h2 className="text-base font-medium">{server.name}</h2>
          <p className="mt-1 font-mono text-xs wrap-break-word text-muted-foreground">{target}</p>
          {link.serverLabel ? <p className="mt-1 text-xs text-muted-foreground">{link.serverLabel}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {link.status === "connected" ? (
            <Button type="button" variant="outline" onClick={onDisconnect}>
              연결 해제
            </Button>
          ) : (
            <Button type="button" disabled={link.status === "connecting"} onClick={onConnect}>
              {link.status === "connecting" ? "연결 중" : link.status === "error" ? "다시 연결" : "연결"}
            </Button>
          )}
          {link.status === "connected" ? (
            <Button type="button" variant="outline" disabled={connecting} onClick={onRefresh}>
              다시 조회
            </Button>
          ) : null}
        </div>
        {link.instructions ? <p className="text-sm text-muted-foreground">{link.instructions}</p> : null}
        {link.message ? (
          <p role="alert" className="text-sm text-destructive">
            {link.detail ? `${link.message} ${link.detail}` : link.message}
          </p>
        ) : null}
        {link.catalogMessage ? (
          <div className="flex flex-col gap-2">
            <p role="alert" className="text-sm text-destructive">
              {link.catalogMessage}
            </p>
            <div>
              <Button type="button" variant="outline" size="sm" onClick={onRefresh}>
                다시 시도
              </Button>
            </div>
          </div>
        ) : null}
        {link.catalogStatus === "loading" ? <p className="text-sm text-muted-foreground">목록을 불러오는 중</p> : null}
      </div>
      {link.status === "connected" && link.catalog ? <CatalogPanel catalog={link.catalog} onTest={onTest} /> : null}
      <details className="rounded-lg border border-border px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium">설정</summary>
        <div className="pt-4">
          <ServerForm
            key={`${server.id}-${server.updatedAt}`}
            initial={draftFromServer(server)}
            headerKeys={server.headerKeys}
            serverId={server.id}
            submitLabel="저장"
            onSubmit={onSave}
          />
        </div>
      </details>
    </div>
  )
}
