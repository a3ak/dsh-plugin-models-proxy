/**
 * Plugin configuration: defaults, the Schemastery schema Cordis validates, and
 * the small helpers the adapters use to read one provider's settings.
 *
 * Every field is volatile, so a saved change reaches a running request path
 * without remounting the plugin.
 */
import Schema from '@deepseek-ai/schemastery'

/** Provider routes this plugin owns, in display order. */
export const PROVIDERS = ['chatgpt', 'gemini']

/** Human-readable route names used in diagnostics and the settings page. */
export const PROVIDER_LABELS = {
  chatgpt: 'ChatGPT',
  gemini: 'Gemini',
}

/** How outbound requests for one provider leave the process. */
export const PROXY_MODES = ['global', 'environment', 'direct', 'custom']

/** Secret-record key holding the shared proxy password, used by the `global` mode. */
export const GLOBAL_PROXY_PASSWORD_KEY = 'globalProxyPassword'

/**
 * Public OAuth client shipped by the open-source Gemini CLI. It is the
 * de-facto loopback client for Gemini Code Assist sign-in; a deployment may
 * replace it with its own Google Cloud client and secret.
 */
export const GEMINI_CLI_CLIENT_ID = '681255809395-oo8ft2oprdrnp9e3aqf6av3hmdib135j.apps.googleusercontent.com'
/** Public client secret of the same Gemini CLI client. */
export const GEMINI_CLI_CLIENT_SECRET = ''

/**
 * Endpoint, OAuth, and catalog defaults per provider. Values that a deployment
 * may need to change stay overridable through the plugin Config; the ones here
 * are the shipped defaults.
 */
export const PROVIDER_DEFAULTS = {
  chatgpt: {
    clientId: 'app_EMoamEEZ73f0CkXaXp7hrann',
    authUrl: 'https://auth.openai.com/oauth/authorize',
    tokenUrl: 'https://auth.openai.com/oauth/token',
    apiBaseUrl: 'https://chatgpt.com/backend-api/codex/responses',
    callbackPort: 1455,
    callbackPath: '/auth/callback',
    scopes: 'openid profile email offline_access',
    models: ['gpt-6.1-sol', 'gpt-6-sol', 'gpt-5.6-sol', 'gpt-5.6-luna'],
  },
  gemini: {
    clientId: GEMINI_CLI_CLIENT_ID,
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    apiBaseUrl: 'https://cloudcode-pa.googleapis.com/v1internal',
    callbackPort: 8085,
    callbackPath: '/oauth2callback',
    scopes: 'https://www.googleapis.com/auth/cloud-platform '
      + 'https://www.googleapis.com/auth/userinfo.email '
      + 'https://www.googleapis.com/auth/userinfo.profile',
    models: ['gemini-2.5-pro', 'gemini-2.5-flash'],
  },
}

/**
 * Display and capability metadata for the model ids the shipped catalog knows.
 * A configured id the catalog does not name stays routable and is advertised
 * with its raw id and the fallback context window.
 */
export const MODEL_CATALOG = {
  chatgpt: {
    'gpt-6.1-sol': { name: 'GPT-6.1 Sol', contextWindow: 500_000, maxTokens: 128_000 },
    'gpt-6-astra': { name: 'GPT-6 Astra', contextWindow: 272_000, maxTokens: 128_000 },
    'gpt-6-luna': { name: 'GPT-6 Luna', contextWindow: 272_000, maxTokens: 128_000 },
    'gpt-6-sol': { name: 'GPT-6 Sol', contextWindow: 272_000, maxTokens: 128_000 },
    'gpt-5.6-luna': { name: 'GPT-5.6 Luna', contextWindow: 272_000, maxTokens: 128_000 },
    'gpt-5.6-sol': { name: 'GPT-5.6 Sol', contextWindow: 272_000, maxTokens: 128_000 },
    'gpt-5.6-terra': { name: 'GPT-5.6 Terra', contextWindow: 272_000, maxTokens: 128_000 },
    'gpt-5.5': { name: 'GPT-5.5', contextWindow: 272_000, maxTokens: 128_000 },
    'gpt-5.3-codex-spark': { name: 'GPT-5.3 Codex Spark', contextWindow: 128_000, maxTokens: 128_000 },
  },
  gemini: {
    'gemini-2.5-pro': { name: 'Gemini 2.5 Pro', contextWindow: 1_048_576, maxTokens: 65_536 },
    'gemini-2.5-flash': { name: 'Gemini 2.5 Flash', contextWindow: 1_048_576, maxTokens: 65_536 },
  },
}

