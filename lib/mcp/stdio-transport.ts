import "server-only"
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio"

export function createStdioTransport(input: { command: string; args: string[]; cwd: string }) {
  const transport = new StdioClientTransport({
    command: input.command,
    args: input.args,
    cwd: input.cwd || undefined,
    stderr: "pipe",
  })
  const chunks: string[] = []
  transport.stderr?.on("data", (chunk: Buffer | string) => {
    chunks.push(typeof chunk === "string" ? chunk : chunk.toString("utf8"))
    const joined = chunks.join("")
    if (joined.length > 4000) {
      chunks.length = 0
      chunks.push(joined.slice(-4000))
    }
  })
  return { transport, stderr: () => chunks.join("").slice(-500) }
}
