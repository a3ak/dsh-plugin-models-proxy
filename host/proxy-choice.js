/**
 * Proxy route resolution, separated from the plugin Config so the decisions are
 * unit-testable without the Schemastery runtime.
 *
 * A selected `custom`/`global` route never degrades to `environment`: a missing
 * URL or a failing proxy must fail the request, because silently connecting
 * around a broken proxy is worse than an error.
 */

/** How outbound requests for one provider leave the process. */
export const PROXY_MODES = ['global', 'environment', 'direct', 'custom']

/** Secret-record key holding the shared proxy password, used by the `global` mode. */
export const GLOBAL_PROXY_PASSWORD_KEY = 'globalProxyPassword'

/** Secret-record key holding one provider's custom proxy password. */
export function proxyPasswordKey(provider) {
  return `${provider}ProxyPassword`
}

/**
 * Outbound proxy choice for one provider, with the matching secret password folded in.
 * @param {string} provider - provider route.
 * @param {{ proxyMode: string, proxyUrl: string, proxyUsername: string }} settings - resolved provider settings.
 * @param {Record<string, unknown>} secrets - secret record values.
 * @returns {{ mode: 'environment' | 'direct' | 'custom' | 'unavailable', url?: string, username?: string, password?: string, reason?: string }} the route.
 */
export function proxySettingsFor(provider, settings, secrets) {
  if (settings.proxyMode === 'direct') return { mode: 'direct' }
  if (settings.proxyMode === 'custom' || settings.proxyMode === 'global') {
    if (settings.proxyUrl === '') {
      return {
        mode: 'unavailable',
        reason: `The ${settings.proxyMode === 'global' ? 'shared' : provider} proxy is selected but no proxy URL is configured. `
          + 'Fix the proxy settings; refusing to connect around a configured proxy.',
      }
    }
    // The pre-release record held one shared password; keep reading it until a
    // per-provider value is stored.
    const password = settings.proxyMode === 'global'
      ? secrets[GLOBAL_PROXY_PASSWORD_KEY]
      : secrets[proxyPasswordKey(provider)] ?? secrets.proxyPassword
    return {
      mode: 'custom',
      url: settings.proxyUrl,
      username: settings.proxyUsername,
      password: typeof password === 'string' ? password : '',
    }
  }
  return { mode: 'environment' }
}

/** A proxy URL with any embedded credentials removed, for display and diagnostics. */
export function displayProxyUrl(url) {
  try {
    const parsed = new URL(url)
    parsed.username = ''
    parsed.password = ''
    return parsed.toString()
  } catch {
    return url.replace(/\/\/[^/@]*@/, '//')
  }
}

/** A short human description of one provider's outbound route, for diagnostics. */
export function describeProxy(proxy) {
  if (proxy.mode === 'direct') return 'direct connection'
  if (proxy.mode === 'custom') return displayProxyUrl(proxy.url)
  if (proxy.mode === 'unavailable') return 'proxy not configured'
  return 'environment proxy (HTTPS_PROXY/HTTP_PROXY)'
}
