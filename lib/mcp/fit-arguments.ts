const MAX_DEPTH = 6

export function fitArguments(schema: unknown, args: Record<string, unknown>) {
  const fitted = fitValue(schema, args, 0)
  if (!fitted || typeof fitted !== "object" || Array.isArray(fitted)) return args
  return fitted as Record<string, unknown>
}

function fitValue(schema: unknown, value: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH || !schema || typeof schema !== "object" || Array.isArray(schema)) return value
  const record = schema as Record<string, unknown>
  if (Array.isArray(value) && schemaType(record) === "array") {
    return value.map((item) => fitValue(record.items, item, depth + 1))
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return value
  if (schemaType(record) === "object" || record.properties || record.allOf || record.anyOf || record.oneOf) {
    return fitObject(record, value as Record<string, unknown>, depth)
  }
  return value
}

function fitObject(schema: Record<string, unknown>, value: Record<string, unknown>, depth: number) {
  const properties = collectProperties(schema)
  const closed = isClosed(schema)
  const next: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    if (closed && !(key in properties)) continue
    const child = properties[key]
    next[key] = child ? fitValue(child, item, depth + 1) : item
  }
  return next
}

function collectProperties(schema: Record<string, unknown>) {
  const properties: Record<string, unknown> = {}
  if (schema.properties && typeof schema.properties === "object" && !Array.isArray(schema.properties)) {
    Object.assign(properties, schema.properties)
  }
  for (const key of ["allOf", "anyOf", "oneOf"] as const) {
    const branches = schema[key]
    if (!Array.isArray(branches)) continue
    for (const branch of branches) {
      if (!branch || typeof branch !== "object" || Array.isArray(branch)) continue
      Object.assign(properties, collectProperties(branch as Record<string, unknown>))
    }
  }
  return properties
}

function isClosed(schema: Record<string, unknown>): boolean {
  if (schema.additionalProperties === false || schema.unevaluatedProperties === false) return true
  const allOf = schema.allOf
  if (Array.isArray(allOf) && allOf.some((branch) => isSchema(branch) && isClosed(branch))) return true
  const alternatives = [schema.anyOf, schema.oneOf].filter(Array.isArray)
  return alternatives.some(
    (branches) => branches.length > 0 && branches.every((branch) => isSchema(branch) && isClosed(branch)),
  )
}

function isSchema(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function schemaType(record: Record<string, unknown>) {
  const type = record.type
  if (typeof type === "string") return type
  if (Array.isArray(type)) return type.find((item) => item !== "null") ?? ""
  return ""
}
