import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reasoningForModel } from '../host/reasoning.js'
import { buildChatGptBody, providerCallId } from '../host/adapters/chatgpt-wire.js'

const options = (model, reasoningEffort) => ({
  provider: 'chatgpt', model, reasoningEffort,
  messages: [{ role: 'user', content: [{ type: 'text', text: 'Hello' }] }],
})

test('ChatGPT advertises the verified native reasoning choices', () => {
  const metadata = reasoningForModel('chatgpt', 'gpt-6.1-sol')
  assert.deepEqual(metadata.efforts.map(item => item.id), ['off', 'low', 'medium', 'high', 'xhigh'])
  assert.equal(metadata.defaultEffort, 'medium')
  for (const { id } of metadata.efforts) {
    assert.deepEqual(buildChatGptBody(options('gpt-6.1-sol', id)).reasoning, {
      effort: id === 'off' ? 'none' : id, summary: 'auto',
    })
  }
  assert.equal(reasoningForModel('other', 'x'), undefined)
})

test('long tool call IDs stay stable, matching, and within 64 characters', () => {
  const id = 'a'.repeat(91)
  assert.equal(providerCallId(id).length, 37)
  const body = buildChatGptBody({ model: 'gpt-6.1-sol', messages: [
    { role: 'assistant', content: [{ type: 'tool-call', id, name: 'lookup', arguments: '{}' }] },
    { role: 'tool', toolCallId: id, content: [{ type: 'text', text: 'result' }] },
  ] })
  assert.equal(body.input[0].call_id, body.input[1].call_id)
})
