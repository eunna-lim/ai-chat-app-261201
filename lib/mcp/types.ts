export type McpTransport = "http" | "stdio"

export type McpDraft = {
  name: string
  transport: McpTransport
  url: string
  command: string
  args: string
  cwd: string
}

export type McpServerRecord = {
  id: string
  name: string
  transport: McpTransport
  url: string
  command: string
  args: string[]
  cwd: string
  headerKeys: string[]
  updatedAt: number
}

export type HeaderDraft = {
  key: string
  value: string
}

export type McpToolInfo = {
  name: string
  description: string
  inputSchema: unknown
}

export type McpPromptArgument = {
  name: string
  description: string
  required: boolean
}

export type McpPromptInfo = {
  name: string
  description: string
  arguments: McpPromptArgument[]
}

export type McpResourceInfo = {
  uri: string
  name: string
  description: string
  mimeType: string
}

export type McpResourceTemplateInfo = {
  uriTemplate: string
  name: string
  description: string
}

export type McpCatalog = {
  tools: McpToolInfo[]
  prompts: McpPromptInfo[]
  resources: McpResourceInfo[]
  resourceTemplates: McpResourceTemplateInfo[]
  errors: {
    tools: string | null
    prompts: string | null
    resources: string | null
  }
}

export type McpTestRequest =
  | { kind: "tool"; name: string; arguments: Record<string, unknown> }
  | { kind: "prompt"; name: string; arguments: Record<string, string> }
  | { kind: "resource"; uri: string }
