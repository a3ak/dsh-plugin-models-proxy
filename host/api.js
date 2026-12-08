/**
 * The plugin page's backend: one same-origin JSON API on the harness web
 * server. It reads provider status, saves the settings the page edits, and
 * runs the sign-in, refresh, sign-out, and proxy-probe actions.
 *
 * Requests are same-origin only: a cross-origin caller would have to pass a
 * CORS preflight this route never answers, and a request that does carry an
 * `Origin` must match the Host header it arrived with.
 */
import {
  GLOBAL_PROXY_PASSWORD_KEY,
  PAGE_LANGUAGES,
  PROXY_MODES,
  PROVIDERS,
  PROVIDER_LABELS,
  configKey,
  providerSettings,
  snapshot,
} from './config.js'
import { readSecrets, writeSecrets } from './secrets.js'
import { AUTO_RESUME_DELAY_MAX_SECONDS, AUTO_RESUME_DELAY_MIN_SECONDS } from './usage-limits.js'

/** Prefix of this plugin's API on the harness web server. */
export const API_PREFIX = '/api/models-proxy'
export const LEGACY_API_PREFIX = '/api/oauth-models'

/** Largest request body the settings API accepts. */
const MAX_BODY_BYTES = 256 * 1024

/** String limits that keep one saved value sane. */
const LIMITS = { clientId: 512, apiBaseUrl: 2048, proxyUrl: 2048, proxyUsername: 256, projectId: 256 }

/** Send one JSON response. */
function sendJson(res, status, data) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(body)
}

/** Send one JSON failure, optionally with a machine code the page can branch on. */
function sendError(res, status, message, code) {
  sendJson(res, status, { error: { message, ...typeof code === 'string' ? { code } : {} } })
}

/** Read one bounded JSON request body. */
function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body is too large.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      if (text.trim() === '') {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(text))
      } catch {
        reject(new Error('Request body is not valid JSON.'))
      }
    })
    req.on('error', reject)
  })
}

