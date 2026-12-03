/**
 * Claude wire format: Anthropic Messages API over an OAuth (Claude Code)
 * token. OAuth requests must carry the Claude Code identity, the OAuth beta
 * headers, and adaptive-thinking effort through `output_config`.
 */
import { claudeThinkingConfig } from '../reasoning.js'

function textOf(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block !== null && typeof block === 'object' && block.type === 'text')
    .map(block => String(block.text ?? ''))
    .join('\n')
}

function toolCallsOf(content) {
  if (!Array.isArray(content)) return []
  return content.filter(block => block !== null && typeof block === 'object' && block.type === 'tool-call')
}

/** Project harness messages into Anthropic `messages`, merging equal roles. */
export function claudeMessages(messages) {
  const result = []
  const push = (role, blocks) => {
    const last = result.at(-1)
    if (last !== undefined && last.role === role) last.content.push(...blocks)
    else result.push({ role, content: blocks })
  }
  for (const message of messages) {
    if (message.role === 'system' || message.role === 'developer') continue
    if (message.role === 'tool') {
      push('user', [{
        type: 'tool_result',
        tool_use_id: String(message.toolCallId ?? message.source?.callId ?? ''),
        content: textOf(message.content),
        ...message.isError === true ? { is_error: true } : {},
      }])
      continue
    }
    if (message.role === 'assistant') {
      const blocks = []
      const text = textOf(message.content)
      if (text !== '') blocks.push({ type: 'text', text })
      for (const call of toolCallsOf(message.content)) {
        let input
        try {
          input = JSON.parse(String(call.arguments ?? '{}'))
        } catch {
          input = { value: String(call.arguments ?? '') }
        }
        blocks.push({ type: 'tool_use', id: String(call.id), name: String(call.name), input })
      }
      if (blocks.length > 0) push('assistant', blocks)
      continue
    }
    push('user', [{ type: 'text', text: textOf(message.content) }])
  }
  return result
}

/** System blocks: Claude Code identity first, then the harness prompt. */
export function claudeSystem(options) {
  const parts = [{ type: 'text', text: "You are Claude Code, Anthropic's official CLI for Claude." }]
  const extra = []
  if (typeof options.system === 'string' && options.system.trim() !== '') extra.push(options.system)
  for (const message of options.messages) {
    if (message.role !== 'system' && message.role !== 'developer') continue
    const text = textOf(message.content)
    if (text !== '') extra.push(text)
  }
  if (extra.length > 0) parts.push({ type: 'text', text: extra.join('\n\n') })
  return parts
}

/** Build one Anthropic Messages request. */
export function buildClaudeRequest(options, settings) {
  const body = {
    model: options.model,
    max_tokens: options.maxTokens ?? 8192,
    stream: true,
    system: claudeSystem(options),
    messages: claudeMessages(options.messages),
    ...options.tools === undefined || options.tools.length === 0 ? {} : {
      tools: options.tools.map(tool => ({
        name: tool.name,
        description: tool.description ?? '',
        input_schema: tool.parameters ?? { type: 'object', properties: {} },
      })),
    },
    ...options.reasoningEffort === undefined ? {} : claudeThinkingConfig(options.reasoningEffort),
  }
  return { endpoint: `${settings.apiBaseUrl.replace(/\/+$/, '')}/v1/messages`, payload: body }
}

/** OAuth beta features accepted by the Messages API. */
export const CLAUDE_BETA = 'claude-code-20250219,oauth-2025-04-20'

/**
 * Translate Anthropic SSE events into harness chunks.
 * @param {AsyncIterable<object>} events - parsed SSE payloads.
 * @returns {AsyncGenerator<object>} block, usage, and finish chunks.
 */
