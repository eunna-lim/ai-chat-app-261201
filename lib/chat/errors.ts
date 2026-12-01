export const STREAM_ERROR_MESSAGE =
  "응답을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요."

export const EMPTY_RESPONSE_MESSAGE =
  "응답이 비어 있습니다. 다시 시도해 주세요."

export const BLOCKED_MESSAGE =
  "이 요청에는 응답할 수 없습니다. 다른 내용으로 다시 시도해 주세요."

export const CONFIG_ERROR_MESSAGE = "모델 서버 설정이 없습니다."

export const INVALID_REQUEST_MESSAGE = "메시지 형식이 올바르지 않습니다."

export const QUOTA_MESSAGE = "모델 사용 한도에 도달했습니다. 잠시 후 다시 시도해 주세요."

export const AUTH_REQUIRED_MESSAGE = "로그인이 필요합니다. 다시 로그인해 주세요."

const KNOWN_MESSAGES = new Set([
  STREAM_ERROR_MESSAGE,
  EMPTY_RESPONSE_MESSAGE,
  BLOCKED_MESSAGE,
  CONFIG_ERROR_MESSAGE,
  INVALID_REQUEST_MESSAGE,
  QUOTA_MESSAGE,
  AUTH_REQUIRED_MESSAGE,
])

const QUOTA_TIMED =
  /^모델 사용 한도에 도달했습니다\. 약 ([1-9]\d{0,3})(분|시간) 뒤에 다시 시도해 주세요\.$/

export function quotaWaitMessage(retryMs: number | null) {
  if (!retryMs || retryMs < 60_000) return QUOTA_MESSAGE
  const minutes = Math.ceil(retryMs / 60_000)
  if (minutes > 24 * 60) return QUOTA_MESSAGE
  if (minutes < 60) return `모델 사용 한도에 도달했습니다. 약 ${minutes}분 뒤에 다시 시도해 주세요.`
  const hours = Math.ceil(minutes / 60)
  return `모델 사용 한도에 도달했습니다. 약 ${hours}시간 뒤에 다시 시도해 주세요.`
}

export function acceptChatError(message: string) {
  if (KNOWN_MESSAGES.has(message)) return message
  const match = QUOTA_TIMED.exec(message)
  if (!match) return null
  const amount = Number(match[1])
  if (match[2] === "분" && amount <= 24 * 60) return message
  if (match[2] === "시간" && amount <= 24) return message
  return null
}

export function knownChatError(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null
  const message = (payload as { message?: unknown }).message
  if (typeof message !== "string") return null
  return acceptChatError(message)
}
