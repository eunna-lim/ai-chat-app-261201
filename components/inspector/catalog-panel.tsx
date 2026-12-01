"use client"

import { useState } from "react"
import type { FormEvent, ReactNode } from "react"
import { ResultView } from "@/components/inspector/result-view"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { McpApiResult } from "@/lib/mcp/api"
import { formatSample, sampleArguments } from "@/lib/mcp/tool-sample"
import type { McpCatalog, McpPromptInfo, McpTestRequest, McpToolInfo } from "@/lib/mcp/types"
import { cn } from "@/lib/utils"

type CatalogTab = "tools" | "prompts" | "resources"

type CatalogPanelProps = {
  catalog: McpCatalog
  onTest: (request: McpTestRequest) => Promise<McpApiResult<{ result: unknown }>>
}

export function CatalogPanel({ catalog, onTest }: CatalogPanelProps) {
  const [tab, setTab] = useState<CatalogTab>("tools")

  return (
    <section className="flex flex-col gap-4">
      <div role="tablist" aria-label="MCP 항목" className="flex gap-1">
        <TabButton selected={tab === "tools"} onClick={() => setTab("tools")}>
          Tools
        </TabButton>
        <TabButton selected={tab === "prompts"} onClick={() => setTab("prompts")}>
          Prompts
        </TabButton>
        <TabButton selected={tab === "resources"} onClick={() => setTab("resources")}>
          Resources
        </TabButton>
      </div>
      {tab === "tools" ? <ToolTab tools={catalog.tools} error={catalog.errors.tools} onTest={onTest} /> : null}
      {tab === "prompts" ? (
        <PromptTab prompts={catalog.prompts} error={catalog.errors.prompts} onTest={onTest} />
      ) : null}
      {tab === "resources" ? (
        <ResourceTab
          resources={catalog.resources}
          templates={catalog.resourceTemplates}
          error={catalog.errors.resources}
          onTest={onTest}
        />
      ) : null}
    </section>
  )
}

function ToolTab({
  tools,
  error,
  onTest,
}: {
  tools: McpToolInfo[]
  error: string | null
  onTest: CatalogPanelProps["onTest"]
}) {
  const [name, setName] = useState(tools[0]?.name ?? "")
  const [args, setArgs] = useState(() => formatSample(tools[0]?.inputSchema))
  const selected = tools.find((tool) => tool.name === name) ?? null

  function select(tool: McpToolInfo) {
    setName(tool.name)
    setArgs(formatSample(tool.inputSchema))
  }

  return (
    <div className="flex flex-col gap-3">
      <SectionError error={error} />
      {tools.length === 0 ? <EmptyText>도구가 없습니다.</EmptyText> : null}
      <ul className="flex flex-col gap-1">
        {tools.map((tool) => (
          <li key={tool.name}>
            <button
              type="button"
              className={cn(
                "w-full rounded-lg px-3 py-2 text-left hover:bg-muted",
                tool.name === name && "bg-muted",
              )}
              onClick={() => select(tool)}
            >
              <span className="block font-mono text-sm">{tool.name}</span>
              {tool.description ? <span className="mt-1 block text-xs text-muted-foreground">{tool.description}</span> : null}
            </button>
          </li>
        ))}
      </ul>
      {selected ? (
        <TestForm
          key={selected.name}
          label="인수 JSON"
          submitLabel="실행"
          secondaryLabel="샘플로 실행"
          onSecondary={async () => {
            const sample = sampleArguments(selected.inputSchema)
            setArgs(JSON.stringify(sample, null, 2))
            return run(onTest, { kind: "tool", name: selected.name, arguments: sample })
          }}
          onSubmit={async () => {
            let value: unknown
            try {
              value = JSON.parse(args)
            } catch {
              return "인수 JSON 형식이 올바르지 않습니다."
            }
            if (!value || typeof value !== "object" || Array.isArray(value)) {
              return "인수는 JSON 객체여야 합니다."
            }
            return run(onTest, { kind: "tool", name: selected.name, arguments: value as Record<string, unknown> })
          }}
        >
          {selected.inputSchema ? (
            <pre className="overflow-x-auto rounded-md bg-background p-3 font-mono text-xs wrap-break-word whitespace-pre-wrap">
              {JSON.stringify(selected.inputSchema, null, 2)}
            </pre>
          ) : null}
          <Textarea
            value={args}
            onChange={(event) => setArgs(event.target.value)}
            className="min-h-24 font-mono"
            spellCheck={false}
            aria-label="인수 JSON"
          />
        </TestForm>
      ) : null}
    </div>
  )
}

