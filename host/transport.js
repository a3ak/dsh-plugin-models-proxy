/**
 * Outbound transport for provider calls.
 *
 * `environment` uses plain `fetch`, so the process-wide policy that
 * `@deepseek-ai/dsh-http-proxy` installs from `HTTPS_PROXY`/`HTTP_PROXY`
 * applies exactly as it does to every other harness request. `custom` and
 * `direct` build their own dispatcher through that same package, so the proxy
 * matcher, loopback bypass, and undici transport stay the harness's rather
 * than a second implementation. A dispatcher is reused per proxy choice and
 * closed when the plugin unloads.
 */
import { createRouteDispatcher } from '@deepseek-ai/dsh-http-proxy'

const PROXY_NAMES = new Set([
  'http_proxy', 'https_proxy', 'all_proxy',
  'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY',
])

/** An environment with no proxy names, which resolves to a direct transport. */
const DIRECT_ENVIRONMENT = { get: () => undefined }

/** Fold a configured username/password into a proxy URL. */
function withCredentials(url, username, password) {
  if (username === '' || username === undefined) return url
  try {
    const parsed = new URL(url)
    parsed.username = username
    parsed.password = password ?? ''
    return parsed.toString()
  } catch {
    return url
  }
}

/** EnvLookup over one proxy URL: every scheme name resolves to it. */
function proxyEnvironment(url, username, password) {
  const value = withCredentials(url, username, password)
  return { get: name => (PROXY_NAMES.has(name) ? { value } : undefined) }
}

/** Cached transports for one plugin instance. */
export class Transport {
  constructor() {
    /** @type {Map<string, Promise<import('undici').Dispatcher>>} */
    this.agents = new Map()
  }

  /**
   * Send one provider request through the provider's chosen route.
   * @param {{ mode: 'environment' | 'direct' | 'custom', url?: string, username?: string, password?: string }} proxy - resolved proxy choice.
   * @param {string} url - absolute request URL.
   * @param {RequestInit} init - request options.
   * @returns {Promise<Response>} the fetch response.
   */
  async fetch(proxy, url, init) {
    // A configured proxy that cannot be used must fail the request. Falling
    // back to the environment or a direct connection would silently bypass the
    // network policy the user chose.
    if (proxy.mode === 'unavailable') throw new Error(proxy.reason ?? 'The configured proxy is unavailable.')
    // The environment route is plain `fetch`, which already resolves the
    // process-wide dispatcher `@deepseek-ai/dsh-http-proxy` installed.
    if (proxy.mode === 'environment') return fetch(url, init)
    const environment = proxy.mode === 'direct'
      ? DIRECT_ENVIRONMENT
      : proxyEnvironment(proxy.url, proxy.username, proxy.password)
    const key = proxy.mode === 'direct'
      ? 'direct'
      : `custom|${proxy.url}|${proxy.username ?? ''}|${proxy.password ?? ''}`
    let agent = this.agents.get(key)
    if (agent === undefined) {
      agent = createRouteDispatcher(environment, { allowH2: false })
      this.agents.set(key, agent)
      // A failed construction must not leave a rejected promise in the cache.
      void agent.catch(() => { this.agents.delete(key) })
    }
    const dispatcher = await agent
    // A dispatcher belongs to the undici instance that built it; Node's global
    // `fetch` uses its own internal copy and rejects this one. Pair the
    // dispatcher with that same package's `fetch`.
    const undici = await import('undici')
    return undici.fetch(url, { ...init, dispatcher })
  }

  /** Close every dispatcher this instance opened. */
  async dispose() {
    const agents = [...this.agents.values()]
    this.agents.clear()
    await Promise.all(agents.map(async (agent) => {
      try {
        const dispatcher = await agent
        await dispatcher.close?.()
      } catch {
        // A dispatcher that never materialized owns nothing to close.
      }
    }))
  }
}
