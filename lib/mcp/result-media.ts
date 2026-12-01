const MAX_IMAGE_CHARS = 8_000_000
const IMAGE_PLACEHOLDER = "[image]"
const IMAGE_TOO_LARGE = "[이미지가 너무 커서 표시하지 않습니다.]"

const MIME_BY_PREFIX = [
  ["iVBORw0KGgo", "image/png"],
  ["/9j/", "image/jpeg"],
  ["R0lGOD", "image/gif"],
  ["UklGR", "image/webp"],
] as const

export type ResultImage = {
  src: string
  alt: string
}

export function resultImages(value: unknown): ResultImage[] {
  const images: ResultImage[] = []
  collect(value, images)
  return images
}

export function redactResultImages(value: unknown): unknown {
  if (typeof value === "string") return srcFromText(value) ? IMAGE_PLACEHOLDER : value
  if (Array.isArray(value)) return value.map(redactResultImages)
  if (!value || typeof value !== "object") return value
  const record = value as Record<string, unknown>
  if (srcFromBlock(record)) {
    const next: Record<string, unknown> = { ...record }
    for (const key of ["data", "blob", "text"] as const) {
      if (typeof next[key] === "string") next[key] = IMAGE_PLACEHOLDER
    }
    return next
  }
  const next: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(record)) next[key] = redactResultImages(item)
  return next
}

export function preservedImageText(value: string) {
  if (!looksLikeImage(value)) return null
  if (value.length > MAX_IMAGE_CHARS) return IMAGE_TOO_LARGE
  return value
}

function collect(value: unknown, images: ResultImage[]) {
  if (typeof value === "string") {
    const src = srcFromText(value)
    if (src) images.push({ src, alt: "생성된 이미지" })
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collect(item, images)
    return
  }
  if (!value || typeof value !== "object") return
  const record = value as Record<string, unknown>
  const src = srcFromBlock(record)
  if (src) {
    images.push({ src, alt: "생성된 이미지" })
    return
  }
  for (const item of Object.values(record)) collect(item, images)
}

function srcFromBlock(record: Record<string, unknown>) {
  const data = typeof record.data === "string" ? record.data : typeof record.blob === "string" ? record.blob : ""
  if (!data) return null
  const mime = typeof record.mimeType === "string" ? record.mimeType : ""
  const imageBlock = record.type === "image" || mime.toLowerCase().startsWith("image/")
  if (!imageBlock) return srcFromText(data)
  return srcFromPayload(mime, data) ?? srcFromText(data)
}

function srcFromText(value: string) {
  const direct = srcFromPure(value.trim())
  if (direct) return direct
  const match = value.match(/(?:iVBORw0KGgo|\/9j\/|R0lGOD|UklGR)[A-Za-z0-9+/=\s]{32,}/)
  if (!match) return null
  return srcFromPure(match[0])
}

function srcFromPure(value: string) {
  const dataUrl = value.match(/^data:(image\/(?:png|jpeg|jpg|gif|webp));base64,([A-Za-z0-9+/=\s]+)$/i)
  if (dataUrl) {
    const mime = dataUrl[1].toLowerCase() === "image/jpg" ? "image/jpeg" : dataUrl[1].toLowerCase()
    const payload = dataUrl[2].replace(/\s/g, "")
    if (!isBase64(payload) || payload.length > MAX_IMAGE_CHARS) return null
    return `data:${mime};base64,${payload}`
  }
  const compact = value.replace(/\s/g, "")
  if (compact.length > MAX_IMAGE_CHARS || !isBase64(compact)) return null
  const mime = MIME_BY_PREFIX.find(([prefix]) => compact.startsWith(prefix))?.[1]
  if (!mime) return null
  return `data:${mime};base64,${compact}`
}

function srcFromPayload(mime: string, data: string) {
  const fromText = srcFromText(data)
  if (fromText) return fromText
  const type = mime.toLowerCase().split(";")[0]?.trim() ?? ""
  const normalized = type === "image/jpg" ? "image/jpeg" : type
  if (!["image/png", "image/jpeg", "image/gif", "image/webp"].includes(normalized)) return null
  const payload = data.replace(/\s/g, "")
  if (!isBase64(payload) || payload.length > MAX_IMAGE_CHARS) return null
  return `data:${normalized};base64,${payload}`
}

function looksLikeImage(value: string) {
  const trimmed = value.trim()
  if (/^data:image\/(?:png|jpeg|jpg|gif|webp);base64,/i.test(trimmed)) return true
  const compact = trimmed.replace(/\s/g, "")
  return MIME_BY_PREFIX.some(([prefix]) => compact.startsWith(prefix))
}

function isBase64(value: string) {
  return value.length >= 32 && value.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value)
}