/** Context window advertised for a configured model the catalog does not describe. */
export const FALLBACK_CONTEXT_WINDOW = 128_000

/** Selectable reasoning efforts for the Codex routes; `off` maps to the wire's `none`. */
export const CHATGPT_REASONING_EFFORTS = [
  { id: 'off', name: 'Off' },
  { id: 'low', name: 'Low' },
  { id: 'medium', name: 'Medium' },
  { id: 'high', name: 'High' },
  { id: 'xhigh', name: 'Extra high' },
]

/** Config key holding one provider's value for a named setting. */
export function configKey(provider, field) {
  return provider + field.charAt(0).toUpperCase() + field.slice(1)
}

/** The plugin schema, one volatile field per configurable setting. */
export const Config = Schema.object({
  globalProxyUrl: Schema.string().default('').volatile(),
  globalProxyUsername: Schema.string().default('').volatile(),
  chatgptEnabled: Schema.boolean().default(true).volatile(),
  chatgptClientId: Schema.string().default(PROVIDER_DEFAULTS.chatgpt.clientId).volatile(),
  chatgptApiBaseUrl: Schema.string().default(PROVIDER_DEFAULTS.chatgpt.apiBaseUrl).volatile(),
  chatgptModels: Schema.array(String).default([...PROVIDER_DEFAULTS.chatgpt.models]).volatile(),
  chatgptProxyMode: Schema.union(PROXY_MODES).default('environment').volatile(),
  chatgptProxyUrl: Schema.string().default('').volatile(),
  chatgptProxyUsername: Schema.string().default('').volatile(),
  chatgptCallbackPort: Schema.number().step(1).min(1).max(65_535).default(1455).volatile(),
  chatgptAuthUrl: Schema.string().default(PROVIDER_DEFAULTS.chatgpt.authUrl).volatile(),
  chatgptTokenUrl: Schema.string().default(PROVIDER_DEFAULTS.chatgpt.tokenUrl).volatile(),
  chatgptCallbackPath: Schema.string().default(PROVIDER_DEFAULTS.chatgpt.callbackPath).volatile(),
  chatgptScopes: Schema.string().default(PROVIDER_DEFAULTS.chatgpt.scopes).volatile(),

  geminiEnabled: Schema.boolean().default(true).volatile(),
  geminiClientId: Schema.string().default(PROVIDER_DEFAULTS.gemini.clientId).volatile(),
  geminiApiBaseUrl: Schema.string().default(PROVIDER_DEFAULTS.gemini.apiBaseUrl).volatile(),
  geminiProjectId: Schema.string().default('').volatile(),
  geminiModels: Schema.array(String).default([...PROVIDER_DEFAULTS.gemini.models]).volatile(),
  geminiProxyMode: Schema.union(PROXY_MODES).default('environment').volatile(),
  geminiProxyUrl: Schema.string().default('').volatile(),
  geminiProxyUsername: Schema.string().default('').volatile(),
  geminiCallbackPort: Schema.number().step(1).min(1).max(65_535).default(8085).volatile(),
  geminiAuthUrl: Schema.string().default(PROVIDER_DEFAULTS.gemini.authUrl).volatile(),
  geminiTokenUrl: Schema.string().default(PROVIDER_DEFAULTS.gemini.tokenUrl).volatile(),
  geminiCallbackPath: Schema.string().default(PROVIDER_DEFAULTS.gemini.callbackPath).volatile(),
  geminiScopes: Schema.string().default(PROVIDER_DEFAULTS.gemini.scopes).volatile(),
})

