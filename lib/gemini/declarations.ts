const TYPE_NAMES: Record<string, string> = {
  object: "OBJECT",
  string: "STRING",
  number: "NUMBER",
  integer: "INTEGER",
  boolean: "BOOLEAN",
  array: "ARRAY",
}

export type GeminiToolDeclaration = {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export function geminiParameters(schema: unknown) {
  const converted = geminiSchema(schema, 0)
  if (converted.type !== "OBJECT") return { type: "OBJECT", properties: {} }
  return converted
}

function geminiSchema(schema: unknown, depth: number): Record<string, unknown> {
  if (depth > 5 || !schema || typeof schema !== "object" || Array.isArray(schema)) {
    return { type: "STRING" }
  }
  const record = schema as Record<string, unknown>
  const type = upperType(record.type) || (record.properties ? "OBJECT" : "STRING")
  const next: Record<string, unknown> = { type }
  if (typeof record.description === "string" && record.description.trim()) {
    next.description = record.description.trim().slice(0, 400)
  }
  if (Array.isArray(record.enum)) {
    const values = record.enum.filter((item) => ["string", "number", "boolean"].includes(typeof item)).slice(0, 20)
    if (values.length > 0) next.enum = values
  }
  if (type === "OBJECT") {
    const properties: Record<string, unknown> = {}
    if (record.properties && typeof record.properties === "object" && !Array.isArray(record.properties)) {
      for (const [key, value] of Object.entries(record.properties).slice(0, 30)) {
        properties[key] = geminiSchema(value, depth + 1)
      }
    }
    next.properties = properties
    if (Array.isArray(record.required)) {
      const required = record.required.filter((item): item is string => typeof item === "string" && item in properties)
      if (required.length > 0) next.required = required
    }
  }
  if (type === "ARRAY") next.items = geminiSchema(record.items, depth + 1)
  return next
}

function upperType(value: unknown) {
  const raw = Array.isArray(value) ? value.find((item) => item !== "null") : value
  return typeof raw === "string" ? TYPE_NAMES[raw.toLowerCase()] ?? "" : ""
}
