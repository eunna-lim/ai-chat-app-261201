"use client"

import { useId, useState } from "react"
import type { FormEvent } from "react"
import { HeaderFields } from "@/components/inspector/header-fields"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { headerValues, setHeaderValues } from "@/lib/mcp/header-vault"
import type { HeaderDraft, McpDraft, McpTransport } from "@/lib/mcp/types"

const TRANSPORT_ITEMS: Record<McpTransport, string> = {
  http: "Streamable HTTP",
  stdio: "STDIO",
}

type ServerFormProps = {
  initial: McpDraft
  submitLabel: string
  headerKeys?: string[]
  serverId?: string
  onSubmit: (draft: McpDraft, headers: HeaderDraft[]) => string | null
}

export function ServerForm({ initial, submitLabel, headerKeys = [], serverId, onSubmit }: ServerFormProps) {
  const [draft, setDraft] = useState(initial)
  const [headers, setHeaders] = useState<HeaderDraft[]>(() =>
    headerKeys.map((key) => ({ key, value: serverId ? (headerValues(serverId)[key] ?? "") : "" })),
  )
  const [error, setError] = useState<string | null>(null)
  const nameId = useId()
  const transportLabelId = useId()
  const urlId = useId()
  const commandId = useId()
  const argsId = useId()
  const cwdId = useId()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const message = onSubmit(draft, draft.transport === "http" ? headers : [])
    setError(message)
  }

  return (
    <form className="mx-auto flex w-full max-w-xl flex-col gap-4" onSubmit={submit}>
      <div className="flex flex-col gap-2">
        <Label htmlFor={nameId}>이름</Label>
        <Input
          id={nameId}
          value={draft.name}
          maxLength={80}
          autoComplete="off"
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label id={transportLabelId}>전송 방식</Label>
        <Select
          items={TRANSPORT_ITEMS}
          value={draft.transport}
          onValueChange={(value) => {
            if (value !== "http" && value !== "stdio") return
            setDraft({ ...draft, transport: value })
          }}
        >
          <SelectTrigger className="w-full" aria-labelledby={transportLabelId}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="http">Streamable HTTP</SelectItem>
            <SelectItem value="stdio">STDIO</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {draft.transport === "http" ? (
        <>
          <div className="flex flex-col gap-2">
            <Label htmlFor={urlId}>서버 주소</Label>
            <Input
              id={urlId}
              value={draft.url}
              inputMode="url"
              autoComplete="off"
              maxLength={2000}
              placeholder="https://example.com/mcp"
              onChange={(event) => setDraft({ ...draft, url: event.target.value })}
            />
          </div>
          <HeaderFields
            rows={headers}
            editableKeys
            manageRows
            onChange={(next) => {
              setHeaders(next)
              if (!serverId) return
              setHeaderValues(
                serverId,
                Object.fromEntries(next.map((row) => [row.key, row.value])),
              )
            }}
          />
        </>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <Label htmlFor={commandId}>명령</Label>
            <Input
              id={commandId}
              value={draft.command}
              autoComplete="off"
              maxLength={500}
              placeholder="npx"
              spellCheck={false}
              onChange={(event) => setDraft({ ...draft, command: event.target.value })}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={argsId}>인수</Label>
            <Textarea
              id={argsId}
              value={draft.args}
              maxLength={20_000}
              spellCheck={false}
              placeholder={"한 줄에 하나씩 입력하세요"}
              className="min-h-24 font-mono"
              onChange={(event) => setDraft({ ...draft, args: event.target.value })}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={cwdId}>작업 디렉터리</Label>
            <Input
              id={cwdId}
              value={draft.cwd}
              autoComplete="off"
              maxLength={500}
              spellCheck={false}
              placeholder="선택"
              onChange={(event) => setDraft({ ...draft, cwd: event.target.value })}
            />
          </div>
        </>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit">{submitLabel}</Button>
      </div>
      <p className="text-xs text-muted-foreground">설정을 내보낼 때는 헤더 값을 포함하지 않습니다.</p>
    </form>
  )
}
