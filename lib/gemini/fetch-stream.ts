import { quotaWaitMessage } from "@/lib/chat/errors"
import { QuotaError } from "@/lib/gemini/errors"

const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504])
const MAX_ATTEMPTS = 3
const RATE_WAIT_LIMIT = 20_000

const TOOL_GUIDE =
  "연결된 도구가 질문에 필요하면 호출하세요. 도구 결과를 받은 뒤에는 그 결과만 근거로 최종 답을 작성하세요. 스키마에 없는 매개변수는 넣지 마세요."

export async function fetchGeminiStream(
  url: string,
  apiKey: string,
  contents: unknown,
  signal: AbortSignal,
  tools?: unknown,
  guide = false,
): Promise<Response> {
  let lastResponse: Response | null = null
  let lastError: unknown
  let rateWaits = 0

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    if (signal.aborted) throw abortError()
    if (attempt > 0) await wait(400 * 2 ** (attempt - 1), signal)

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(requestBody(contents, tools, guide)),
        cache: "no-store",
        signal,
      })
      if (response.ok && response.body) return response
      const failure = await readFailure(response)
      if (
        failure.status === 429 &&
        failure.quota !== "daily" &&
        failure.retryMs &&
        failure.retryMs <= RATE_WAIT_LIMIT &&
        rateWaits < 1
      ) {
        rateWaits += 1
        await wait(failure.retryMs, signal)
        continue
      }
      if (failure.status === 429) throw new QuotaError(quotaWaitMessage(failure.retryMs))
      lastResponse = response
      lastError = undefined
      if (!RETRYABLE_STATUS.has(response.status)) return response
    } catch (error) {
      if (signal.aborted || isAbortError(error) || error instanceof QuotaError) throw error
      lastResponse = null
      lastError = error
    }
  }

  if (lastResponse) return lastResponse
  throw lastError instanceof Error ? lastError : new Error("upstream")
}

async function readFailure(response: Response) {
  const headerDelay = retryAfterMs(response.headers.get("retry-after"))
  let quota = "unknown"
  let retryMs = headerDelay
  try {
    const payload = JSON.parse(await response.text()) as { error?: { details?: unknown } }
    const details = Array.isArray(payload.error?.details) ? payload.error.details : []
    for (const detail of details) {
      if (!detail || typeof detail !== "object") continue
      const record = detail as { retryDelay?: unknown; violations?: unknown }
      if (typeof record.retryDelay === "string") retryMs = delayMs(record.retryDelay) ?? retryMs
      if (!Array.isArray(record.violations)) continue
      for (const violation of record.violations) {
        if (!violation || typeof violation !== "object") continue
        const metric = (violation as { quotaId?: unknown; quotaMetric?: unknown }).quotaId
        const name = typeof metric === "string" ? metric : ""
        if (/perday|daily/i.test(name)) quota = "daily"
        else if (/perminute|perhour/i.test(name)) quota = "rate"
      }
    }
  } catch {
    await response.body?.cancel().catch(() => undefined)
  }
  return { status: response.status, quota, retryMs }
}

function retryAfterMs(value: string | null) {
  if (!value) return null
  const seconds = Number(value)
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000)
  const time = Date.parse(value)
  return Number.isFinite(time) ? Math.max(0, time - Date.now()) : null
}

function delayMs(value: string) {
  const match = value.match(/^(\d+(?:\.\d+)?)s$/)
  return match ? Math.round(Number(match[1]) * 1000) : null
}

function requestBody(contents: unknown, tools: unknown, guide: boolean) {
  const body: Record<string, unknown> = { contents }
  if (tools) body.tools = tools
  if (guide) body.systemInstruction = { parts: [{ text: TOOL_GUIDE }] }
  return body
}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError())
      return
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    signal.addEventListener("abort", onAbort, { once: true })
  })
}

function abortError() {
  const error = new Error("The operation was aborted")
  error.name = "AbortError"
  return error
}

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError"
}