/** Read every current config value, resolving the volatile references. */
export function snapshot(config) {
  const values = {}
  for (const [key, value] of Object.entries(config)) {
    values[key] = value !== null && typeof value === 'object' && typeof value.get === 'function'
      ? value.get()
      : value
  }
  return values
}

/** Normalize a configured model id list, dropping blanks and duplicates. */
export function modelIds(value, provider) {
  const ids = Array.isArray(value) ? value : []
  const seen = new Set()
  const result = []
  for (const entry of ids) {
    const id = typeof entry === 'string' ? entry.trim() : ''
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    result.push(id)
  }
  return result.length > 0 ? result : [...PROVIDER_DEFAULTS[provider].models]
}

/** One provider's resolved settings. */
export function providerSettings(values, provider) {
  const defaults = PROVIDER_DEFAULTS[provider]
  const text = (field, fallback) => {
    const value = values[configKey(provider, field)]
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback
  }
  const customProxyUrl = text('proxyUrl', '')
  const mode = PROXY_MODES.includes(values[configKey(provider, 'proxyMode')])
    ? values[configKey(provider, 'proxyMode')]
    : 'environment'
  const globalProxyUrl = typeof values.globalProxyUrl === 'string' ? values.globalProxyUrl.trim() : ''
  const globalProxyUsername = typeof values.globalProxyUsername === 'string' ? values.globalProxyUsername.trim() : ''
  const effectiveUrl = mode === 'global' ? globalProxyUrl : customProxyUrl
  const effectiveUsername = mode === 'global' ? globalProxyUsername : text('proxyUsername', '')
  // A selected mode with no URL cannot proxy anything; report it as the
  // environment route so the page matches what a request will do.
  const proxyMode = (mode === 'custom' || mode === 'global') && effectiveUrl === '' ? 'environment' : mode
  return {
    enabled: values[configKey(provider, 'enabled')] !== false,
    clientId: text('clientId', defaults.clientId),
    authUrl: text('authUrl', defaults.authUrl),
    tokenUrl: text('tokenUrl', defaults.tokenUrl),
    apiBaseUrl: text('apiBaseUrl', defaults.apiBaseUrl),
    callbackPort: positivePort(values[configKey(provider, 'callbackPort')], defaults.callbackPort),
    callbackPath: normalizePath(text('callbackPath', defaults.callbackPath)),
    scopes: text('scopes', defaults.scopes),
    projectId: provider === 'gemini' ? text('projectId', '') : '',
    models: modelIds(values[configKey(provider, 'models')], provider),
    proxyMode,
    proxyUrl: effectiveUrl,
    proxyUsername: effectiveUsername,
  }
}

/** The redirect URI a provider's OAuth client must allow. */
export function redirectUriOf(settings, host = 'localhost') {
  return `http://${host}:${settings.callbackPort}${settings.callbackPath}`
}

/** Secret-record key holding one provider's custom proxy password. */
export function proxyPasswordKey(provider) {
  return `${provider}ProxyPassword`
}

/** Outbound proxy choice for one provider, with the matching secret password folded in. */
export function proxySettingsFor(provider, settings, secrets) {
  if (settings.proxyMode === 'direct') return { mode: 'direct' }
  if ((settings.proxyMode === 'custom' || settings.proxyMode === 'global') && settings.proxyUrl !== '') {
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
  return 'environment proxy (HTTPS_PROXY/HTTP_PROXY)'
}

function positivePort(value, fallback) {
  return Number.isInteger(value) && value > 0 && value <= 65_535 ? value : fallback
}

function normalizePath(value) {
  const path = value.startsWith('/') ? value : '/' + value
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path
}
