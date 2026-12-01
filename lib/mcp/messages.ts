export const MCP_INVALID_MESSAGE = "서버 설정 형식이 올바르지 않습니다."
export const MCP_NOT_CONNECTED_MESSAGE = "서버에 연결되어 있지 않습니다. 연결한 뒤 다시 시도해 주세요."
export const MCP_CONNECT_MESSAGE = "서버에 연결하지 못했습니다. 주소와 명령을 확인한 뒤 다시 시도해 주세요."
export const MCP_REQUEST_MESSAGE = "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요."
export const MCP_IMPORT_MESSAGE = "가져올 설정 형식이 올바르지 않습니다."
export const MCP_IMPORT_EMPTY_MESSAGE = "가져올 서버가 없습니다."
export const MCP_AUTH_MESSAGE = "로그인이 필요합니다. 다시 로그인해 주세요."

export const MCP_MESSAGES = [
  MCP_INVALID_MESSAGE,
  MCP_NOT_CONNECTED_MESSAGE,
  MCP_CONNECT_MESSAGE,
  MCP_REQUEST_MESSAGE,
  MCP_IMPORT_MESSAGE,
  MCP_IMPORT_EMPTY_MESSAGE,
  MCP_AUTH_MESSAGE,
] as const

const KNOWN = new Set<string>(MCP_MESSAGES)

export function knownMcpMessage(value: unknown, fallback: string) {
  return typeof value === "string" && KNOWN.has(value) ? value : fallback
}

export function redactDetail(value: string) {
  const text = value
    .replace(/bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "bearer [redacted]")
    .replace(/\b(sk|ghp|gho|xox[baprs])-[A-Za-z0-9_-]+\b/g, "[redacted]")
    .replace(/(api[_-]?key|secret|password|token)\s*[=:]\s*\S+/gi, "$1=[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300)
  return text || null
}
