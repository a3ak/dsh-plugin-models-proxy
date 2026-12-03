/**
 * Claude adapter: Anthropic Messages API over a Claude Code OAuth token.
 * Wire serialization lives in `claude-wire.js`; this class owns the request,
 * token, proxy, and error mapping.
 */
import { LlmAdapter, attributionHeaders } from '@deepseek-ai/dsh-llm'
import { providerSettings, proxySettingsFor } from '../config.js'
import { abortedOr, httpError } from '../messages.js'
import { modelsFor, resolvedModelInfo } from '../models.js'
import { readSecrets } from '../secrets.js'
import { sseData } from '../sse.js'
import { buildClaudeRequest, CLAUDE_BETA, translateClaudeEvents } from './claude-wire.js'

const ROUTE = 'claude'
const LABEL = 'Claude'

async function* parsedEvents(body) {
  for await (const data of sseData(body, LABEL)) {
    try {
      yield JSON.parse(data)
    } catch {
      continue
    }
  }
}

export class ClaudeAdapter extends LlmAdapter {
  constructor(dependencies) {
    super()
    this.config = dependencies.config
    this.auth = dependencies.auth
    this.transport = dependencies.transport
  }

  providerInfo(provider) {
    return { id: provider, name: 'Claude (subscription)' }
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
    const { endpoint, payload } = buildClaudeRequest(options, settings)

    let response
    try {
      response = await this.transport.fetch(proxy, endpoint, {
        method: 'POST',
        headers: {
          ...attributionHeaders(),
          'content-type': 'application/json',
          accept: 'text/event-stream',
          authorization: `Bearer ${token.accessToken}`,
          'anthropic-version': '2023-06-01',
          'anthropic-beta': CLAUDE_BETA,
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
      yield* translateClaudeEvents(parsedEvents(response.body))
    } catch (error) {
      throw abortedOr(error, options.signal, LABEL)
    }
  }
}
