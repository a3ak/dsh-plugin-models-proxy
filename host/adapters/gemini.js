/**
 * Gemini subscription adapter: OAuth bearer token over the Google Code Assist
 * API (or a Generative Language endpoint when one is configured). Wire
 * serialization and stream translation live in `gemini-wire.js`; this class
 * owns the request, the sign-in token, and error mapping.
 */
import { LlmAdapter, attributionHeaders } from '@deepseek-ai/dsh-llm'
import { providerSettings, proxySettingsFor } from '../config.js'
import { geminiRequestTarget } from '../gemini-transport.js'
import { abortedOr, httpError } from '../messages.js'
import { modelsFor, resolvedModelInfo } from '../models.js'
import { readSecrets } from '../secrets.js'
import { sseData } from '../sse.js'
import { buildGeminiRequest, translateGeminiEvents } from './gemini-wire.js'

/** Provider route this adapter serves. */
const ROUTE = 'gemini'
/** Diagnostic label for provider failures. */
const LABEL = 'Gemini'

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

/** Gemini adapter for the `gemini` provider route. */
export class GeminiAdapter extends LlmAdapter {
  /**
   * @param {{ config: object, auth: import('../oauth.js').OAuthManager, transport: import('../transport.js').Transport }} dependencies - plugin wiring.
   */
  constructor(dependencies) {
    super()
    this.config = dependencies.config
    this.auth = dependencies.auth
    this.transport = dependencies.transport
  }

  providerInfo(provider) {
    return { id: provider, name: 'Gemini (subscription)' }
  }

  listModels(provider) {
    return Promise.resolve(modelsFor(provider, this.auth.values()))
  }

  resolveModel(provider, model) {
    return Promise.resolve(resolvedModelInfo(provider, model))
  }

  /**
   * Stream one `streamGenerateContent` call.
   * @param {import('@deepseek-ai/dsh-llm').GenerateOptions} options - the assembled request.
   * @returns {AsyncIterable<import('@deepseek-ai/dsh-llm').StreamChunk>} provider chunks.
   */
  async * stream(options) {
    const settings = providerSettings(this.auth.values(), ROUTE)
    const secrets = await readSecrets(this.auth.ctx)
    const proxy = proxySettingsFor(ROUTE, settings, secrets)
    const apiKey = typeof secrets.geminiApiKey === 'string' && secrets.geminiApiKey !== ''
      ? secrets.geminiApiKey
      : ''
    const target = geminiRequestTarget(settings.apiBaseUrl, apiKey !== '')
    const token = target.auth === 'apiKey' ? undefined : await this.auth.getValidToken(ROUTE)
    const { endpoint, payload } = buildGeminiRequest(options, { ...settings, apiBaseUrl: target.baseUrl })

    let response
    try {
      response = await this.transport.fetch(proxy, endpoint, {
        method: 'POST',
        headers: {
          ...attributionHeaders(),
          'content-type': 'application/json',
          accept: 'text/event-stream',
          ...target.auth === 'apiKey' ? { 'x-goog-api-key': apiKey } : { authorization: `Bearer ${token.accessToken}` },
        },
        body: JSON.stringify(payload),
        signal: options.signal,
      })
    } catch (error) {
      throw abortedOr(error, options.signal, LABEL)
    }
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw httpError(LABEL, response, text)
    }

    try {
      yield* translateGeminiEvents(parsedEvents(response.body))
    } catch (error) {
      throw abortedOr(error, options.signal, LABEL)
    }
  }
}
