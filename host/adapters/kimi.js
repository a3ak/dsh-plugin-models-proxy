/**
 * Kimi Code adapter: OAuth bearer token over the OpenAI-compatible coding API.
 * Wire serialization lives in `kimi-wire.js`; this class owns the request,
 * token, proxy, and error mapping.
 */
import { LlmAdapter, attributionHeaders } from '@deepseek-ai/dsh-llm'
import { providerSettings, proxySettingsFor } from '../config.js'
import { abortedOr, httpError } from '../messages.js'
import { modelsFor, resolvedModelInfo } from '../models.js'
import { readSecrets } from '../secrets.js'
import { sseData } from '../sse.js'
import { buildKimiRequest, translateKimiEvents } from './kimi-wire.js'

const ROUTE = 'kimi'
const LABEL = 'Kimi Code'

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

export class KimiAdapter extends LlmAdapter {
  constructor(dependencies) {
    super()
    this.config = dependencies.config
    this.auth = dependencies.auth
    this.transport = dependencies.transport
  }

  providerInfo(provider) {
    return { id: provider, name: 'Kimi Code (subscription)' }
  }

  listModels(provider) {
    return Promise.resolve(modelsFor(provider, this.auth.values()))
  }

  resolveModel(provider, model) {
    return Promise.resolve(resolvedModelInfo(provider, model))
  }

  async * stream(options) {
    const settings = providerSettings(this.auth.values(), ROUTE)
    const secrets = await readSecrets(this.auth.ctx)
    const proxy = proxySettingsFor(ROUTE, settings, secrets)
    const token = await this.auth.getValidToken(ROUTE)
    const { endpoint, payload } = buildKimiRequest(options, settings)

    let response
    try {
      response = await this.transport.fetch(proxy, endpoint, {
        method: 'POST',
        headers: {
          ...attributionHeaders(),
          'content-type': 'application/json',
          accept: 'text/event-stream',
          authorization: `Bearer ${token.accessToken}`,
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
      yield* translateKimiEvents(parsedEvents(response.body))
    } catch (error) {
      throw abortedOr(error, options.signal, LABEL)
    }
  }
}
