/**
 * Minimal Server-Sent Events reader for provider streams. Yields the joined
 * `data:` payload of every event, ignoring comments and event names because
 * both providers address their payloads by a JSON `type` or shape.
 */

/** Throw a stable error when a provider answered without a body. */
function assertBody(body, label) {
  if (body === null || body === undefined) {
    throw new Error(`${label} returned no response body`)
  }
  return body
}

/**
 * Iterate the data payloads of one SSE response body.
 * @param {ReadableStream<Uint8Array> | null} body - the response body.
 * @param {string} label - provider name for the missing-body diagnostic.
 * @returns {AsyncGenerator<string>} one JSON (or `[DONE]`) payload per event.
 */
export async function* sseData(body, label) {
  const stream = assertBody(body, label)
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of stream) {
    buffer += decoder.decode(chunk, { stream: true })
    let boundary = findBoundary(buffer)
    while (boundary !== -1) {
      const raw = buffer.slice(0, boundary.index)
      buffer = buffer.slice(boundary.index + boundary.length)
      const payload = dataPayload(raw)
      if (payload !== undefined) yield payload
      boundary = findBoundary(buffer)
    }
  }
  buffer += decoder.decode()
  const tail = dataPayload(buffer)
  if (tail !== undefined) yield tail
}

function findBoundary(buffer) {
  const lf = buffer.indexOf('\n\n')
  const crlf = buffer.indexOf('\r\n\r\n')
  if (lf === -1 && crlf === -1) return -1
  if (crlf === -1 || (lf !== -1 && lf < crlf)) return { index: lf, length: 2 }
  return { index: crlf, length: 4 }
}

function dataPayload(raw) {
  const lines = raw.split(/\r?\n/)
  const data = []
  for (const line of lines) {
    if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
  }
  if (data.length === 0) return undefined
  return data.join('\n')
}