export async function* translateClaudeEvents(events) {
  let nextIndex = 0
  const open = new Map()
  let usage
  let inputTokens = 0
  let outputTokens = 0
  let cacheRead = 0
  let cacheWrite = 0
  let finishKind = 'stop'
  let sawToolCall = false

  for await (const event of events) {
    if (event?.type === 'error') throw new Error(event.error?.message ?? 'Claude reported an error.')
    if (event?.type === 'message_start') {
      const start = event.message?.usage ?? {}
      inputTokens = Number.isFinite(start.input_tokens) ? start.input_tokens : inputTokens
      cacheRead = Number.isFinite(start.cache_read_input_tokens) ? start.cache_read_input_tokens : cacheRead
      cacheWrite = Number.isFinite(start.cache_creation_input_tokens) ? start.cache_creation_input_tokens : cacheWrite
      outputTokens = Number.isFinite(start.output_tokens) ? start.output_tokens : outputTokens
      continue
    }
    if (event?.type === 'content_block_start') {
      const index = nextIndex++
      const block = event.content_block ?? {}
      const state = { index, type: block.type, buffer: '', id: block.id, name: block.name }
      open.set(event.index, state)
      if (block.type === 'thinking' || block.type === 'reasoning') {
        state.kind = 'reasoning'
        yield { type: 'block-start', index, blockType: 'reasoning' }
      } else if (block.type === 'tool_use') {
        state.kind = 'tool-call'
        yield { type: 'block-start', index, blockType: 'tool-call' }
      } else {
        state.kind = 'text'
        yield { type: 'block-start', index, blockType: 'text' }
      }
      const initial = typeof block.text === 'string' ? block.text : ''
      if (initial !== '') {
        state.buffer += initial
        yield { type: 'text-delta', index, text: initial }
      }
      continue
    }
    if (event?.type === 'content_block_delta') {
      const state = open.get(event.index)
      if (state === undefined) continue
      const delta = event.delta ?? {}
      if (typeof delta.text === 'string' && delta.text !== '') {
        state.buffer += delta.text
        yield { type: 'text-delta', index: state.index, text: delta.text }
      } else if (typeof delta.thinking === 'string' && delta.thinking !== '') {
        state.buffer += delta.thinking
        yield { type: 'reasoning-delta', index: state.index, text: delta.thinking }
      } else if (typeof delta.partial_json === 'string' && delta.partial_json !== '') {
        state.buffer += delta.partial_json
        yield { type: 'tool-call-delta', index: state.index, id: String(state.id), name: state.name, argumentsDelta: delta.partial_json }
      }
      continue
    }
    if (event?.type === 'content_block_stop') {
      const state = open.get(event.index)
      if (state === undefined) continue
      open.delete(event.index)
      if (state.kind === 'tool-call') {
        sawToolCall = true
        yield { type: 'block-end', index: state.index, block: { type: 'tool-call', id: String(state.id), name: String(state.name), arguments: state.buffer } }
      } else if (state.kind === 'reasoning') {
        yield { type: 'block-end', index: state.index, block: { type: 'reasoning', text: state.buffer } }
      } else {
        yield { type: 'block-end', index: state.index, block: { type: 'text', text: state.buffer } }
      }
      continue
    }
    if (event?.type === 'message_delta') {
      const delta = event.delta ?? {}
      if (delta.stop_reason === 'max_tokens') finishKind = 'max-tokens'
      else if (delta.stop_reason === 'tool_use') sawToolCall = true
      const used = event.usage ?? {}
      if (Number.isFinite(used.output_tokens)) outputTokens = used.output_tokens
      if (Number.isFinite(used.input_tokens)) inputTokens = used.input_tokens
      continue
    }
    if (event?.type === 'message_stop') break
  }

  if (inputTokens > 0 || outputTokens > 0) {
    usage = {
      inputTokens: Math.max(0, inputTokens - cacheRead),
      outputTokens,
      ...cacheRead > 0 ? { cacheReadTokens: cacheRead } : {},
      ...cacheWrite > 0 ? { cacheWriteTokens: cacheWrite } : {},
    }
  }
  if (usage !== undefined) yield { type: 'usage', usage }
  yield { type: 'finish', reason: { kind: sawToolCall ? 'tool-calls' : finishKind } }
}