/** Reject a request whose Origin does not match the host it addressed. */
function originAllowed(req) {
  const origin = req.headers.origin
  if (origin === undefined) return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

/** Public provider settings, with no secret values. */
function publicState(deps) {
  const values = snapshot(deps.config)
  const providers = {}
  for (const provider of PROVIDERS) {
    const settings = providerSettings(values, provider)
    providers[provider] = {
      label: PROVIDER_LABELS[provider],
      enabled: settings.enabled,
      clientId: settings.clientId,
      apiBaseUrl: settings.apiBaseUrl,
      models: settings.models,
      projectId: settings.projectId,
      proxyMode: settings.proxyMode,
      proxyUrl: settings.proxyUrl,
      proxyUsername: settings.proxyUsername,
      callbackPort: settings.callbackPort,
      callbackPath: settings.callbackPath,
      authUrl: settings.authUrl,
      tokenUrl: settings.tokenUrl,
      redirectUri: `http://localhost:${settings.callbackPort}${settings.callbackPath}`,
    }
  }
  const global = {
    enabled: values.globalProxyEnabled === true,
    proxyUrl: typeof values.globalProxyUrl === 'string' ? values.globalProxyUrl : '',
    proxyUsername: typeof values.globalProxyUsername === 'string' ? values.globalProxyUsername : '',
  }
  const pageLanguage = PAGE_LANGUAGES.includes(values.pageLanguage) ? values.pageLanguage : 'auto'
  return { providers, global, pageLanguage, native: { origin: safeOrigin(deps.webServer) } }
}

function safeOrigin(webServer) {
  try {
    return webServer.getOrigin()
  } catch {
    return undefined
  }
}

/** Whole state the page renders. */
async function stateOf(deps) {
  const status = await deps.auth.status()
  const active = new Set((deps.ctx?.llm?.listProviders?.() ?? []).map(provider => provider.id))
  const pending = {}
  const advertised = {}
  for (const provider of PROVIDERS) {
    pending[provider] = deps.auth.attemptOf(provider)
    try {
      const models = await deps.ctx?.llm?.listModels?.(provider)
      advertised[provider] = Array.isArray(models) ? models.map(model => model.id) : []
    } catch {
      advertised[provider] = undefined
    }
  }
  const secrets = await readSecrets(deps.ctx)
  const base = publicState(deps)
  return {
    ...base,
    global: {
      ...base.global,
      secrets: { proxyPassword: typeof secrets[GLOBAL_PROXY_PASSWORD_KEY] === 'string' },
    },
    auth: Object.fromEntries(PROVIDERS.map(provider => [provider, {
      ...status[provider],
      active: active.has(provider),
      advertised: advertised[provider],
      pending: pending[provider],
    }])),
    limits: deps.autoResume?.state(),
  }
}

/** Coerce one optional string field, refusing an oversized value. */
function stringField(value, field, limit) {
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new Error(`${field} must be a string.`)
  const trimmed = value.trim()
  if (trimmed.length > limit) throw new Error(`${field} is longer than ${limit} characters.`)
  return trimmed
}

/** Coerce one model-id list from an array or a comma/newline separated string. */
function modelsField(value) {
  if (value === undefined) return undefined
  const raw = typeof value === 'string' ? value.split(/[\n,]/) : value
  if (!Array.isArray(raw)) throw new Error('models must be a list of model ids.')
  const ids = []
  for (const entry of raw) {
    if (typeof entry !== 'string') throw new Error('Every model id must be a string.')
    const id = entry.trim()
    if (id === '') continue
    if (id.length > 200) throw new Error(`The model id ${JSON.stringify(id.slice(0, 40))} is too long.`)
    if (!ids.includes(id)) ids.push(id)
  }
  if (ids.length > 64) throw new Error('At most 64 model ids can be configured per provider.')
  return ids
}

/** Build the raw-config patch a settings write applies. */
function configPatch(payload, current) {
  if (payload === null || typeof payload !== 'object') return {}
  const patch = {}
  const providersInput = payload.providers
  if (providersInput !== null && typeof providersInput === 'object') {
    for (const provider of PROVIDERS) {
      const input = providersInput[provider]
      if (input === null || typeof input !== 'object') continue
      if (typeof input.enabled === 'boolean') patch[configKey(provider, 'enabled')] = input.enabled
      const clientId = stringField(input.clientId, `${provider}.clientId`, LIMITS.clientId)
      if (clientId !== undefined) patch[configKey(provider, 'clientId')] = clientId
      const apiBaseUrl = stringField(input.apiBaseUrl, `${provider}.apiBaseUrl`, LIMITS.apiBaseUrl)
      if (apiBaseUrl !== undefined) {
        if (!/^https?:\/\//i.test(apiBaseUrl)) throw new Error(`${provider}.apiBaseUrl must start with http:// or https://.`)
        patch[configKey(provider, 'apiBaseUrl')] = apiBaseUrl
      }
      const models = modelsField(input.models)
      if (models !== undefined) {
        if (models.length === 0) throw new Error(`${provider}.models cannot be empty.`)
        patch[configKey(provider, 'models')] = models
      }
      if (input.proxyMode !== undefined) {
        if (!PROXY_MODES.includes(input.proxyMode)) {
          throw new Error(`${provider}.proxyMode must be one of ${PROXY_MODES.join(', ')}.`)
        }
        patch[configKey(provider, 'proxyMode')] = input.proxyMode
      }
      const proxyUrl = stringField(input.proxyUrl, `${provider}.proxyUrl`, LIMITS.proxyUrl)
      if (proxyUrl !== undefined) {
        if (proxyUrl !== '' && !/^https?:\/\//i.test(proxyUrl)) {
          throw new Error(`${provider}.proxyUrl must be an http:// or https:// proxy URL.`)
        }
        patch[configKey(provider, 'proxyUrl')] = proxyUrl
      }
      const proxyUsername = stringField(input.proxyUsername, `${provider}.proxyUsername`, LIMITS.proxyUsername)
      if (proxyUsername !== undefined) patch[configKey(provider, 'proxyUsername')] = proxyUsername
      // Cross-field check against what the write will actually leave stored: a
      // mode-only change keeps the saved URL, and a blank custom route is not a
      // usable proxy.
      const effectiveMode = input.proxyMode ?? current[configKey(provider, 'proxyMode')]
      const effectiveUrl = proxyUrl ?? current[configKey(provider, 'proxyUrl')]
      if (effectiveMode === 'custom' && String(effectiveUrl ?? '').trim() === '') {
        throw new Error(`${provider}.proxyUrl is required for a custom proxy.`)
      }
      if (input.callbackPort !== undefined) {
        const port = Number(input.callbackPort)
        if (!Number.isInteger(port) || port < 1 || port > 65_535) {
          throw new Error(`${provider}.callbackPort must be an integer from 1 through 65535.`)
        }
        patch[configKey(provider, 'callbackPort')] = port
      }
    }
  }
  return patch
}

/** Persist one settings write through the config editor and the credentials seam. */
async function saveSettings(ctx, config, payload) {
  const patch = configPatch(payload, snapshot(config))
  const secretsInput = payload !== null && typeof payload === 'object' && payload.secrets !== null
    && typeof payload.secrets === 'object' ? payload.secrets : {}
  const secretPatch = {}
  for (const name of ['globalProxyPassword', 'chatgptProxyPassword']) {
    if (!Object.hasOwn(secretsInput, name)) continue
    const value = secretsInput[name]
    if (value === null) {
      secretPatch[name] = null
      continue
    }
    if (typeof value !== 'string') throw new Error(`secrets.${name} must be a string or null.`)
    if (value.trim().length > 4096) throw new Error(`secrets.${name} is too long.`)
    if (value.trim() !== '') secretPatch[name] = value
  }
  const globalInput = payload !== null && typeof payload === 'object'
    && payload.global !== null && typeof payload.global === 'object' ? payload.global : undefined
  if (globalInput !== undefined) {
    if (typeof globalInput.enabled === 'boolean') patch.globalProxyEnabled = globalInput.enabled
    const proxyUrl = stringField(globalInput.proxyUrl, 'global.proxyUrl', LIMITS.proxyUrl)
    if (proxyUrl !== undefined) {
      if (proxyUrl !== '' && !/^https?:\/\//i.test(proxyUrl)) {
        throw new Error('global.proxyUrl must be an http:// or https:// proxy URL.')
      }
      patch.globalProxyUrl = proxyUrl
    }
    const proxyUsername = stringField(globalInput.proxyUsername, 'global.proxyUsername', LIMITS.proxyUsername)
    if (proxyUsername !== undefined) patch.globalProxyUsername = proxyUsername
    const effectiveEnabled = globalInput.enabled ?? current.globalProxyEnabled
    const effectiveUrl = proxyUrl ?? current.globalProxyUrl
    if (effectiveEnabled === true && String(effectiveUrl ?? '').trim() === '') {
      throw new Error('global.proxyUrl is required while the global DSH proxy is enabled.')
    }
  }

  if (payload !== null && typeof payload === 'object' && payload.pageLanguage !== undefined) {
    if (!PAGE_LANGUAGES.includes(payload.pageLanguage)) {
      throw new Error(`pageLanguage must be one of ${PAGE_LANGUAGES.join(', ')}.`)
    }
    patch.pageLanguage = payload.pageLanguage
  }

  const autoResumeInput = payload !== null && typeof payload === 'object'
    && payload.autoResume !== null && typeof payload.autoResume === 'object' ? payload.autoResume : undefined
  if (autoResumeInput !== undefined) {
    if (typeof autoResumeInput.enabled === 'boolean') patch.autoResumeEnabled = autoResumeInput.enabled
    if (autoResumeInput.delaySeconds !== undefined) {
      const delay = Number(autoResumeInput.delaySeconds)
      if (!Number.isInteger(delay)
        || delay < AUTO_RESUME_DELAY_MIN_SECONDS || delay > AUTO_RESUME_DELAY_MAX_SECONDS) {
        throw new Error(`autoResume.delaySeconds must be an integer from ${AUTO_RESUME_DELAY_MIN_SECONDS} through ${AUTO_RESUME_DELAY_MAX_SECONDS}.`)
      }
      patch.autoResumeDelaySeconds = delay
    }
    const prompt = stringField(autoResumeInput.prompt, 'autoResume.prompt', 500)
    if (prompt !== undefined) {
      if (prompt === '') throw new Error('autoResume.prompt cannot be empty.')
      patch.autoResumePrompt = prompt
    }
  }

  // Secrets are written first: a credentials failure then leaves the rest of
  // the settings untouched instead of half-applied.
  if (Object.keys(secretPatch).length > 0) await writeSecrets(ctx, secretPatch)
  if (Object.keys(patch).length > 0) {
    const editor = ctx.get('configEditor')
    const entry = ctx.fiber?.entry
    if (editor === undefined || entry === undefined) {
      throw new Error('This deployment cannot save plugin configuration; edit the profile patch instead.')
    }
    await editor.edit(entry, current => ({ ...current, ...patch }))
  }
}

/** Route one request. */
async function handle(ctx, deps, req, res, prefix = API_PREFIX) {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const route = url.pathname.slice(prefix.length) || '/'
  if (!originAllowed(req)) {
    sendError(res, 403, 'Cross-origin request refused.')
    return
  }
  if (req.method === 'GET' && route === '/state') {
    sendJson(res, 200, await stateOf(deps))
    return
  }
  if (req.method !== 'POST') {
    res.setHeader('allow', 'GET, POST')
    sendError(res, 405, 'Method not allowed.')
    return
  }
  const contentType = String(req.headers['content-type'] ?? '')
  if (!contentType.toLowerCase().startsWith('application/json')) {
    sendError(res, 415, 'Requests must carry a JSON body.')
    return
  }
  let payload
  try {
    payload = await readJson(req)
  } catch (error) {
    sendError(res, 400, error instanceof Error ? error.message : String(error))
    return
  }
  try {
    if (route === '/settings') {
      await saveSettings(ctx, deps.config, payload)
      await deps.globalProxy?.sync()
      sendJson(res, 200, await stateOf(deps))
      return
    }
    if (route === '/oauth/start') {
      const provider = providerOf(payload)
      const started = await deps.auth.begin(provider)
      sendJson(res, 200, { ...started, state: await stateOf(deps) })
      return
    }
    if (route === '/oauth/complete') {
      const provider = providerOf(payload)
      await deps.auth.completeManual(provider, payload.callbackUrl)
      sendJson(res, 200, await stateOf(deps))
      return
    }
    if (route === '/oauth/refresh') {
      const provider = providerOf(payload)
      await deps.auth.refresh(provider)
      sendJson(res, 200, await stateOf(deps))
      return
    }
    if (route === '/oauth/cancel') {
      const provider = providerOf(payload)
      deps.auth.cancel(provider)
      sendJson(res, 200, await stateOf(deps))
      return
    }
    if (route === '/oauth/signout') {
      const provider = providerOf(payload)
      await deps.auth.signOut(provider)
      sendJson(res, 200, await stateOf(deps))
      return
    }
    if (route === '/auto-resume/cancel') {
      const sessionId = typeof payload?.sessionId === 'string' ? payload.sessionId : undefined
      if (sessionId === undefined) deps.autoResume?.cancelAll()
      else deps.autoResume?.cancel(sessionId)
      sendJson(res, 200, await stateOf(deps))
      return
    }
    if (route === '/proxy/test') {
      const provider = providerOf(payload)
      const proxy = payload !== null && typeof payload === 'object' ? payload.proxy : undefined
      sendJson(res, 200, await deps.auth.testProxy(provider, proxy))
      return
    }
    if (route === '/proxy/test-global') {
      const proxy = payload !== null && typeof payload === 'object' ? payload.proxy : undefined
      sendJson(res, 200, await deps.auth.testGlobalProxy(proxy))
      return
    }
    sendError(res, 404, `Unknown models proxy API route: ${route}`)
  } catch (error) {
    sendError(res, 400, error instanceof Error ? error.message : String(error), error?.code)
  }
}

/** Validate the provider named by a request body. */
function providerOf(payload) {
  const provider = payload?.provider
  if (!PROVIDERS.includes(provider)) {
    throw new Error(`provider must be one of ${PROVIDERS.join(', ')}.`)
  }
  return provider
}

/**
 * Register this plugin's API prefix route.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {import('@deepseek-ai/dsh-host-webserver').WebServer} webServer - the harness web server.
 * @param {{ auth: import('./oauth.js').OAuthManager, config: object }} deps - plugin wiring.
 * @returns {() => void} the route disposer.
 */
export function registerApiRoutes(ctx, webServer, deps) {
  const fullDeps = { ...deps, webServer, ctx }
  const register = prefix => webServer.register({
    kind: 'prefix',
    path: prefix,
    handler: (req, res) => {
      handle(ctx, fullDeps, req, res, prefix).catch((error) => {
        // An unexpected failure must settle the response instead of hanging the page.
        if (res.headersSent) {
          try {
            res.end()
          } catch {
            // The socket is already gone.
          }
          return
        }
        try {
          sendError(res, 500, error instanceof Error ? error.message : String(error))
        } catch {
          // The socket is already gone.
        }
      })
    },
  })
  const disposeCurrent = register(API_PREFIX)
  const disposeLegacy = register(LEGACY_API_PREFIX)
  return () => {
    disposeLegacy()
    disposeCurrent()
  }
}
