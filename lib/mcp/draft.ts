import type { McpDraft, McpServerRecord } from "@/lib/mcp/types"

export const EMPTY_DRAFT: McpDraft = {
  name: "",
  transport: "http",
  url: "",
  command: "",
  args: "",
  cwd: "",
}

export function draftFromServer(server: McpServerRecord): McpDraft {
  return {
    name: server.name,
    transport: server.transport,
    url: server.url,
    command: server.command,
    args: server.args.join("\n"),
    cwd: server.cwd,
  }
}
