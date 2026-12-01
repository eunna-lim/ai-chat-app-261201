const MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/

function readModelId(): string | null {
  const raw = (process.env.LLM_MODEL ?? process.env.GEMINI_MODEL)?.trim() ?? ""
  const model = raw.replace(/^models\//, "")
  return MODEL_PATTERN.test(model) ? model : null
}

export function readGeminiEnv(): { apiKey: string; model: string } | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  const model = readModelId()
  if (!apiKey || !model) return null
  return { apiKey, model }
}

export function readModelLabel(): string {
  return readModelId() ?? "모델 미설정"
}

export function geminiStreamUrl(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`
}
