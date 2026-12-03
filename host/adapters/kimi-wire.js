/**
 * Kimi Code wire format: OpenAI-compatible chat completions for
 * `api.kimi.com/coding`. Pure functions so the adapter owns only I/O.
 */
import { kimiReasoningEffort } from '../reasoning.js'

/** Join one message's text blocks. */
function textOf(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block !== null && typeof block === 'object' && block.type === 'text')
    .map(block => String(block.text ?? ''))
    .join('')
}

/** Reasoning text of one assistant message, for Kimi's replay requirement. */
function reasoningOf(content) {
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block !== null && typeof block === 'object' && block.type === 'reasoning')
    .map(block => String(block.text ?? ''))
    .join('')
}

/** Tool calls of one assistant message. */
function toolCallsOf(content) {
  if (!Array.isArray(content)) return []
  return content.filter(block => block !== null && typeof block === 'object' && block.type === 'tool-call')
}

/** Project harness messages into OpenAI chat messages. */
export function kimiMessages(messages) {
  const result = []
  for (const message of messages) {
    if (message.role === 'system' || message.role === 'developer') {
      const text = textOf(message.content)
      if (text !== '') result.push({ role: 'system', content: text })
      continue
    }
    if (message.role === 'tool') {
      result.push({
        role: 'tool',
        tool_call_id: String(message.toolCallId ?? message.source?.callId ?? ''),
        content: textOf(message.content),
      })
      continue
    }
    if (message.role === 'assistant') {
      const text = textOf(message.content)
      const calls = toolCallsOf(message.content)
      const reasoning = reasoningOf(message.content)
      const entry = {
        role: 'assistant',
        content: text === '' ? null : text,
        ...calls.length === 0 ? {} : {
          tool_calls: calls.map(call => ({
            id: String(call.id),
            type: 'function',
            function: { name: String(call.name), arguments: String(call.arguments ?? '{}') },
          })),
        },
        ...calls.length === 0 || reasoning === '' ? {} : { reasoning_content: reasoning },
      }
      if (entry.content === null && entry.tool_calls === undefined) continue
      result.push(entry)
      continue
    }
    result.push({ role: 'user', content: textOf(message.content) })
  }
  return result
}

/** Build one Kimi chat-completions request. */
export function buildKimiRequest(options, settings) {
  const body = {
    model: options.model,
    messages: kimiMessages(options.messages),
    stream: true,
    stream_options: { include_usage: true },
    ...options.tools === undefined || options.tools.length === 0 ? {} : {
      tools: options.tools.map(tool => ({
        type: 'function',
        function: {
          name: tool.name,
          description: tool.description ?? '',
          parameters: tool.parameters ?? { type: 'object', properties: {} },
        },
      })),
    },
    ...options.maxTokens === undefined ? {} : { max_tokens: options.maxTokens },
    ...options.temperature === undefined ? {} : { temperature: options.temperature },
    ...options.reasoningEffort === undefined ? {} : { reasoning_effort: kimiReasoningEffort(options.reasoningEffort) },
  }
  const base = settings.apiBaseUrl.replace(/\/+$/, '')
  return { endpoint: `${base}/chat/completions`, payload: body }
}

/** Map an OpenAI usage object onto harness accounting. */
export function kimiUsage(usage) {
  if (usage === null || typeof usage !== 'object') return undefined
  const prompt = Number.isFinite(usage.prompt_tokens) ? usage.prompt_tokens : 0
  const completion = Number.isFinite(usage.completion_tokens) ? usage.completion_tokens : 0
  const cached = Number.isFinite(usage.prompt_tokens_details?.cached_tokens)
    ? usage.prompt_tokens_details.cached_tokens
    : 0
  const reasoning = Number.isFinite(usage.completion_tokens_details?.reasoning_tokens)
    ? usage.completion_tokens_details.reasoning_tokens
    : 0
  return {
    inputTokens: Math.max(0, prompt - cached),
    outputTokens: completion,
    ...Number.isFinite(usage.total_tokens) ? { totalTokens: usage.total_tokens } : {},
    ...cached > 0 ? { cacheReadTokens: cached } : {},
    ...reasoning > 0 ? { reasoningTokens: reasoning } : {},
  }
}

