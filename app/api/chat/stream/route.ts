import {
  acceptChatError,
  AUTH_REQUIRED_MESSAGE,
  BLOCKED_MESSAGE,
  CONFIG_ERROR_MESSAGE,
  INVALID_REQUEST_MESSAGE,
  QUOTA_MESSAGE,
  STREAM_ERROR_MESSAGE,
} from "@/lib/chat/errors"
import { runChatStream } from "@/lib/chat/run-stream"
import { parseChatRequest } from "@/lib/chat/request"
import { toGeminiContents } from "@/lib/gemini/contents"
import { readGeminiEnv } from "@/lib/gemini/config"
import { BlockedError, QuotaError } from "@/lib/gemini/errors"
import { requireUser } from "@/lib/supabase/server"

export const maxDuration = 60

export async function POST(request: Request) {
  if (!(await requireUser())) return jsonError(401, "auth_required", AUTH_REQUIRED_MESSAGE)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return jsonError(400, "invalid_request", INVALID_REQUEST_MESSAGE)
  }

  const turns = parseChatRequest(body)
  if (!turns) return jsonError(400, "invalid_request", INVALID_REQUEST_MESSAGE)

  const env = readGeminiEnv()
  if (!env) return jsonError(500, "config_error", CONFIG_ERROR_MESSAGE)

  const contents = toGeminiContents(turns)
  if (!contents) return jsonError(400, "invalid_request", INVALID_REQUEST_MESSAGE)

  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (data: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
      }

      try {
        await runChatStream({
          contents,
          apiKey: env.apiKey,
          model: env.model,
          signal: request.signal,
          send,
        })
        controller.close()
      } catch (error) {
        if (request.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
          controller.close()
          return
        }
        const blocked = error instanceof BlockedError
        const quota = error instanceof QuotaError
        try {
          send({
            type: "error",
            code: quota ? "quota" : blocked ? "blocked" : "upstream_error",
            message: quota
              ? (acceptChatError(error.message) ?? QUOTA_MESSAGE)
              : blocked
                ? BLOCKED_MESSAGE
                : STREAM_ERROR_MESSAGE,
          })
        } catch {
          // The client already disconnected.
        }
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  })
}

function jsonError(status: number, code: string, message: string) {
  return Response.json({ code, message }, { status })
}
