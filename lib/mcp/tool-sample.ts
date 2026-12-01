const MAX_DEPTH = 4
const MAX_EXAMPLE_CHARS = 4_000

export function sampleArguments(schema: unknown) {
  const value = sampleValue(schema, 0)
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  return value as Record<string, unknown>
}

export function formatSample(schema: unknown) {
  return JSON.stringify(sampleArguments(schema), null, 2)
}

function sampleValue(schema: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH || !schema || typeof schema !== "object" || Array.isArray(schema)) return "sample"
  const record = schema as Record<string, unknown>
  if ("const" in record) return record.const
  const type = schemaType(record)
  const objectLike = type === "object" || (!type && Boolean(record.properties))
  if ("default" in record && fits(record.default) && (!objectLike || isObject(record.default))) return record.default
  const example = firstExample(record)
  if (example !== undefined && fits(example) && (!objectLike || isObject(example))) return example
  if (Array.isArray(record.enum) && record.enum.length > 0) return record.enum[0]

  const branch = firstBranch(record)
  if (branch) return sampleValue(branch, depth + 1)

  if (objectLike) return sampleObject(record, depth)
  if (type === "array") {
    const item = sampleValue(record.items, depth + 1)
    return item === undefined ? [] : [item]
  }
  if (type === "integer" || type === "number") return 0
  if (type === "boolean") return false
  if (type === "null") return null
  return stringSample(record)
}

function sampleObject(record: Record<string, unknown>, depth: number) {
  const properties = record.properties
  if (!properties || typeof properties !== "object" || Array.isArray(properties)) return {}
  const fields = properties as Record<string, unknown>
  const required = Array.isArray(record.required)
    ? record.required.filter((key): key is string => typeof key === "string" && key in fields)
    : []
  const keys = required.length > 0 ? required : Object.keys(fields)
  const result: Record<string, unknown> = {}
  for (const key of keys) result[key] = sampleValue(fields[key], depth + 1)
  return result
}

function firstExample(record: Record<string, unknown>) {
  if ("example" in record) return record.example
  if (Array.isArray(record.examples) && record.examples.length > 0) return record.examples[0]
  return undefined
}

function firstBranch(record: Record<string, unknown>) {
  for (const key of ["anyOf", "oneOf", "allOf"] as const) {
    const branch = record[key]
    if (Array.isArray(branch) && branch.length > 0) return branch[0]
  }
  return null
}

function schemaType(record: Record<string, unknown>) {
  const type = record.type
  if (typeof type === "string") return type
  if (Array.isArray(type)) return type.find((item) => item !== "null") ?? type[0]
  return ""
}

function stringSample(record: Record<string, unknown>) {
  const format = typeof record.format === "string" ? record.format : ""
  if (format === "email") return "user@example.com"
  if (format === "uri" || format === "url") return "https://example.com"
  if (format === "date") return "2026-01-01"
  if (format === "date-time") return "2026-01-01T00:00:00.000Z"
  if (format === "uuid") return "00000000-0000-4000-8000-000000000000"
  return "sample"
}

function isObject(value: unknown) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function fits(value: unknown) {
  try {
    return JSON.stringify(value).length <= MAX_EXAMPLE_CHARS
  } catch {
    return false
  }
}
