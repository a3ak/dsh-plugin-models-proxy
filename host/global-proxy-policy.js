/** Pure policy helpers shared by the process-wide proxy manager and tests. */

const PROXY_NAMES = new Set([
  'http_proxy', 'https_proxy', 'all_proxy',
  'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY',
])

/** Deliberately unreachable fail-closed route for an invalid selected policy. */
export const UNAVAILABLE_PROXY_URL = 'http://127.0.0.1:1'

/** Fold credentials into a configured proxy URL without exposing them elsewhere. */
export function proxyUrlWithCredentials(url, username, password) {
  const parsed = new URL(url)
  if (username !== '') parsed.username = username
  if (password !== '') parsed.password = password
  return parsed.toString()
}

/** Resolve the environment lookup installed for the whole DSH process. */
export function globalProxyEnvironment(settings, password) {
  let value = UNAVAILABLE_PROXY_URL
  try {
    value = proxyUrlWithCredentials(settings.url, settings.username, password)
  } catch {
    // Keep the unreachable sentinel: selected but invalid is never direct.
  }
  return { get: name => PROXY_NAMES.has(name) ? { value } : undefined }
}

/** Current global proxy values from a raw config snapshot. */
export function globalProxySettings(values) {
  return {
    enabled: values.globalProxyEnabled === true,
    url: typeof values.globalProxyUrl === 'string' ? values.globalProxyUrl.trim() : '',
    username: typeof values.globalProxyUsername === 'string' ? values.globalProxyUsername.trim() : '',
  }
}
