/**
 * ChatGPT wire format: request serialization for the Codex Responses backend
 * and translation of its event stream into harness chunks. Pure functions, so
 * the transport and the adapter class own only I/O and error mapping.
 */
import { createHash } from 'node:crypto'
import { inputContent } from './chatgpt-images.js'

/**
 * The backend caps `call_id` at 64 characters, while a harness tool-call id may
 * be longer. Project both sides of a call through one deterministic hash so a
 * function call and its result keep matching within and across requests.
 * @param {string} id - harness or provider call id.
 * @returns {string} a stable id of 37 characters.
 */
export function providerCallId(id) {
  return `call_${createHash('sha256').update(String(id)).digest('hex').slice(0, 32)}`
}

/** Map a harness reasoning effort to the Codex wire spelling. */
const REASONING_EFFORT_WIRE = { off: 'none' }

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

/** Leading system/developer text becomes the Responses `instructions` field. */
export function instructionsOf(options) {
  const parts = []
  if (typeof options.system === 'string' && options.system.trim() !== '') parts.push(options.system)
  for (const message of options.messages) {
    if (message.role !== 'system' && message.role !== 'developer') continue
    const text = textOf(message.content)
    if (text !== '') parts.push(text)
  }
  return parts.join('\n\n')
}

/** Project the harness message list into the Responses API `input` items. */
export function inputItems(messages) {
  const items = []
  for (const message of messages) {
    if (message.role === 'system' || message.role === 'developer') continue
    if (message.role === 'tool') {
      items.push({
        type: 'function_call_output',
        call_id: providerCallId(message.toolCallId ?? message.source?.callId ?? `call_${items.length}`),
        output: Array.isArray(message.content) && message.content.some(block => block.type === 'image')
          ? inputContent(message.content)
          : textOf(message.content),
      })
      continue
    }
    if (message.role === 'assistant') {
      const text = textOf(message.content)
      if (text !== '') {
        items.push({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] })
      }
      for (const call of toolCallsOf(message.content)) {
        items.push({
          type: 'function_call',
          call_id: providerCallId(call.id),
          name: String(call.name),
          arguments: String(call.arguments ?? '{}'),
        })
      }
      continue
    }
    items.push({ type: 'message', role: 'user', content: inputContent(message.content) })
  }
  return items
}

/** Build one Codex Responses request body. */
export function buildChatGptBody(options) {
  return {
    model: options.model,
    instructions: instructionsOf(options),
    input: inputItems(options.messages),
    store: false,
    stream: true,
    ...options.tools === undefined || options.tools.length === 0 ? {} : {
      tools: options.tools.map(tool => ({
        type: 'function',
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters ?? { type: 'object', properties: {} },
      })),
    },
    ...options.maxTokens === undefined ? {} : { max_output_tokens: options.maxTokens },
    ...options.reasoningEffort === undefined ? {} : {
      reasoning: {
        effort: REASONING_EFFORT_WIRE[options.reasoningEffort] ?? String(options.reasoningEffort),
        summary: 'auto',
      },
    },
  }
}

/** Map a Responses `usage` object onto the harness token accounting. */
export function usageOf(usage) {
  if (usage === null || typeof usage !== 'object') return undefined
  const input = Number.isFinite(usage.input_tokens) ? usage.input_tokens : 0
  const output = Number.isFinite(usage.output_tokens) ? usage.output_tokens : 0
  const cached = Number.isFinite(usage.input_tokens_details?.cached_tokens)
    ? usage.input_tokens_details.cached_tokens
    : 0
  const reasoning = Number.isFinite(usage.output_tokens_details?.reasoning_tokens)
    ? usage.output_tokens_details.reasoning_tokens
    : 0
  return {
    inputTokens: Math.max(0, input - cached),
    outputTokens: output,
    ...Number.isFinite(usage.total_tokens) ? { totalTokens: usage.total_tokens } : {},
    ...cached > 0 ? { cacheReadTokens: cached } : {},
    ...reasoning > 0 ? { reasoningTokens: reasoning } : {},
  }
}

/**
 * Translate Codex Responses events into harness chunks.
 * @param {AsyncIterable<object>} events - parsed SSE payloads.
 * @returns {AsyncGenerator<object>} block, usage, and finish chunks in stream order.
 * @throws {Error} when the backend reports a failed response or a stream error.
 */
