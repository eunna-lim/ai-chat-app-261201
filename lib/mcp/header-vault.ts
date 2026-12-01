import { hydrateClientSlot, persistHeaderValues } from "@/lib/mcp/client-slot"

export function headerValues(id: string) {
  return { ...(hydrateClientSlot().headers.get(id) ?? {}) }
}

export function setHeaderValues(id: string, headers: Record<string, string>) {
  const next: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers)) {
    const name = key.trim()
    const text = value.trim()
    if (!name || !text) continue
    next[name] = text
  }
  const slot = hydrateClientSlot()
  if (Object.keys(next).length === 0) slot.headers.delete(id)
  else slot.headers.set(id, next)
  persistHeaderValues()
}

export function clearHeaderValues(id: string) {
  hydrateClientSlot().headers.delete(id)
  persistHeaderValues()
}
