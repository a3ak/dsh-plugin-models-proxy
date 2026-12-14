import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { prepareChatGptImages } from '../host/adapters/chatgpt-images.js'
import { buildChatGptBody } from '../host/adapters/chatgpt-wire.js'

const dataModule = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64')
// Only the schema builder is stubbed; exercise the real catalog and projections.
const config = await readFile(new URL('../host/config.js', import.meta.url), 'utf8')
const configUrl = dataModule(config.replace("import Schema from '@deepseek-ai/schemastery'", 'const Schema = new Proxy(function(){}, { get: () => Schema, apply: () => Schema })')
  .replace("'./proxy-choice.js'", JSON.stringify(new URL('../host/proxy-choice.js', import.meta.url).href))
  .replace("'./usage-limits.js'", JSON.stringify(new URL('../host/usage-limits.js', import.meta.url).href)))
const models = await readFile(new URL('../host/models.js', import.meta.url), 'utf8')
const { modelInfo, resolvedModelInfo, modelsFor } = await import(dataModule(models
  .replace("'./config.js'", JSON.stringify(configUrl))
  .replace("'./reasoning.js'", JSON.stringify(new URL('../host/reasoning.js', import.meta.url).href))))

const ref = { attachmentId: 'sha256:fixture', width: 3, height: 2, bytes: 6, mediaType: 'image/png', name: 'fixture.png' }
const image = () => ({ type: 'image', attachment: ref })
const text = value => ({ type: 'text', text: value })
const options = messages => ({ provider: 'chatgpt', model: 'gpt-6.1-sol', messages })
const setup = () => {
  const calls = []
  return { calls, dependencies: {
    attachments: { async readImageRequest(...args) {
      calls.push(args)
      return { data: new Uint8Array([1, 2, 3]), mediaType: 'image/webp', width: 3, height: 2 }
    } },
    imageHandle: (ref, version) => `Image ${ref.name} ${version.width}x${version.height}`,
    offloadedImage: ref => `offloaded ${ref.name}`,
    imageTarget: ref => ({ width: ref.width, height: ref.height, maxImageBytes: ref.bytes, imageTargetBytes: ref.bytes }),
  } }
}

test('DSH list and resolve advertise image input for the default GPT models', () => {
  for (const model of modelsFor('chatgpt', {})) {
    assert.deepEqual(model.inputModalities, ['text', 'image'])
    assert.deepEqual(resolvedModelInfo('chatgpt', model.id).inputModalities, ['text', 'image'])
  }
  assert.deepEqual(modelInfo('chatgpt', 'gpt-5.3-codex-spark').inputModalities, ['text'])
  // A custom id the catalog does not know must stay "unknown", not text-only:
  // DSH only refuses images for a model that explicitly declares text.
  assert.equal('inputModalities' in modelInfo('chatgpt', 'gpt-6.2-sol'), false)
  assert.equal('inputModalities' in modelInfo('chatgpt', 'unknown'), false)
  assert.equal('inputModalities' in resolvedModelInfo('chatgpt', 'gpt-6.2-sol'), false)
  const custom = modelsFor('chatgpt', { chatgptModels: ['gpt-6.2-sol'] })
  assert.deepEqual(custom.map(model => model.id), ['gpt-6.2-sol'])
  assert.equal('inputModalities' in custom[0], false)
  const copy = modelInfo('chatgpt', 'gpt-6.1-sol'); copy.inputModalities.length = 0
  assert.deepEqual(modelInfo('chatgpt', 'gpt-6.1-sol').inputModalities, ['text', 'image'])
})

