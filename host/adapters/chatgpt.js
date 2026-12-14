/**
 * ChatGPT subscription adapter: OAuth bearer token over the Codex Responses
 * backend. Wire serialization and stream translation live in
 * `chatgpt-wire.js`; this class owns the request, the token, and error mapping.
 *
 * The backend is stream-only and keeps no response objects, so a follow-up
 * request resends the complete conversation as `input` items instead of
 * replaying native response identities.
 */
import { LlmAdapter, LlmError, attributionHeaders, requestImageHandleText, offloadedImageText } from '@deepseek-ai/dsh-llm'
import { prepareChatGptImages } from './chatgpt-images.js'
import { providerSettings, proxySettingsFor } from '../config.js'
import { abortedOr, httpError } from '../messages.js'
import { modelsFor, resolvedModelInfo } from '../models.js'
import { readSecrets } from '../secrets.js'
import { sseData } from '../sse.js'
import { buildChatGptBody, translateChatGptEvents } from './chatgpt-wire.js'

/** Provider route this adapter serves. */
const ROUTE = 'chatgpt'
/** Diagnostic label for provider failures. */
const LABEL = 'ChatGPT'

/** Parse SSE payloads into JSON events, skipping unparseable frames. */
async function* parsedEvents(body) {
  for await (const data of sseData(body, LABEL)) {
    if (data === '[DONE]') continue
    try {
      yield JSON.parse(data)
    } catch {
      continue
    }
  }
}

/** ChatGPT adapter for the `chatgpt` provider route. */
export class ChatGptAdapter extends LlmAdapter {
  /**
   * @param {{ config: object, auth: import('../oauth.js').OAuthManager, transport: import('../transport.js').Transport }} dependencies - plugin wiring.
   */
  constructor(dependencies) {
    super()
    this.config = dependencies.config
    this.auth = dependencies.auth
    this.transport = dependencies.transport
    this.autoResume = dependencies.autoResume
    this.rateLimits = dependencies.rateLimits
  }

  providerInfo(provider) {
    return { id: provider, name: 'ChatGPT (subscription)' }
  }

  listModels(provider) {
    return Promise.resolve(modelsFor(provider, this.auth.values()))
  }

  resolveModel(provider, model) {
    return Promise.resolve(resolvedModelInfo(provider, model))
  }

  /**
   * Stream one Codex Responses call.
   * @param {import('@deepseek-ai/dsh-llm').GenerateOptions} options - the assembled request.
   * @returns {AsyncIterable<import('@deepseek-ai/dsh-llm').StreamChunk>} provider chunks.
   */
  async * stream(options) {
    const prepared = await prepareChatGptImages(options, {
      attachments: this.auth.ctx.get('attachments'),
      imageHandle: requestImageHandleText,
      offloadedImage: offloadedImageText,
      imageTarget: ref => this.imageRequestTarget(ROUTE, options.model, ref),
    })
    const body = buildChatGptBody(prepared)
    const settings = providerSettings(this.auth.values(), ROUTE)
    const secrets = await readSecrets(this.auth.ctx)
    const proxy = proxySettingsFor(ROUTE, settings, secrets)
    const token = await this.auth.getValidToken(ROUTE)

    let response
    try {
      response = await this.transport.fetch(proxy, settings.apiBaseUrl, {
        method: 'POST',
        headers: {
          ...attributionHeaders(),
          'content-type': 'application/json',
          accept: 'text/event-stream',
          authorization: `Bearer ${token.accessToken}`,
          ...token.accountId === undefined ? {} : { 'chatgpt-account-id': token.accountId },
        },
        body: JSON.stringify(body),
        signal: options.signal,
      })
    } catch (error) {
      throw abortedOr(error, options.signal, LABEL)
    }
    // Quota headers ride every response, including the 429 that reports a limit.
    this.rateLimits?.ingest(response.headers)
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      const limit = this.autoResume?.ingest(options.sessionId, text)
      if (limit !== undefined) {
        throw new LlmError(this.autoResume.describe(limit.limit, limit.scheduledAt), 'RATE_LIMIT', {
          status: response.status,
        })
      }
      throw httpError(LABEL, response, text)
    }

    try {
      yield* translateChatGptEvents(parsedEvents(response.body))
    } catch (error) {
      throw abortedOr(error, options.signal, LABEL)
    }
  }
}
