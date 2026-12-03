import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reasoningForModel, geminiThinkingConfig } from '../host/reasoning.js'
import { buildGeminiRequest, translateGeminiEvents } from '../host/adapters/gemini-wire.js'
import { buildChatGptBody, providerCallId } from '../host/adapters/chatgpt-wire.js'

const options = (model, reasoningEffort) => ({
  provider: 'gemini', model, reasoningEffort,
  messages: [{ role: 'user', content: [{ type: 'text', text: 'Hello' }] }],
})
const codeAssist = { apiBaseUrl: 'https://cloudcode-pa.googleapis.com/v1internal', projectId: 'test-project' }
const direct = { apiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta', projectId: '' }

const families = [
  ['gemini-2.5-pro', { low: 1024, medium: 8192, high: 32768, auto: -1 }, 'auto'],
  ['gemini-2.5-flash', { off: 0, low: 1024, medium: 8192, high: 24576, auto: -1 }, 'auto'],
  ['gemini-2.5-flash-lite', { off: 0, low: 1024, medium: 8192, high: 24576, auto: -1 }, 'off'],
]
for (const [model, budgets, defaultEffort] of families) {
  test(`${model}: metadata advertises exactly the serialized efforts and a valid default`, () => {
    const info = reasoningForModel('gemini', model)
    assert.deepEqual(info.efforts.map(item => item.id), Object.keys(budgets))
    assert.equal(info.defaultEffort, defaultEffort)
    assert.ok(Object.hasOwn(budgets, info.defaultEffort))
    for (const [effort, budget] of Object.entries(budgets)) {
      for (const settings of [codeAssist, direct]) {
        const { payload } = buildGeminiRequest(options(model, effort), settings)
        const request = payload.request ?? payload
        assert.deepEqual(request.generationConfig.thinkingConfig, {
          thinkingBudget: budget, includeThoughts: effort !== 'off',
        })
      }
    }
  })
}

test('Gemini Pro cannot disable thinking; unsupported efforts fail instead of being ignored', () => {
  assert.throws(() => buildGeminiRequest(options('gemini-2.5-pro', 'off'), codeAssist), /Unsupported reasoning effort/)
  assert.throws(() => geminiThinkingConfig('gemini-2.5-flash', 'xhigh'), /Unsupported reasoning effort/)
})

test('a missing effort preserves the provider default, including for unknown models', () => {
  for (const model of ['gemini-2.5-pro', 'gemini-2.5-flash', 'custom-model']) {
    const { payload } = buildGeminiRequest(options(model), codeAssist)
    assert.equal(payload.request.generationConfig, undefined)
  }
  assert.equal(reasoningForModel('gemini', 'custom-model'), undefined)
  assert.equal(reasoningForModel('gemini', 'gemini-2.0-flash'), undefined)
  assert.equal(reasoningForModel('gemini', 'gemini-future-pro'), undefined)
  assert.throws(() => geminiThinkingConfig('custom-model', 'high'), /Unsupported reasoning effort/)
})

test('Gemini 3 uses thinkingLevel, not 2.5 budgets; no false off option', () => {
  for (const [model, levels] of [
    ['gemini-3-pro-preview', ['low', 'high']],
    ['gemini-3.1-pro-preview', ['low', 'medium', 'high']],
    ['gemini-3-flash-preview', ['minimal', 'low', 'medium', 'high']],
  ]) {
    const metadata = reasoningForModel('gemini', model)
    assert.deepEqual(metadata.efforts.map(item => item.id), levels)
    for (const effort of levels) {
      const { payload } = buildGeminiRequest(options(model, effort), codeAssist)
      assert.deepEqual(payload.request.generationConfig.thinkingConfig, {
        thinkingLevel: effort.toUpperCase(), includeThoughts: true,
      })
    }
    assert.throws(() => geminiThinkingConfig(model, 'off'), /Unsupported reasoning effort/)
  }
})

test('dated Gemini 2.5 model IDs retain family capabilities', () => {
  assert.deepEqual(reasoningForModel('gemini', 'gemini-2.5-pro-preview-06-05'), reasoningForModel('gemini', 'gemini-2.5-pro'))
})

test('Code Assist request keeps project, tools, system prompt, and generation controls', () => {
  const { endpoint, payload } = buildGeminiRequest({
    ...options('gemini-2.5-pro', 'medium'),
    system: 'Be concise', maxTokens: 40000, temperature: 0.5,
    tools: [{ name: 'lookup', description: 'Read data', parameters: { type: 'object', properties: {} } }],
  }, codeAssist)
  assert.equal(endpoint, `${codeAssist.apiBaseUrl}:streamGenerateContent?alt=sse`)
  assert.equal(payload.project, 'test-project')
  assert.equal(payload.model, 'gemini-2.5-pro')
  assert.equal(payload.request.systemInstruction.parts[0].text, 'Be concise')
  assert.equal(payload.request.tools[0].functionDeclarations[0].name, 'lookup')
  assert.equal(payload.request.generationConfig.maxOutputTokens, 40000)
  assert.equal(payload.request.generationConfig.temperature, 0.5)
})

test('Gemini thought summaries become reasoning blocks, never final answer text', async () => {
  async function* events() {
    yield { response: { candidates: [{ content: { parts: [{ thought: true, text: 'Think ' }] } }] } }
    yield { candidates: [{ content: { parts: [{ thought: true, text: 'more' }, { text: 'Answer' }] }, finishReason: 'STOP' }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 3, thoughtsTokenCount: 12, totalTokenCount: 25 } }
  }
  const chunks = await Array.fromAsync(translateGeminiEvents(events()))
  assert.deepEqual(chunks.filter(chunk => chunk.type === 'reasoning-delta').map(chunk => chunk.text), ['Think ', 'more'])
  assert.deepEqual(chunks.filter(chunk => chunk.type === 'text-delta').map(chunk => chunk.text), ['Answer'])
  const blocks = chunks.filter(chunk => chunk.type === 'block-end').map(chunk => chunk.block)
  assert.deepEqual(blocks, [{ type: 'reasoning', text: 'Think more' }, { type: 'text', text: 'Answer' }])
  assert.equal(chunks.find(chunk => chunk.type === 'usage').usage.reasoningTokens, 12)
  assert.equal(chunks.at(-1).reason.kind, 'stop')
})

test('Gemini tool-call streaming still works alongside thought summaries', async () => {
  async function* events() {
    yield { candidates: [{ content: { parts: [
      { thought: true, text: 'Use a tool' }, { functionCall: { name: 'lookup', args: { key: 'value' } } },
    ] } }] }
  }
  const chunks = await Array.fromAsync(translateGeminiEvents(events()))
  const tool = chunks.find(chunk => chunk.type === 'block-end' && chunk.block.type === 'tool-call')
  assert.equal(tool.block.name, 'lookup')
  assert.equal(tool.block.arguments, '{"key":"value"}')
  assert.equal(chunks.at(-1).reason.kind, 'tool-calls')
})

test('ChatGPT native reasoning choices keep their existing wire values', () => {
  const metadata = reasoningForModel('chatgpt', 'gpt-6.1-sol')
  assert.deepEqual(metadata.efforts.map(item => item.id), ['off', 'low', 'medium', 'high', 'xhigh'])
  assert.equal(metadata.defaultEffort, 'medium')
  for (const { id } of metadata.efforts) {
    assert.deepEqual(buildChatGptBody(options('gpt-6.1-sol', id)).reasoning, {
      effort: id === 'off' ? 'none' : id, summary: 'auto',
    })
  }
})

test('ChatGPT long tool call IDs remain stable, matching, and within 64 characters', () => {
  const id = 'a'.repeat(91)
  assert.equal(providerCallId(id).length, 37)
  const body = buildChatGptBody({ model: 'gpt-6.1-sol', messages: [
    { role: 'assistant', content: [{ type: 'tool-call', id, name: 'lookup', arguments: '{}' }] },
    { role: 'tool', toolCallId: id, content: [{ type: 'text', text: 'result' }] },
  ] })
  assert.equal(body.input[0].call_id, body.input[1].call_id)
})
