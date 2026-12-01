"use client"

import { Send, Square } from "lucide-react"
import { useId, useState } from "react"
import type { KeyboardEvent } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"

type ComposerProps = {
  disabled: boolean
  streaming: boolean
  error: string | null
  onSend: (text: string) => boolean
  onStop: () => void
  onRetry: () => void
}

export function Composer({
  disabled,
  streaming,
  error,
  onSend,
  onStop,
  onRetry,
}: ComposerProps) {
  const [draft, setDraft] = useState("")
  const fieldId = useId()
  const hintId = useId()
  const canSend = draft.trim().length > 0 && !disabled && !streaming

  function submit() {
    if (!canSend) return
    if (onSend(draft)) setDraft("")
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    submit()
  }

  return (
    <form
      className="mx-auto flex w-full max-w-3xl flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      {error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <p>{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            다시 시도
          </Button>
        </div>
      ) : null}
      <div className="flex items-end gap-2">
        <label htmlFor={fieldId} className="sr-only">
          메시지
        </label>
        <Textarea
          id={fieldId}
          value={draft}
          placeholder="메시지를 입력하세요"
          rows={2}
          maxLength={20000}
          disabled={disabled}
          autoFocus={!disabled}
          aria-describedby={hintId}
          className="max-h-40"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {streaming ? (
          <Button type="button" variant="outline" onClick={onStop}>
            <Square />
            중지
          </Button>
        ) : (
          <Button type="submit" disabled={!canSend}>
            <Send />
            보내기
          </Button>
        )}
      </div>
      <p id={hintId} className="text-xs text-muted-foreground">
        Enter로 전송, Shift+Enter로 줄바꿈. / 는 프롬프트 힌트입니다.
      </p>
    </form>
  )
}
