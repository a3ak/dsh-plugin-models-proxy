/**
 * Provider-neutral request projection helpers: content to text, and the HTTP
 * failure mapping both adapters share.
 */
import { LlmError } from '@deepseek-ai/dsh-llm'

/** Join the text blocks of one message content array. */
export function textOf(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
      parts.push(block.text)
    }
  }
  return parts.join('\n')
}

/** Join the tool-call blocks of one assistant message content array. */
export function toolCallsOf(content) {
  if (!Array.isArray(content)) return []
  return content.filter(block => block !== null && typeof block === 'object' && block.type === 'tool-call')
}

/** Stable `LlmError` for a non-success provider HTTP response. */
export function httpError(label, response, body) {
  const status = response.status
  const retryAfterSeconds = Number(response.headers?.get?.('retry-after'))
  const detail = typeof body === 'string' && body.trim() !== '' ? `: ${body.slice(0, 600)}` : ''
  let code
  if (status === 401 || status === 403) code = 'AUTH'
  else if (status === 402) code = 'QUOTA'
  else if (status === 429) code = 'RATE_LIMIT'
  else if (status === 408) code = 'TIMEOUT'
  else if (status >= 500) code = 'SERVER'
  else code = `HTTP_${status}`
  return new LlmError(`${label} request failed (HTTP ${status})${detail}`, code, {
    status,
    ...Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
      ? { providerRetryAfterMs: Math.round(retryAfterSeconds * 1000) }
      : {},
  })
}

/**
 * Describe one failure with the network cause Node hides behind `fetch failed`,
 * so a TLS, proxy, or DNS problem is actionable instead of generic.
 * @param {unknown} error - a thrown value, usually a TypeError from `fetch`.
 * @returns {string} the message chain and any error code.
 */
export function describeError(error) {
  if (!(error instanceof Error)) return String(error)
  const parts = [error.message]
  let cause = error.cause
  for (let depth = 0; depth < 3 && cause !== undefined && cause !== null; depth += 1) {
    if (cause instanceof Error) {
      if (!parts.includes(cause.message)) parts.push(cause.message)
      cause = cause.cause
      continue
    }
    if (typeof cause === 'string') parts.push(cause)
    break
  }
  const code = error.cause?.code ?? error.code
  return `${parts.join(': ')}${typeof code === 'string' ? ` (${code})` : ''}`
}

/** Re-raise any failure as an abort when the caller cancelled the request. */
export function abortedOr(error, signal, label) {
  if (signal?.aborted === true) return new LlmError(`${label} request aborted`, 'ABORTED', { cause: error })
  if (error instanceof LlmError) return error
  return new LlmError(`${label} request failed: ${describeError(error)}`, 'TRANSPORT', { cause: error })
}
