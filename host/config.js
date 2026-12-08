/**
 * Plugin configuration: defaults, the Schemastery schema Cordis validates, and
 * the small helpers the adapters use to read one provider's settings.
 *
 * Every field is volatile, so a saved change reaches a running request path
 * without remounting the plugin.
 */
import Schema from '@deepseek-ai/schemastery'
import {
  AUTO_RESUME_DEFAULT_PROMPT,
  AUTO_RESUME_DELAY_DEFAULT_SECONDS,
  AUTO_RESUME_DELAY_MAX_SECONDS,
  AUTO_RESUME_DELAY_MIN_SECONDS,
} from './usage-limits.js'
import {
  GLOBAL_PROXY_PASSWORD_KEY,
  PROXY_MODES,
  describeProxy,
  displayProxyUrl,
  proxyPasswordKey,
  proxySettingsFor,
} from './proxy-choice.js'

export {
  GLOBAL_PROXY_PASSWORD_KEY,
  PROXY_MODES,
  describeProxy,
  displayProxyUrl,
  proxyPasswordKey,
  proxySettingsFor,
}

/** Provider routes this plugin owns, in display order. */
export const PROVIDERS = ['chatgpt']

/** Human-readable route names used in diagnostics and the settings page. */
export const PROVIDER_LABELS = {
  chatgpt: 'ChatGPT',
}

/**
 * Page-language choices: `auto` follows the harness locale, while `ru` and `en`
 * pin this page's copy without changing the rest of the harness.
 */
export const PAGE_LANGUAGES = ['auto', 'ru', 'en']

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
}

/**
 * Display and capability metadata for the model ids the shipped catalog knows.
 * A configured id the catalog does not name stays routable and is advertised
 * with its raw id and the fallback context window.
 */
export const MODEL_CATALOG = {
  chatgpt: {
    'gpt-6.1-sol': { name: 'GPT-6.1 Sol', contextWindow: 500_000, maxTokens: 128_000, inputModalities: ['text', 'image'] },
    'gpt-6-astra': { name: 'GPT-6 Astra', contextWindow: 272_000, maxTokens: 128_000, inputModalities: ['text', 'image'] },
    'gpt-6-luna': { name: 'GPT-6 Luna', contextWindow: 272_000, maxTokens: 128_000, inputModalities: ['text', 'image'] },
    'gpt-6-sol': { name: 'GPT-6 Sol', contextWindow: 272_000, maxTokens: 128_000, inputModalities: ['text', 'image'] },
    'gpt-5.6-luna': { name: 'GPT-5.6 Luna', contextWindow: 272_000, maxTokens: 128_000, inputModalities: ['text', 'image'] },
    'gpt-5.6-sol': { name: 'GPT-5.6 Sol', contextWindow: 272_000, maxTokens: 128_000, inputModalities: ['text', 'image'] },
    'gpt-5.6-terra': { name: 'GPT-5.6 Terra', contextWindow: 272_000, maxTokens: 128_000, inputModalities: ['text', 'image'] },
    'gpt-5.5': { name: 'GPT-5.5', contextWindow: 272_000, maxTokens: 128_000, inputModalities: ['text', 'image'] },
    'gpt-5.3-codex-spark': { name: 'GPT-5.3 Codex Spark', contextWindow: 128_000, maxTokens: 128_000, inputModalities: ['text'] },
  },
}

/** Context window advertised for a configured model the catalog does not describe. */
export const FALLBACK_CONTEXT_WINDOW = 128_000

/** Config key holding one provider's value for a named setting. */
export function configKey(provider, field) {
  return provider + field.charAt(0).toUpperCase() + field.slice(1)
}

/** The plugin schema, one volatile field per configurable setting. */
export const Config = Schema.object({
  pageLanguage: Schema.union(PAGE_LANGUAGES).default('auto').volatile(),
  globalProxyEnabled: Schema.boolean().default(false).volatile(),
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
  autoResumeEnabled: Schema.boolean().default(false).volatile(),
  autoResumeDelaySeconds: Schema.number().step(1)
    .min(AUTO_RESUME_DELAY_MIN_SECONDS)
    .max(AUTO_RESUME_DELAY_MAX_SECONDS)
    .default(AUTO_RESUME_DELAY_DEFAULT_SECONDS)
    .volatile(),
  autoResumePrompt: Schema.string().default(AUTO_RESUME_DEFAULT_PROMPT).volatile(),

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
  return {
    enabled: values[configKey(provider, 'enabled')] !== false,
    clientId: text('clientId', defaults.clientId),
    authUrl: text('authUrl', defaults.authUrl),
    tokenUrl: text('tokenUrl', defaults.tokenUrl),
    apiBaseUrl: text('apiBaseUrl', defaults.apiBaseUrl),
    callbackPort: positivePort(values[configKey(provider, 'callbackPort')], defaults.callbackPort),
    callbackPath: normalizePath(text('callbackPath', defaults.callbackPath)),
    scopes: text('scopes', defaults.scopes),
    models: modelIds(values[configKey(provider, 'models')], provider),
    proxyMode: mode,
    proxyUrl: effectiveUrl,
    proxyUsername: effectiveUsername,
  }
}

/** The redirect URI a provider's OAuth client must allow. */
export function redirectUriOf(settings, host = 'localhost') {
  return `http://${host}:${settings.callbackPort}${settings.callbackPath}`
}

function positivePort(value, fallback) {
  return Number.isInteger(value) && value > 0 && value <= 65_535 ? value : fallback
}

function normalizePath(value) {
  const path = value.startsWith('/') ? value : '/' + value
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path
}