/**
 * Translate Kimi stream chunks into harness chunks.
 * @param {AsyncIterable<object>} events - parsed SSE payloads.
 * @returns {AsyncGenerator<object>} block, usage, and finish chunks.
 */
export async function* translateKimiEvents(events) {
  let nextIndex = 0
  let textIndex
  let textBuffer = ''
  let reasoningIndex
  let reasoningBuffer = ''
  let usage
  let finishKind = 'stop'
  let sawToolCall = false
  /** Open tool blocks by stream index. */
  const tools = new Map()

  for await (const event of events) {
    usage = kimiUsage(event?.usage) ?? usage
    const choice = Array.isArray(event?.choices) ? event.choices[0] : undefined
    const delta = choice?.delta ?? {}
    const content = typeof delta.content === 'string' ? delta.content : ''
    if (content !== '') {
      if (textIndex === undefined) {
        textIndex = nextIndex++
        yield { type: 'block-start', index: textIndex, blockType: 'text' }
      }
      textBuffer += content
      yield { type: 'text-delta', index: textIndex, text: content }
    }
    const reasoning = typeof delta.reasoning_content === 'string' ? delta.reasoning_content
      : typeof delta.reasoning === 'string' ? delta.reasoning : ''
    if (reasoning !== '') {
      if (reasoningIndex === undefined) {
        reasoningIndex = nextIndex++
        yield { type: 'block-start', index: reasoningIndex, blockType: 'reasoning' }
      }
      reasoningBuffer += reasoning
      yield { type: 'reasoning-delta', index: reasoningIndex, text: reasoning }
    }
    for (const call of Array.isArray(delta.tool_calls) ? delta.tool_calls : []) {
      const key = Number.isInteger(call.index) ? call.index : tools.size
      let tool = tools.get(key)
      if (tool === undefined) {
        tool = { index: nextIndex++, id: `call_kimi_${key}_${tools.size}`, name: '', arguments: '' }
        tools.set(key, tool)
        yield { type: 'block-start', index: tool.index, blockType: 'tool-call' }
      }
      if (typeof call.id === 'string' && call.id !== '') tool.id = call.id
      if (typeof call.function?.name === 'string' && call.function.name !== '') tool.name += call.function.name
      const argumentsDelta = typeof call.function?.arguments === 'string' ? call.function.arguments : ''
      tool.arguments += argumentsDelta
      yield { type: 'tool-call-delta', index: tool.index, id: tool.id, name: call.function?.name, argumentsDelta }
      sawToolCall = true
    }
    if (typeof choice?.finish_reason === 'string') {
      if (choice.finish_reason === 'tool_calls') sawToolCall = true
      else if (choice.finish_reason === 'length') finishKind = 'max-tokens'
      else if (choice.finish_reason === 'content_filter') throw new Error('Kimi filtered the response.')
    }
  }

  if (reasoningIndex !== undefined) {
    yield { type: 'block-end', index: reasoningIndex, block: { type: 'reasoning', text: reasoningBuffer } }
  }
  if (textIndex !== undefined) {
    yield { type: 'block-end', index: textIndex, block: { type: 'text', text: textBuffer } }
  }
  for (const tool of tools.values()) {
    yield {
      type: 'block-end',
      index: tool.index,
      block: { type: 'tool-call', id: tool.id, name: tool.name, arguments: tool.arguments },
    }
  }
  if (usage !== undefined) yield { type: 'usage', usage }
  yield { type: 'finish', reason: { kind: sawToolCall ? 'tool-calls' : finishKind } }
}