function PromptTab({
  prompts,
  error,
  onTest,
}: {
  prompts: McpPromptInfo[]
  error: string | null
  onTest: CatalogPanelProps["onTest"]
}) {
  const [name, setName] = useState(prompts[0]?.name ?? "")
  const [values, setValues] = useState<Record<string, string>>({})
  const selected = prompts.find((prompt) => prompt.name === name) ?? null
  return (
    <div className="flex flex-col gap-3">
      <SectionError error={error} />
      {prompts.length === 0 ? <EmptyText>프롬프트가 없습니다.</EmptyText> : null}
      <ul className="flex flex-col gap-1">
        {prompts.map((prompt) => (
          <li key={prompt.name}>
            <button
              type="button"
              className={cn(
                "w-full rounded-lg px-3 py-2 text-left hover:bg-muted",
                prompt.name === name && "bg-muted",
              )}
              onClick={() => setName(prompt.name)}
            >
              <span className="block font-mono text-sm">{prompt.name}</span>
              {prompt.description ? (
                <span className="mt-1 block text-xs text-muted-foreground">{prompt.description}</span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
      {selected ? (
        <TestForm
          submitLabel="가져오기"
          onSubmit={async () => {
            const missing = selected.arguments.find((argument) => argument.required && !values[argument.name]?.trim())
            if (missing) return `${missing.name} 값을 입력해 주세요.`
            const args: Record<string, string> = {}
            for (const argument of selected.arguments) args[argument.name] = values[argument.name] ?? ""
            return run(onTest, { kind: "prompt", name: selected.name, arguments: args })
          }}
        >
          {selected.arguments.map((argument) => (
            <div key={argument.name} className="flex flex-col gap-2">
              <Label htmlFor={`prompt-${selected.name}-${argument.name}`}>
                {argument.name}
                {argument.required ? " (필수)" : ""}
              </Label>
              <Input
                id={`prompt-${selected.name}-${argument.name}`}
                value={values[argument.name] ?? ""}
                onChange={(event) => setValues({ ...values, [argument.name]: event.target.value })}
              />
              {argument.description ? <p className="text-xs text-muted-foreground">{argument.description}</p> : null}
            </div>
          ))}
        </TestForm>
      ) : null}
    </div>
  )
}

function ResourceTab({
  resources,
  templates,
  error,
  onTest,
}: {
  resources: McpCatalog["resources"]
  templates: McpCatalog["resourceTemplates"]
  error: string | null
  onTest: CatalogPanelProps["onTest"]
}) {
  const [uri, setUri] = useState(resources[0]?.uri ?? "")
  return (
    <div className="flex flex-col gap-3">
      <SectionError error={error} />
      {resources.length === 0 && templates.length === 0 ? <EmptyText>리소스가 없습니다.</EmptyText> : null}
      <ul className="flex flex-col gap-1">
        {resources.map((resource) => (
          <li key={resource.uri}>
            <button
              type="button"
              className={cn("w-full rounded-lg px-3 py-2 text-left hover:bg-muted", resource.uri === uri && "bg-muted")}
              onClick={() => setUri(resource.uri)}
            >
              <span className="block text-sm">{resource.name}</span>
              <span className="mt-1 block truncate font-mono text-xs text-muted-foreground">{resource.uri}</span>
            </button>
          </li>
        ))}
      </ul>
      {templates.length > 0 ? (
        <div className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">URI 템플릿</p>
          <ul className="flex flex-col gap-1">
            {templates.map((template) => (
              <li key={template.uriTemplate} className="rounded-lg px-3 py-2">
                <span className="block text-sm">{template.name}</span>
                <span className="mt-1 block font-mono text-xs text-muted-foreground">{template.uriTemplate}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <TestForm
        submitLabel="읽기"
        onSubmit={async () => {
          const next = uri.trim()
          if (!next) return "리소스 주소를 입력해 주세요."
          return run(onTest, { kind: "resource", uri: next })
        }}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="resource-uri">리소스 주소</Label>
          <Input id="resource-uri" value={uri} onChange={(event) => setUri(event.target.value)} spellCheck={false} />
        </div>
      </TestForm>
    </div>
  )
}

function TestForm({
  label,
  submitLabel,
  secondaryLabel,
  onSecondary,
  onSubmit,
  children,
}: {
  label?: string
  submitLabel: string
  secondaryLabel?: string
  onSecondary?: () => Promise<string | { result: unknown } | null>
  onSubmit: () => Promise<string | { result: unknown } | null>
  children: ReactNode
}) {
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<unknown>(undefined)
  const [pending, setPending] = useState(false)

  async function finish(outcome: string | { result: unknown } | null) {
    setPending(false)
    if (typeof outcome === "string") {
      setError(outcome)
      return
    }
    if (outcome) setResult(outcome.result)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError(null)
    await finish(await onSubmit())
  }

  async function runSecondary() {
    if (!onSecondary) return
    setPending(true)
    setError(null)
    await finish(await onSecondary())
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)}>
      {label ? <p className="text-xs text-muted-foreground">{label}</p> : null}
      {children}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "실행 중" : submitLabel}
        </Button>
        {secondaryLabel && onSecondary ? (
          <Button type="button" variant="outline" disabled={pending} onClick={() => void runSecondary()}>
            {secondaryLabel}
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {result !== undefined ? <ResultView result={result} /> : null}
    </form>
  )
}

async function run(onTest: CatalogPanelProps["onTest"], request: McpTestRequest) {
  const result = await onTest(request)
  if (!result.ok) {
    if (result.aborted) return null
    return result.detail ? `${result.message} ${result.detail}` : result.message
  }
  return { result: result.data.result }
}

function TabButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean
  onClick: () => void
  children: string
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      className={cn(
        "rounded-lg px-3 py-1.5 text-sm",
        selected ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted",
      )}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function SectionError({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  )
}

function EmptyText({ children }: { children: string }) {
  return <p className="text-sm text-muted-foreground">{children}</p>
}
