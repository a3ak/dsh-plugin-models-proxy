/**
 * Gemini wire format: request serialization for the Code Assist (or Generative
 * Language) endpoint and translation of its event stream into harness chunks.
 * Pure functions, so the transport and the adapter class own only I/O and
 * error mapping.
 */

import { geminiThinkingConfig } from '../reasoning.js'

/** Join the text blocks of one message content array. */
function textOf(content) {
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

/** Tool-call blocks of one assistant message content array. */
function toolCallsOf(content) {
  if (!Array.isArray(content)) return []
  return content.filter(block => block !== null && typeof block === 'object' && block.type === 'tool-call')
}

/** Split the leading system/developer text away from the conversation. */
export function splitSystem(options) {
  const parts = []
  if (typeof options.system === 'string' && options.system.trim() !== '') parts.push(options.system)
  const messages = []
  for (const message of options.messages) {
    if (message.role === 'system' || message.role === 'developer') {
      const text = textOf(message.content)
      if (text !== '') parts.push(text)
      continue
    }
    messages.push(message)
  }
  return { system: parts.join('\n\n'), messages }
}

/** Project the harness message list into Gemini `contents`. */
export function contentsOf(messages) {
  /** Tool-call ids resolved to the declared function name Gemini requires. */
  const names = new Map()
  const contents = []
  for (const message of messages) {
    if (message.role === 'system' || message.role === 'developer') continue
    if (message.role === 'assistant') {
      const parts = []
      const text = textOf(message.content)
      if (text !== '') parts.push({ text })
      for (const call of toolCallsOf(message.content)) {
        names.set(String(call.id), String(call.name))
        let args
        try {
          args = JSON.parse(String(call.arguments ?? '{}'))
        } catch {
          args = { value: String(call.arguments ?? '') }
        }
        parts.push({ functionCall: { name: String(call.name), args } })
      }
      if (parts.length > 0) contents.push({ role: 'model', parts })
      continue
    }
    if (message.role === 'tool') {
      const callId = String(message.toolCallId ?? message.source?.callId ?? '')
      const name = names.get(callId) ?? 'tool'
      contents.push({
        role: 'user',
        parts: [{ functionResponse: { name, response: { content: textOf(message.content) } } }],
      })
      continue
    }
    contents.push({ role: 'user', parts: [{ text: textOf(message.content) }] })
  }
  return contents
}

/**
 * Build one Gemini request.
 * @param {object} options - assembled harness request.
 * @param {{ apiBaseUrl: string, projectId: string }} settings - provider settings.
 * @returns {{ endpoint: string, payload: object }} the endpoint and request body.
 */
export function buildGeminiRequest(options, settings) {
  const { system, messages } = splitSystem(options)
  const thinkingConfig = geminiThinkingConfig(options.model, options.reasoningEffort)
  const generationConfig = {
    ...thinkingConfig === undefined ? {} : { thinkingConfig },
    ...options.temperature === undefined ? {} : { temperature: options.temperature },
    ...options.maxTokens === undefined ? {} : { maxOutputTokens: options.maxTokens },
  }
  const request = {
    contents: contentsOf(messages),
    ...system === '' ? {} : { systemInstruction: { parts: [{ text: system }] } },
    ...options.tools === undefined || options.tools.length === 0 ? {} : {
      tools: [{
        functionDeclarations: options.tools.map(tool => ({
          name: tool.name,
          description: tool.description ?? '',
          parameters: tool.parameters ?? { type: 'object', properties: {} },
        })),
      }],
    },
    ...Object.keys(generationConfig).length === 0 ? {} : { generationConfig },
  }
  const base = settings.apiBaseUrl.replace(/\/+$/, '')
  const codeAssist = base.includes('cloudcode-pa.googleapis.com')
  const endpoint = codeAssist
    ? `${base}:streamGenerateContent?alt=sse`
    : `${base}/models/${encodeURIComponent(options.model)}:streamGenerateContent?alt=sse`
  const payload = codeAssist
    ? {
        model: options.model,
        ...settings.projectId === '' ? {} : { project: settings.projectId },
        request,
      }
    : request
  return { endpoint, payload }
}

/** Map Gemini `usageMetadata` onto the harness token accounting. */
export function usageOf(metadata) {
  if (metadata === null || typeof metadata !== 'object') return undefined
  const prompt = Number.isFinite(metadata.promptTokenCount) ? metadata.promptTokenCount : 0
  const output = Number.isFinite(metadata.candidatesTokenCount) ? metadata.candidatesTokenCount : 0
  const cached = Number.isFinite(metadata.cachedContentTokenCount) ? metadata.cachedContentTokenCount : 0
  const reasoning = Number.isFinite(metadata.thoughtsTokenCount) ? metadata.thoughtsTokenCount : 0
  return {
    inputTokens: Math.max(0, prompt - cached),
    outputTokens: output,
    ...Number.isFinite(metadata.totalTokenCount) ? { totalTokens: metadata.totalTokenCount } : {},
    ...cached > 0 ? { cacheReadTokens: cached } : {},
    ...reasoning > 0 ? { reasoningTokens: reasoning } : {},
  }
}

/**
 * Translate Gemini `streamGenerateContent` events into harness chunks.
 * @param {AsyncIterable<object>} events - parsed SSE payloads.
 * @returns {AsyncGenerator<object>} block, usage, and finish chunks in stream order.
 * @throws {Error} when the prompt was blocked or the response stopped for safety.
 */
export async function* translateGeminiEvents(events) {
  let nextIndex = 0
  let textIndex
  let textBuffer = ''
  let reasoningIndex
  let reasoningBuffer = ''
  let usage
  let finishKind = 'stop'
  let sawToolCall = false
  let toolCounter = 0

  for await (const event of events) {
    const container = event?.response ?? event
    if (container?.promptFeedback?.blockReason !== undefined) {
      throw new Error(`Gemini blocked the prompt: ${String(container.promptFeedback.blockReason)}`)
    }
    const candidate = Array.isArray(container?.candidates) ? container.candidates[0] : undefined
    const parts = candidate?.content?.parts
    if (Array.isArray(parts)) {
      for (const part of parts) {
        if (typeof part?.text === 'string' && part.text !== '') {
          if (part.thought === true) {
            if (reasoningIndex === undefined) {
              reasoningIndex = nextIndex++
              yield { type: 'block-start', index: reasoningIndex, blockType: 'reasoning' }
            }
            reasoningBuffer += part.text
            yield { type: 'reasoning-delta', index: reasoningIndex, text: part.text }
          } else {
            if (textIndex === undefined) {
              textIndex = nextIndex++
              yield { type: 'block-start', index: textIndex, blockType: 'text' }
            }
            textBuffer += part.text
            yield { type: 'text-delta', index: textIndex, text: part.text }
          }
        }
        if (part?.functionCall !== null && typeof part?.functionCall === 'object') {
          const index = nextIndex++
          const id = `call_gemini_${Date.now().toString(36)}_${toolCounter++}`
          const name = String(part.functionCall.name ?? 'unknown')
          const args = JSON.stringify(part.functionCall.args ?? {})
          yield { type: 'block-start', index, blockType: 'tool-call' }
          yield { type: 'tool-call-delta', index, id, name, argumentsDelta: args }
          yield { type: 'block-end', index, block: { type: 'tool-call', id, name, arguments: args } }
          sawToolCall = true
        }
      }
    }
    usage = usageOf(container?.usageMetadata) ?? usage
    if (typeof candidate?.finishReason === 'string') {
      if (candidate.finishReason === 'MAX_TOKENS') finishKind = 'max-tokens'
      else if (candidate.finishReason === 'SAFETY' || candidate.finishReason === 'PROHIBITED_CONTENT'
        || candidate.finishReason === 'BLOCKLIST') {
        throw new Error(`Gemini stopped the response: ${candidate.finishReason}`)
      }
    }
  }

  if (reasoningIndex !== undefined) {
    yield { type: 'block-end', index: reasoningIndex, block: { type: 'reasoning', text: reasoningBuffer } }
  }
  if (textIndex !== undefined) {
    yield { type: 'block-end', index: textIndex, block: { type: 'text', text: textBuffer } }
  }
  if (usage !== undefined) yield { type: 'usage', usage }
  yield { type: 'finish', reason: { kind: sawToolCall ? 'tool-calls' : finishKind } }
}
