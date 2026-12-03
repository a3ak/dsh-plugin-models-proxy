import assert from 'node:assert/strict'
import { test } from 'node:test'
import { claudeThinkingConfig, kimiReasoningEffort, reasoningForModel } from '../host/reasoning.js'
import { buildClaudeRequest, translateClaudeEvents } from '../host/adapters/claude-wire.js'
import { buildKimiRequest, translateKimiEvents } from '../host/adapters/kimi-wire.js'

const user = { role: 'user', content: [{ type: 'text', text: 'hello' }] }

test('Claude request carries the Claude Code identity and adaptive effort', () => {
  const { endpoint, payload } = buildClaudeRequest({
    provider: 'claude', model: 'claude-sonnet-5-5', reasoningEffort: 'high',
    messages: [user], system: 'Be brief', maxTokens: 4096,
  }, { apiBaseUrl: 'https://api.anthropic.com' })
  assert.equal(endpoint, 'https://api.anthropic.com/v1/messages')
  assert.equal(payload.system[0].text, "You are Claude Code, Anthropic's official CLI for Claude.")
  assert.equal(payload.system[1].text, 'Be brief')
  assert.deepEqual(payload.thinking, { type: 'adaptive', display: 'summarized' })
  assert.deepEqual(payload.output_config, { effort: 'high' })
  assert.equal(payload.max_tokens, 4096)
})

test('Claude tools and tool results use Anthropic blocks', () => {
  const { payload } = buildClaudeRequest({
    provider: 'claude', model: 'claude-sonnet-5-5',
    messages: [
      user,
      { role: 'assistant', content: [
        { type: 'text', text: 'checking' },
        { type: 'tool-call', id: 'toolu_1', name: 'lookup', arguments: '{"q":"x"}' },
      ] },
      { role: 'tool', toolCallId: 'toolu_1', content: [{ type: 'text', text: 'found' }] },
    ],
    tools: [{ name: 'lookup', description: 'Look up', parameters: { type: 'object', properties: {} } }],
  }, { apiBaseUrl: 'https://api.anthropic.com' })
  assert.equal(payload.tools[0].name, 'lookup')
  const assistant = payload.messages[1]
  assert.deepEqual(assistant.content[1], { type: 'tool_use', id: 'toolu_1', name: 'lookup', input: { q: 'x' } })
  const result = payload.messages[2].content[0]
  assert.equal(result.type, 'tool_result')
  assert.equal(result.tool_use_id, 'toolu_1')
})

test('Claude stream separates thinking, text, and tool calls', async () => {
  async function* events() {
    yield { type: 'message_start', message: { usage: { input_tokens: 10 } } }
    yield { type: 'content_block_start', index: 0, content_block: { type: 'thinking' } }
    yield { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'plan' } }
    yield { type: 'content_block_stop', index: 0 }
    yield { type: 'content_block_start', index: 1, content_block: { type: 'text' } }
    yield { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'answer' } }
    yield { type: 'content_block_stop', index: 1 }
    yield { type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'toolu_2', name: 'lookup' } }
    yield { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '{"q":"x"}' } }
    yield { type: 'content_block_stop', index: 2 }
    yield { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 5 } }
    yield { type: 'message_stop' }
  }
  const chunks = await Array.fromAsync(translateClaudeEvents(events()))
  assert.deepEqual(chunks.filter(c => c.type === 'reasoning-delta').map(c => c.text), ['plan'])
  assert.deepEqual(chunks.filter(c => c.type === 'text-delta').map(c => c.text), ['answer'])
  const tool = chunks.find(c => c.type === 'block-end' && c.block.type === 'tool-call')
  assert.equal(tool.block.arguments, '{"q":"x"}')
  assert.equal(chunks.at(-1).reason.kind, 'tool-calls')
  assert.equal(chunks.find(c => c.type === 'usage').usage.inputTokens, 10)
})

test('Kimi request uses OpenAI messages, reasoning effort, and tool schemas', () => {
  const { endpoint, payload } = buildKimiRequest({
    provider: 'kimi', model: 'k3', reasoningEffort: 'max',
    messages: [
      { role: 'system', content: [{ type: 'text', text: 'Be brief' }] },
      user,
      { role: 'assistant', content: [{ type: 'tool-call', id: 'call_1', name: 'lookup', arguments: '{}' }] },
      { role: 'tool', toolCallId: 'call_1', content: [{ type: 'text', text: 'found' }] },
    ],
    tools: [{ name: 'lookup', parameters: { type: 'object', properties: {} } }],
    maxTokens: 1000,
  }, { apiBaseUrl: 'https://api.kimi.com/coding/v1' })
  assert.equal(endpoint, 'https://api.kimi.com/coding/v1/chat/completions')
  assert.deepEqual(payload.messages[0], { role: 'system', content: 'Be brief' })
  assert.equal(payload.messages[2].tool_calls[0].id, 'call_1')
  assert.equal(payload.messages[3].tool_call_id, 'call_1')
  assert.equal(payload.reasoning_effort, 'max')
  assert.equal(payload.tools[0].function.name, 'lookup')
  assert.equal(payload.max_tokens, 1000)
})

test('Kimi stream separates reasoning and final text', async () => {
  async function* events() {
    yield { choices: [{ delta: { reasoning_content: 'think' } }] }
    yield { choices: [{ delta: { content: 'answer' }, finish_reason: 'stop' }] }
    yield { choices: [], usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 } }
  }
  const chunks = await Array.fromAsync(translateKimiEvents(events()))
  assert.deepEqual(chunks.filter(c => c.type === 'reasoning-delta').map(c => c.text), ['think'])
  assert.deepEqual(chunks.filter(c => c.type === 'text-delta').map(c => c.text), ['answer'])
  assert.equal(chunks.at(-1).reason.kind, 'stop')
  assert.equal(chunks.find(c => c.type === 'usage').usage.totalTokens, 12)
})

test('Claude and Kimi reasoning metadata is native', () => {
  assert.deepEqual(reasoningForModel('claude', 'claude-sonnet-5-5').efforts.map(e => e.id), ['low', 'medium', 'high', 'xhigh'])
  assert.deepEqual(reasoningForModel('kimi', 'k3').efforts.map(e => e.id), ['low', 'high', 'xhigh'])
  assert.equal(reasoningForModel('kimi', 'k3').defaultEffort, 'high')
  assert.throws(() => claudeThinkingConfig('off'), /Unsupported/)
  assert.throws(() => kimiReasoningEffort('off'), /Unsupported/)
})