test('user text and images arrive as data URLs in order without mutating durable history', async () => {
  const { calls, dependencies } = setup()
  const original = options([{ role: 'user', content: [text('before'), image(), text('after')] }])
  const snapshot = JSON.stringify(original)
  const signal = new AbortController().signal
  original.signal = signal
  const prepared = await prepareChatGptImages(original, dependencies)
  const content = buildChatGptBody(prepared).input[0].content
  assert.deepEqual(content, [
    { type: 'input_text', text: 'before' },
    { type: 'input_text', text: 'Image fixture.png 3x2' },
    { type: 'input_image', image_url: 'data:image/webp;base64,AQID', detail: 'auto' },
    { type: 'input_text', text: 'after' },
  ])
  assert.deepEqual(calls[0], [ref, { width: 3, height: 2, maxImageBytes: 6, imageTargetBytes: 6 }, signal])
  delete original.signal
  assert.equal(JSON.stringify(original), snapshot)
})

test('image-only input and tool screenshot results survive serialization; duplicates read once', async () => {
  const { calls, dependencies } = setup()
  const prepared = await prepareChatGptImages(options([
    { role: 'user', content: [image()] },
    { role: 'tool', toolCallId: 'call-test', content: [text('screenshot'), image()] },
  ]), dependencies)
  const input = buildChatGptBody(prepared).input
  assert.equal(input[0].content[1].type, 'input_image')
  assert.equal(input[1].type, 'function_call_output')
  assert.equal(input[1].output[2].image_url, 'data:image/webp;base64,AQID')
  assert.equal(calls.length, 1)
})

test('image targets use the DSH 0.3 byte fields and the adapter choice', async () => {
  const { calls, dependencies } = setup()
  const request = options([{ role: 'user', content: [image()] }])
  const chosen = { width: 1, height: 2, maxImageBytes: 11, imageTargetBytes: 7 }
  await prepareChatGptImages(request, { ...dependencies, imageTarget: () => chosen })
  assert.deepEqual(calls[0][1], chosen)
  const { imageTarget: _omitted, ...withoutTarget } = dependencies
  await prepareChatGptImages(request, withoutTarget)
  assert.deepEqual(calls[1][1], { width: 3, height: 2, maxImageBytes: 6, imageTargetBytes: 6 })
})

test('offloaded images remain placeholders and are never read', async () => {
  const { calls, dependencies } = setup()
  const prepared = await prepareChatGptImages(options([{ role: 'user', content: [{ ...image(), offloaded: true }] }]), dependencies)
  assert.deepEqual(buildChatGptBody(prepared).input[0].content, [{ type: 'input_text', text: 'offloaded fixture.png' }])
  assert.equal(calls.length, 0)
})

test('missing, corrupt, cancelled or unsupported-role images fail, not disappear', async () => {
  const request = options([{ role: 'user', content: [image()] }])
  const { dependencies } = setup()
  await assert.rejects(prepareChatGptImages(request, { ...dependencies, attachments: undefined }), /attachments service/)
  await assert.rejects(prepareChatGptImages(request, { ...dependencies, attachments: { readImageRequest: async () => { throw new Error('missing attachment') } } }), /missing attachment/)
  await assert.rejects(prepareChatGptImages(request, { ...dependencies, attachments: { readImageRequest: async () => ({ mediaType: 'text/plain', data: new Uint8Array([1]) }) } }), /invalid request image/)
  const controller = new AbortController(); controller.abort()
  await assert.rejects(prepareChatGptImages({ ...request, signal: controller.signal }, dependencies), { name: 'AbortError' })
  await assert.rejects(prepareChatGptImages(options([{ role: 'assistant', content: [image()] }]), dependencies), /assistant/)
  await assert.rejects(prepareChatGptImages(options([{ role: 'user', content: [{ type: 'image' }] }]), dependencies), /durable DSH attachment/)
  assert.throws(() => buildChatGptBody(request), /not prepared/)
})

test('text-only and string input retain the existing request shape', async () => {
  const request = options([{ role: 'user', content: 'hello' }, { role: 'tool', toolCallId: 'x', content: [text('result')] }])
  const { dependencies, calls } = setup()
  assert.deepEqual(buildChatGptBody(await prepareChatGptImages(request, dependencies)), buildChatGptBody(request))
  assert.equal(calls.length, 0)
})
