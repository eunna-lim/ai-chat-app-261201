"use client"

import { Download, Upload } from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { HeaderFields } from "@/components/inspector/header-fields"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { matchImport, normalizeHeaderDrafts, type ImportMatchItem } from "@/lib/mcp/config"
import type { HeaderDraft } from "@/lib/mcp/types"

const MAX_JSON_CHARS = 200_000

type ConfigTransferProps = {
  onExport: () => string
  onImport: (text: string, headersByName?: Record<string, HeaderDraft[]>) => { ok: boolean; message: string }
}

type TransferMode = "import" | "export"

export function ConfigTransfer({ onExport, onImport }: ConfigTransferProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [mode, setMode] = useState<TransferMode>("import")
  const [text, setText] = useState("")
  const [seenText, setSeenText] = useState("")
  const [headerDrafts, setHeaderDrafts] = useState<Record<string, HeaderDraft[]>>({})
  const [message, setMessage] = useState<string | null>(null)

  if (seenText !== text) {
    setSeenText(text)
    setHeaderDrafts(headerDraftsFrom(text))
  }

  function open(next: TransferMode) {
    setMode(next)
    setText(next === "export" ? onExport() : "")
    setMessage(null)
    dialogRef.current?.showModal()
  }

  function download() {
    const blob = new Blob([text], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "mcp-servers.json"
    link.click()
    URL.revokeObjectURL(url)
    setMessage("JSON 파일을 저장했습니다.")
  }

  async function copyJson() {
    try {
      await navigator.clipboard.writeText(text)
      setMessage("JSON을 복사했습니다.")
    } catch {
      textareaRef.current?.focus()
      textareaRef.current?.select()
      setMessage("복사하지 못했습니다. 아래 JSON을 선택해 복사해 주세요.")
    }
  }

  function readFile(file: File) {
    if (file.size > MAX_JSON_CHARS) {
      setMessage("가져올 설정 형식이 올바르지 않습니다.")
      return
    }
    void file.text().then((next) => {
      setText(next)
      setMessage(null)
    })
  }

  function applyImport() {
    for (const rows of Object.values(headerDrafts)) {
      const normalized = normalizeHeaderDrafts(rows)
      if (!normalized.ok) {
        setMessage(normalized.message)
        return
      }
    }
    onImport(text.length > MAX_JSON_CHARS ? "" : text, headerDrafts)
    dialogRef.current?.close()
  }

  const importing = mode === "import"

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => open("import")}>
        <Upload />
        가져오기
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={() => open("export")}>
        <Download />
        내보내기
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby="mcp-transfer-title"
        className="max-h-[calc(100%-2rem)] w-[min(100%,42rem)] overflow-y-auto rounded-lg border border-border bg-background p-4 text-foreground backdrop:bg-foreground/40"
      >
        <form
          method="dialog"
          className="flex flex-col gap-3"
          onKeyDown={(event) => {
            if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault()
          }}
        >
          <div>
            <h2 id="mcp-transfer-title" className="text-sm font-medium">
              {importing ? "설정 가져오기" : "설정 내보내기"}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {importing
                ? "JSON 파일을 올리거나 JSON을 붙여넣으면, 등록 폼 칸에 어떻게 들어가는지 아래에 표시됩니다. 헤더 값은 파일에서 가져오지 않고, 칸에 입력하면 이 브라우저에 남습니다."
                : "JSON 파일로 저장하거나, 아래 JSON을 복사합니다. 토큰과 비밀값은 포함하지 않습니다."}
            </p>
          </div>
          {importing ? (
            <>
              <input
                ref={inputRef}
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ""
                  if (file) readFile(file)
                }}
              />
              <div>
                <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
                  <Upload />
                  JSON 파일 선택
                </Button>
              </div>
            </>
          ) : null}
          <Textarea
            ref={textareaRef}
            value={text}
            spellCheck={false}
            readOnly={!importing}
            aria-label={importing ? "가져올 JSON" : "내보낼 JSON"}
            placeholder={importing ? "JSON을 붙여넣으세요" : undefined}
            className="min-h-48 font-mono"
            onChange={(event) => setText(event.target.value)}
          />
          {importing ? (
            <ImportMatch
              text={text}
              headerDrafts={headerDrafts}
              onHeaderDrafts={(name, rows) => setHeaderDrafts((current) => ({ ...current, [name]: rows }))}
            />
          ) : null}
          {message ? (
            <p role="status" className="text-sm text-muted-foreground">
              {message}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {importing ? (
              <Button type="button" size="sm" onClick={applyImport}>
                가져오기
              </Button>
            ) : (
              <>
                <Button type="button" size="sm" onClick={download}>
                  <Download />
                  JSON 파일 저장
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => void copyJson()}>
                  JSON 복사
                </Button>
              </>
            )}
            <Button type="submit" variant="ghost" size="sm">
              닫기
            </Button>
          </div>
        </form>
      </dialog>
    </>
  )
}

function headerDraftsFrom(value: string) {
  const match = value.trim() ? matchImport(value) : null
  if (!match?.ok) return {}
  const drafts: Record<string, HeaderDraft[]> = {}
  for (const item of match.items) {
    if (!item.name || item.headerKeys.length === 0) continue
    drafts[item.name] = item.headerKeys.map((key) => ({ key, value: "" }))
  }
  return drafts
}

function ImportMatch({
  text,
  headerDrafts,
  onHeaderDrafts,
}: {
  text: string
  headerDrafts: Record<string, HeaderDraft[]>
  onHeaderDrafts: (name: string, rows: HeaderDraft[]) => void
}) {
  const match = useMemo(() => (text.trim() ? matchImport(text) : null), [text])
  if (!match) return null
  if (!match.ok) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {match.message}
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">등록 폼에 들어가는 값입니다. 각 칸 아래는 JSON 키입니다.</p>
      {match.items.map((item, index) => (
        <ImportMatchCard
          key={index}
          item={item}
          headers={headerDrafts[item.name] ?? []}
          onHeaders={(rows) => onHeaderDrafts(item.name, rows)}
        />
      ))}
      {match.hidden > 0 ? (
        <p className="text-xs text-muted-foreground">{match.hidden}개는 미리보기에 표시하지 않습니다.</p>
      ) : null}
    </div>
  )
}

function ImportMatchCard({
  item,
  headers,
  onHeaders,
}: {
  item: ImportMatchItem
  headers: HeaderDraft[]
  onHeaders: (rows: HeaderDraft[]) => void
}) {
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border p-3">
      {item.fields.map((field) => (
        <div key={field.label} className="flex flex-col gap-1">
          <span className="text-sm">{field.label}</span>
          <span className="font-mono text-xs text-muted-foreground">{field.source}</span>
          {field.multiline ? (
            <Textarea
              readOnly
              value={field.value}
              aria-label={`${field.label}, ${field.source}`}
              className="min-h-16 font-mono"
            />
          ) : (
            <Input readOnly value={field.value} aria-label={`${field.label}, ${field.source}`} className="font-mono" />
          )}
        </div>
      ))}
      <HeaderFields rows={headers} editableKeys onChange={onHeaders} />
      {item.omitted.length > 0 ? (
        <p className="text-xs text-muted-foreground">{item.omitted.join(", ")} 값은 폼에 넣지 않습니다.</p>
      ) : null}
      {item.error ? (
        <p role="alert" className="text-sm text-destructive">
          {item.error}
        </p>
      ) : null}
    </article>
  )
}