export async function* translateChatGptEvents(events) {
  let nextIndex = 0
  let textIndex
  let reasoningIndex
  let textBuffer = ''
  let reasoningBuffer = ''
  let usage
  let finishKind = 'stop'
  let sawToolCall = false
  /** Open tool blocks by Responses item id. */
  const toolBlocks = new Map()

  for await (const event of events) {
    const type = event?.type
    if (type === 'response.output_text.delta') {
      const delta = String(event.delta ?? '')
      if (delta === '') continue
      if (textIndex === undefined) {
        textIndex = nextIndex++
        yield { type: 'block-start', index: textIndex, blockType: 'text' }
      }
      textBuffer += delta
      yield { type: 'text-delta', index: textIndex, text: delta }
    } else if (type === 'response.reasoning_summary_text.delta' || type === 'response.reasoning_text.delta') {
      const delta = String(event.delta ?? '')
      if (delta === '') continue
      if (reasoningIndex === undefined) {
        reasoningIndex = nextIndex++
        yield { type: 'block-start', index: reasoningIndex, blockType: 'reasoning' }
      }
      reasoningBuffer += delta
      yield { type: 'reasoning-delta', index: reasoningIndex, text: delta }
    } else if (type === 'response.output_item.added') {
      const item = event.item
      if (item?.type !== 'function_call') continue
      const index = nextIndex++
      const id = String(item.call_id ?? item.id ?? `call_${index}`)
      toolBlocks.set(String(item.id ?? id), { index, id, name: String(item.name ?? ''), args: '', closed: false })
      yield { type: 'block-start', index, blockType: 'tool-call' }
    } else if (type === 'response.function_call_arguments.delta') {
      const key = String(event.item_id ?? '')
      const block = toolBlocks.get(key)
      const delta = String(event.delta ?? '')
      if (block === undefined || delta === '') continue
      block.args += delta
      yield { type: 'tool-call-delta', index: block.index, id: block.id, name: block.name, argumentsDelta: delta }
    } else if (type === 'response.output_item.done') {
      const item = event.item
      if (item?.type !== 'function_call') continue
      const key = String(item.id ?? item.call_id ?? '')
      let block = toolBlocks.get(key)
      if (block === undefined) {
        // A backend that sends the finished item without a preceding `added` event.
        const index = nextIndex++
        const id = String(item.call_id ?? item.id ?? `call_${index}`)
        block = { index, id, name: String(item.name ?? ''), args: '', closed: false }
        toolBlocks.set(key, block)
        yield { type: 'block-start', index, blockType: 'tool-call' }
      }
      if (block.closed) continue
      const args = typeof item.arguments === 'string' && item.arguments !== '' ? item.arguments : block.args
      block.closed = true
      sawToolCall = true
      yield {
        type: 'block-end',
        index: block.index,
        block: { type: 'tool-call', id: block.id, name: block.name, arguments: args === '' ? '{}' : args },
      }
    } else if (type === 'response.completed' || type === 'response.incomplete' || type === 'response.failed') {
      const payload = event.response ?? {}
      usage = usageOf(payload.usage) ?? usage
      if (type === 'response.failed') {
        throw new Error(String(payload.error?.message ?? 'The ChatGPT backend reported a failed response.'))
      }
      if (payload.status === 'incomplete' && payload.incomplete_details?.reason === 'max_output_tokens') {
        finishKind = 'max-tokens'
      }
    } else if (type === 'error') {
      throw new Error(String(event.message ?? event.error?.message ?? 'The ChatGPT backend reported an error.'))
    }
  }

  if (textIndex !== undefined) {
    yield { type: 'block-end', index: textIndex, block: { type: 'text', text: textBuffer } }
  }
  if (reasoningIndex !== undefined) {
    yield { type: 'block-end', index: reasoningIndex, block: { type: 'reasoning', text: reasoningBuffer } }
  }
  for (const block of toolBlocks.values()) {
    if (block.closed) continue
    block.closed = true
    sawToolCall = true
    yield {
      type: 'block-end',
      index: block.index,
      block: { type: 'tool-call', id: block.id, name: block.name, arguments: block.args === '' ? '{}' : block.args },
    }
  }
  if (usage !== undefined) yield { type: 'usage', usage }
  yield { type: 'finish', reason: { kind: sawToolCall ? 'tool-calls' : finishKind } }
}
