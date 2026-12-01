"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { HeaderDraft } from "@/lib/mcp/types"

type HeaderFieldsProps = {
  rows: HeaderDraft[]
  onChange: (rows: HeaderDraft[]) => void
  editableKeys?: boolean
  manageRows?: boolean
}

export function HeaderFields({ rows, onChange, editableKeys = false, manageRows = false }: HeaderFieldsProps) {
  if (rows.length === 0 && !manageRows) return null

  function update(index: number, patch: Partial<HeaderDraft>) {
    onChange(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)))
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-sm">헤더</legend>
      <p className="text-xs text-muted-foreground">
        도구가 요청 헤더를 요구하면 이름과 값을 추가하세요. 값은 이 브라우저에 남고, 설정을 내보낼 때는 빠집니다.
      </p>
      {rows.map((row, index) => (
        <div key={index} className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            aria-label={`헤더 이름 ${index + 1}`}
            value={row.key}
            readOnly={!editableKeys}
            spellCheck={false}
            autoComplete="off"
            maxLength={100}
            placeholder="헤더 이름"
            className="sm:flex-1"
            onChange={(event) => update(index, { key: event.target.value })}
          />
          <Input
            aria-label={`${row.key || "헤더"} 값`}
            value={row.value}
            spellCheck={false}
            autoComplete="off"
            maxLength={4000}
            placeholder="값을 입력하세요"
            className="sm:flex-1"
            onChange={(event) => update(index, { value: event.target.value })}
          />
          {manageRows ? (
            <Button type="button" variant="outline" size="sm" onClick={() => onChange(rows.filter((_, rowIndex) => rowIndex !== index))}>
              삭제
            </Button>
          ) : null}
        </div>
      ))}
      {manageRows ? (
        <div>
          <Button type="button" variant="outline" size="sm" onClick={() => onChange([...rows, { key: "", value: "" }])}>
            헤더 추가
          </Button>
        </div>
      ) : null}
    </fieldset>
  )
}
