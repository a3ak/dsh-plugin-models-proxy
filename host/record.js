/**
 * Credential record hygiene. The credentials seam persists record payloads as
 * JSON: a value the format cannot represent (undefined, NaN, a function) makes
 * the whole write fail. A merge that keeps optional fields is the usual source,
 * so every write goes through this projection first.
 */

/**
 * Keep only values JSON can represent, dropping absent optional fields.
 * @param {Record<string, unknown>} record - candidate token record.
 * @returns {Record<string, string | number | boolean>} a JSON-safe record.
 */
export function jsonSafeRecord(record) {
  const safe = {}
  for (const [key, value] of Object.entries(record ?? {})) {
    if (typeof value === 'string' || typeof value === 'boolean') safe[key] = value
    else if (typeof value === 'number' && Number.isFinite(value)) safe[key] = value
  }
  return safe
}
