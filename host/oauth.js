/**
 * OAuth 2.0 authorization-code + PKCE sign-in for the two provider routes.
 *
 * The flow keeps the browser callback on a short-lived loopback listener, then
 * exchanges the code for tokens and commits them through the credentials seam.
 * A hidden/headless Host can skip the listener's result by pasting the final
 * callback URL into the settings page instead.
 */
import crypto from 'node:crypto'
import http from 'node:http'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import { LlmError } from '@deepseek-ai/dsh-llm'
import { describeError } from './messages.js'
import {
  CLAUDE_COPY_CODE_REDIRECT_URI,
  GEMINI_CLI_CLIENT_ID,
  GEMINI_CLI_CLIENT_SECRET,
  PROXY_MODES,
  PROVIDERS,
  PROVIDER_LABELS,
  describeProxy,
  providerSettings,
  proxyPasswordKey,
  proxySettingsFor,
  redirectUriOf,
  snapshot,
} from './config.js'
import { codeAssistStatus } from './gemini-assist.js'
import { needsRefresh, REFRESH_SWEEP_MS } from './refresh-policy.js'
import { credentialsOf, readSecrets, writeSecrets } from './secrets.js'
import { clearToken, readToken, writeToken } from './tokens.js'

/** How long one started sign-in stays usable. */
const ATTEMPT_TIMEOUT_MS = 10 * 60_000

/** How long a settled attempt's state stays usable for a late callback paste. */
const ATTEMPT_RETENTION_MS = 15 * 60_000

/** Endpoints reached by the proxy test, one per provider. */
const PROBE_URLS = {
  chatgpt: 'https://auth.openai.com/.well-known/openid-configuration',
  gemini: 'https://accounts.google.com/.well-known/openid-configuration',
}

/** Records a removed experimental chat route may have left behind. */
const REMOVED_CHAT_RECORDS = [
  credentialKey('oauth-models', 'device'),
  credentialKey('oauth-models', 'chatgpt-chat-token'),
]

/** A sign-in failure the page can distinguish from a real error. */
export class OAuthFlowError extends Error {
  /**
   * @param {string} message - user-facing explanation.
   * @param {string} code - stable machine code for the page.
   */
  constructor(message, code) {
    super(message)
    this.name = 'OAuthFlowError'
    this.code = code
  }
}

/** Decode a JWT payload without verifying it; the fields read here are display data. */
export function decodeJwtPayload(token) {
  if (typeof token !== 'string') return undefined
  const parts = token.split('.')
  if (parts.length < 2) return undefined
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
  } catch {
    return undefined
  }
}

/** Build the token record a token-endpoint payload describes. */
function tokenRecord(provider, payload) {
  const claims = decodeJwtPayload(payload.id_token) ?? decodeJwtPayload(payload.access_token) ?? {}
  const openaiAuth = claims['https://api.openai.com/auth']
  const accountId = typeof openaiAuth?.chatgpt_account_id === 'string'
    ? openaiAuth.chatgpt_account_id
    : typeof claims.chatgpt_account_id === 'string' ? claims.chatgpt_account_id : undefined
  const expiresIn = Number(payload.expires_in)
  return {
    accessToken: payload.access_token,
    ...typeof payload.refresh_token === 'string' ? { refreshToken: payload.refresh_token } : {},
    ...typeof payload.id_token === 'string' ? { idToken: payload.id_token } : {},
    tokenType: typeof payload.token_type === 'string' ? payload.token_type : 'Bearer',
    ...typeof payload.scope === 'string' ? { scope: payload.scope } : {},
    expiresAt: Date.now() + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600) * 1000,
    ...typeof claims.email === 'string' ? { email: claims.email } : {},
    ...accountId === undefined ? {} : { accountId },
  }
}

/** Escape text the browser renders inside the loopback callback page. */
function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/** Render one small HTML answer for the loopback callback page. */
function callbackPage(ok, message) {
  const color = ok ? '#2c9a5b' : '#c0392b'
  return '<!doctype html><html><head><meta charset="utf-8">'
    + '<title>OAuth models</title></head>'
    + '<body style="font-family:system-ui,sans-serif;padding:40px;background:#14161b;color:#e6e8ef">'
    + `<h2 style="color:${color}">${ok ? 'Signed in' : 'Sign-in failed'}</h2>`
    + `<p>${escapeHtml(message)}</p><p style="color:#9aa0ab">You can close this tab and return to DSH.</p>`
    + '</body></html>'
}

/** Resolve until the listener binds or rejects. */
function listen(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (error) => { server.removeListener('listening', onListening); reject(error) }
    const onListening = () => { server.removeListener('error', onError); resolve() }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, '127.0.0.1')
  })
}

/** Sign-in state, token refresh, and provider status for the settings surface. */
export class OAuthManager {
  /**
   * @param {{ ctx: import('@deepseek-ai/cordis').Context, config: object, transport: import('./transport.js').Transport }} options - plugin wiring.
   */
  constructor({ ctx, config, transport }) {
    this.ctx = ctx
    this.config = config
    this.transport = transport
    /** @type {Map<string, object>} */
    this.pending = new Map()
    /** Recently settled attempts, so a callback URL pasted after completion still resolves. */
    this.recent = new Map()
    this.timers = new Set()
    /** In-flight refreshes, so a sweep and a request never race the same grant. */
    this.refreshing = new Map()
    /** Last automatic-refresh failure per provider, shown on the settings page. */
    this.refreshErrors = new Map()
    /** Provider notices such as a refused Code Assist tier. */
    this.notices = new Map()
    /** Device-flow failures, cleared when a new attempt starts. */
    this.flowErrors = new Map()
    /** Stable-enough device identity for Kimi's X-Msh-* headers. */
    this.deviceId = crypto.randomUUID()
    this.startAutoRefresh()
  }

  /**
   * Renew stored grants before they expire, independently of model calls. The
   * manual Refresh token button remains available for an immediate retry.
   */
  startAutoRefresh() {
    const sweep = () => { void this.refreshDueTokens() }
    const initial = setTimeout(() => {
      sweep()
      void this.refreshGeminiNotice()
    }, 15_000)
    initial.unref?.()
    this.timers.add(initial)
    const timer = setInterval(sweep, REFRESH_SWEEP_MS)
    timer.unref?.()
    this.timers.add(timer)
  }

  /** Re-read the Code Assist tier so the page can explain a licensing refusal. */
  async refreshGeminiNotice() {
    if (this.settings('gemini').projectId !== '') {
      this.notices.delete('gemini')
      return
    }
    const token = await readToken(this.ctx, 'gemini').catch(() => undefined)
    if (token !== undefined) await this.discoverGeminiProject(token)
  }

  /** Refresh every enabled route whose stored grant is due. */
  async refreshDueTokens() {
    const values = this.values()
    for (const provider of PROVIDERS) {
      try {
        if (!providerSettings(values, provider).enabled) continue
        const token = await readToken(this.ctx, provider)
        if (token === undefined || token.refreshToken === undefined || !needsRefresh(token)) continue
        await this.refresh(provider)
        this.refreshErrors.delete(provider)
      } catch (error) {
        this.refreshErrors.set(provider, error instanceof Error ? error.message : String(error))
      }
    }
  }

  /** Current config values. */
  values() {
    return snapshot(this.config)
  }

  /** One provider's resolved settings. */
  settings(provider) {
    return providerSettings(this.values(), provider)
  }

  /** Client secret for the Gemini token endpoint: stored value, else the built-in public client's. */
  geminiClientSecret(settings, secrets) {
    if (typeof secrets.geminiClientSecret === 'string' && secrets.geminiClientSecret !== '') {
      return secrets.geminiClientSecret
    }
    return settings.clientId === GEMINI_CLI_CLIENT_ID ? GEMINI_CLI_CLIENT_SECRET : undefined
  }

  /**
   * Kimi's API returns kimi.com verification links, which are the Chinese
   * frontend and can render blank outside its region. The international
   * frontend is kimi.ai and accepts the same user code.
   */
  kimiVerificationUrl(url) {
    try {
      const parsed = new URL(url)
      if (parsed.hostname === 'www.kimi.com' || parsed.hostname === 'kimi.com') {
        parsed.hostname = 'www.kimi.ai'
      }
      return parsed.toString()
    } catch {
      return url
    }
  }

  /** Device headers the Kimi OAuth backend expects on token requests. */
  kimiHeaders() {
    return {
      'X-Msh-Platform': 'kimi_cli',
      'X-Msh-Version': '1.0.0',
      'X-Msh-Device-Name': 'dsh',
      'X-Msh-Device-Model': `${process.platform} ${process.arch}`,
      'X-Msh-Os-Version': process.version,
      'X-Msh-Device-Id': this.deviceId,
    }
  }

  /** Build the outbound proxy choice for one provider. */
  async proxy(provider) {
    const secrets = await readSecrets(this.ctx)
    return proxySettingsFor(provider, this.settings(provider), secrets)
  }

  /**
   * Start one sign-in attempt: PKCE parameters, loopback listener, sign-in URL.
   * @param {string} provider - provider route.
   * @returns {Promise<{ authUrl: string, redirectUri: string, listening: boolean, warning?: string }>} what the page shows.
   */
  async begin(provider) {
    if (!PROVIDERS.includes(provider)) throw new Error(`Unknown provider route: ${provider}`)
    this.recentAttempts(provider)
    this.cancel(provider)
    this.flowErrors.delete(provider)
    if (provider === 'kimi') return await this.beginDevice(provider)
    const settings = this.settings(provider)
    if (settings.clientId === '') {
      throw new Error(`Set the OAuth Client ID for ${PROVIDER_LABELS[provider]} in this page first.`)
    }
    const verifier = crypto.randomBytes(32).toString('base64url')
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url')
    const state = crypto.randomBytes(16).toString('hex')
    // Claude's browser callback is remote-hosted: the page shows a code to
    // paste, which works even when the browser routes localhost through a proxy.
    const copyCode = provider === 'claude'
    const redirectUri = copyCode ? CLAUDE_COPY_CODE_REDIRECT_URI : redirectUriOf(settings)

    let authUrl
    {
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: settings.clientId,
        redirect_uri: redirectUri,
        scope: settings.scopes,
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
      })
      if (provider === 'chatgpt') {
        params.set('id_token_add_organizations', 'true')
        params.set('codex_cli_simplified_flow', 'true')
      } else if (provider === 'claude') {
        params.set('code', 'true')
      } else {
        params.set('access_type', 'offline')
        params.set('prompt', 'consent')
      }
      authUrl = `${settings.authUrl}?${params.toString()}`
    }

    const attempt = {
      provider,
      state,
      verifier,
      redirectUri,
      authUrl,
      createdAt: Date.now(),
      warning: undefined,
      server: undefined,
    }
    if (!copyCode) {
      const server = http.createServer((req, res) => { void this.handleCallback(attempt, req, res) })
      try {
        await listen(server, settings.callbackPort)
      } catch (error) {
        attempt.warning = `The loopback listener could not open port ${settings.callbackPort} (`
          + `${error instanceof Error ? error.message : String(error)}). Finish the sign-in in the browser and paste `
          + 'the final callback URL here.'
      }
      attempt.server = server
    }
    this.pending.set(provider, attempt)
    const timer = setTimeout(() => {
      this.timers.delete(timer)
      if (this.pending.get(provider) === attempt) this.cancel(provider)
    }, ATTEMPT_TIMEOUT_MS)
    timer.unref?.()
    this.timers.add(timer)

    return {
      authUrl,
      redirectUri,
      listening: attempt.warning === undefined,
      ...attempt.warning === undefined ? {} : { warning: attempt.warning },
    }
  }

  /**
   * Start Kimi's RFC 8628 device authorization. The browser opens the
   * verification page and the Host polls the token endpoint until the account
   * approves the code.
   * @param {string} provider - provider route.
   * @returns {Promise<object>} the verification URL and user code for the page.
   */
  async beginDevice(provider) {
    const settings = this.settings(provider)
    const proxy = await this.proxy(provider)
    const response = await this.transport.fetch(proxy, `${settings.authUrl.replace(/\/+$/, '')}/api/oauth/device_authorization`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
        ...this.kimiHeaders(),
      },
      body: new URLSearchParams({ client_id: settings.clientId }).toString(),
    })
    const text = await response.text()
    if (!response.ok) throw new Error(`Device authorization failed (HTTP ${response.status}): ${text.slice(0, 400)}`)
    let data
    try {
      data = JSON.parse(text)
    } catch {
      throw new Error('Device authorization returned a non-JSON body.')
    }
    if (typeof data.device_code !== 'string' || typeof data.user_code !== 'string'
      || typeof data.verification_uri !== 'string') {
      throw new Error('Device authorization response is missing device_code, user_code, or verification_uri.')
    }
    const attempt = {
      provider,
      device: true,
      deviceCode: data.device_code,
      userCode: data.user_code,
      authUrl: this.kimiVerificationUrl(
        typeof data.verification_uri_complete === 'string' ? data.verification_uri_complete : data.verification_uri,
      ),
      redirectUri: '',
      intervalSeconds: Number.isFinite(data.interval) && data.interval > 0 ? data.interval : 5,
      createdAt: Date.now(),
      expiresAt: Date.now() + (Number.isFinite(data.expires_in) && data.expires_in > 0 ? data.expires_in : 900) * 1000,
    }
    this.pending.set(provider, attempt)
    this.scheduleDevicePoll(attempt)
    return {
      authUrl: attempt.authUrl,
      redirectUri: '',
      listening: true,
      device: true,
      userCode: attempt.userCode,
    }
  }

  /** Poll one device attempt until it completes, fails, or expires. */
  scheduleDevicePoll(attempt) {
    const poll = async () => {
      if (this.pending.get(attempt.provider) !== attempt) return
      if (Date.now() >= attempt.expiresAt) {
        this.pending.delete(attempt.provider)
        this.flowErrors.set(attempt.provider, 'The device code expired. Start sign-in again.')
        return
      }
      const settings = this.settings(attempt.provider)
      try {
        const proxy = await this.proxy(attempt.provider)
        const response = await this.transport.fetch(proxy, settings.tokenUrl, {
          method: 'POST',
          headers: {
            'content-type': 'application/x-www-form-urlencoded',
            accept: 'application/json',
            ...this.kimiHeaders(),
          },
          body: new URLSearchParams({
            client_id: settings.clientId,
            device_code: attempt.deviceCode,
            grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          }).toString(),
        })
        const text = await response.text()
        let data = {}
        try {
          data = JSON.parse(text)
        } catch {
          // A gateway error page is reported below through the status code.
        }
        if (response.ok && typeof data.access_token === 'string') {
          await writeToken(this.ctx, attempt.provider, tokenRecord(attempt.provider, data))
          this.pending.delete(attempt.provider)
          this.flowErrors.delete(attempt.provider)
          return
        }
        if (data.error === 'authorization_pending') {
          this.scheduleDevicePoll(attempt)
          return
        }
        if (data.error === 'slow_down') {
          attempt.intervalSeconds += 5
          this.scheduleDevicePoll(attempt)
          return
        }
        this.pending.delete(attempt.provider)
        this.flowErrors.set(attempt.provider, data.error_description
          ?? data.error
          ?? `Device token request failed (HTTP ${response.status}).`)
      } catch (error) {
        this.pending.delete(attempt.provider)
        this.flowErrors.set(attempt.provider, error instanceof Error ? error.message : String(error))
      }
    }
    const timer = setTimeout(() => { void poll() }, attempt.intervalSeconds * 1000)
    timer.unref?.()
    this.timers.add(timer)
  }

  /** Answer the browser redirect, exchange the code, and settle the attempt. */
  async handleCallback(attempt, req, res) {
    if (this.pending.get(attempt.provider) !== attempt) {
      res.writeHead(410).end('This sign-in attempt is no longer active.')
      return
    }
    let url
    try {
      url = new URL(req.url ?? '/', 'http://localhost')
    } catch {
      res.writeHead(400).end('Bad request')
      return
    }
    if (url.pathname !== new URL(attempt.redirectUri).pathname) {
      res.writeHead(404).end('Not found')
      return
    }
    const error = url.searchParams.get('error')
    if (error !== null) {
      res.writeHead(400, { 'content-type': 'text/html; charset=utf-8' })
      res.end(callbackPage(false, `The identity provider returned: ${error}`))
      this.cancel(attempt.provider)
      return
    }
    const code = url.searchParams.get('code')
    if (code === null || url.searchParams.get('state') !== attempt.state) {
      res.writeHead(400, { 'content-type': 'text/html; charset=utf-8' })
      res.end(callbackPage(false, 'The callback did not carry a matching code and state.'))
      return
    }
    try {
      await this.exchange(attempt.provider, code, attempt)
      attempt.completedAt = Date.now()
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(callbackPage(true, `${PROVIDER_LABELS[attempt.provider]} is connected.`))
    } catch (exchangeError) {
      res.writeHead(500, { 'content-type': 'text/html; charset=utf-8' })
      res.end(callbackPage(false, exchangeError instanceof Error ? exchangeError.message : String(exchangeError)))
    } finally {
      this.cancel(attempt.provider, attempt.completedAt !== undefined)
    }
  }

  /**
   * Finish a sign-in from a pasted callback URL or raw authorization code.
   *
   * A URL may arrive after the loopback listener already completed the same
   * attempt (the browser shows the connected page and the user pastes the URL
   * anyway), or after a newer attempt replaced it. Recently settled attempts
   * are therefore resolved by their state instead of failing outright.
   * @param {string} provider - provider route.
   * @param {string} input - the URL from the browser bar or a bare code.
   */
  async completeManual(provider, input) {
    const trimmed = String(input ?? '').trim()
    if (trimmed === '') throw new Error('Paste the callback URL from the browser, or the authorization code.')
    let code = trimmed
    let state
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      let url
      try {
        url = new URL(trimmed)
      } catch {
        throw new Error('The pasted value is not a valid callback URL.')
      }
      state = url.searchParams.get('state') ?? undefined
      code = url.searchParams.get('code') ?? ''
    } else if (provider === 'claude' && trimmed.includes('#')) {
      const [rawCode, rawState] = trimmed.split('#', 2)
      code = rawCode
      state = rawState
    }
    if (code === '') throw new Error('The value does not contain an authorization code.')

    const pending = this.pending.get(provider)
    if (pending?.device === true) {
      throw new Error(`${PROVIDER_LABELS[provider]} uses a device code; open the verification page and approve it there.`)
    }
    let attempt = pending !== undefined && (state === undefined || state === pending.state) ? pending : undefined
    let historical = false
    if (attempt === undefined && state !== undefined) {
      const known = this.recentAttempts(provider).find(record => record.state === state)
      if (known !== undefined) {
        attempt = known
        historical = true
      }
    }
    if (attempt === undefined) {
      const token = await readToken(this.ctx, provider)
      if (pending !== undefined) {
        throw new Error('This callback URL belongs to a different sign-in attempt. '
          + 'Copy the link from the current attempt shown above, or cancel it and start again.')
      }
      if (token !== undefined) {
        throw new OAuthFlowError(
          'You are already signed in for this provider. Start a new sign-in to replace the stored tokens.',
          'already-connected',
        )
      }
      throw new Error('No sign-in is in progress. Click "Sign in" to start a new one.')
    }

    // The loopback listener already exchanged this very attempt: report the
    // stored connection instead of redeeming the same code twice.
    if (historical && attempt.completed === true) {
      const token = await readToken(this.ctx, provider)
      if (token !== undefined) {
        this.recent.delete(provider)
        if (pending !== undefined) this.cancel(provider)
        return token
      }
    }

    try {
      const record = await this.exchange(provider, code, attempt)
      if (historical) this.recent.delete(provider)
      if (pending !== undefined) this.cancel(provider, true)
      return record
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (/invalid_grant|already (?:used|redeemed)|expired/i.test(message)) {
        const token = await readToken(this.ctx, provider)
        if (token !== undefined) {
          throw new OAuthFlowError(
            'This authorization code cannot be redeemed (it was already used or has expired). '
              + 'A valid token is stored, so the provider is already connected; start a new sign-in to replace it.',
            'already-connected',
          )
        }
      }
      throw error
    }
  }

  /** Exchange one authorization code for tokens and commit them. */
  async exchange(provider, code, attempt) {
    const settings = this.settings(provider)
    const secrets = await readSecrets(this.ctx)
    const proxy = proxySettingsFor(provider, settings, secrets)
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: attempt.redirectUri,
      code_verifier: attempt.verifier,
      client_id: settings.clientId,
    })
    if (provider === 'gemini') {
      const clientSecret = this.geminiClientSecret(settings, secrets)
      if (clientSecret !== undefined) form.set('client_secret', clientSecret)
    }
    const body = provider === 'claude'
      ? JSON.stringify({
          grant_type: 'authorization_code',
          client_id: settings.clientId,
          code,
          state: attempt.state,
          redirect_uri: attempt.redirectUri,
          code_verifier: attempt.verifier,
        })
      : form.toString()
    const response = await this.transport.fetch(proxy, settings.tokenUrl, {
      method: 'POST',
      headers: {
        'content-type': provider === 'claude' ? 'application/json' : 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body,
    })
    const text = await response.text()
    if (!response.ok) {
      throw new Error(`Token exchange failed (HTTP ${response.status}): ${text.slice(0, 400)}`)
    }
    let payload
    try {
      payload = JSON.parse(text)
    } catch {
      throw new Error(`Token exchange returned a non-JSON body: ${text.slice(0, 200)}`)
    }
    if (typeof payload.access_token !== 'string') {
      throw new Error('Token exchange returned no access_token.')
    }
    const record = tokenRecord(provider, payload)
    await writeToken(this.ctx, provider, record)
    if (provider === 'gemini') void this.discoverGeminiProject(record)
    return record
  }

  /**
   * Resolve and store the Google Cloud project the Code Assist API reports for
   * this sign-in, so the settings page never needs it typed in.
   * @param {object} token - a usable Gemini token record.
   */
  async discoverGeminiProject(token) {
    const settings = this.settings('gemini')
    if (settings.projectId !== '') return
    try {
      const proxy = await this.proxy('gemini')
      const base = settings.apiBaseUrl.replace(/\/+$/, '')
      const response = await this.transport.fetch(proxy, `${base}:loadCodeAssist`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          authorization: `Bearer ${token.accessToken}`,
        },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(15_000),
      })
      if (!response.ok) return
      const data = await response.json().catch(() => undefined)
      const { project, notice } = codeAssistStatus(data)
      if (notice === undefined) this.notices.delete('gemini')
      else this.notices.set('gemini', notice)
      if (project === '') return
      const editor = this.ctx.get('configEditor')
      const entry = this.ctx.fiber?.entry
      if (editor === undefined || entry === undefined) return
      await editor.edit(entry, current => ({ ...current, geminiProjectId: project }))
      this.notices.delete('gemini')
    } catch {
      // Discovery is best-effort; an empty project keeps the account default.
    }
  }

  /**
   * Refresh one provider's access token from its stored refresh token.
   * Concurrent callers share one in-flight refresh so a rotated refresh token
   * is never consumed twice.
   * @param {string} provider - provider route.
   * @returns {Promise<object>} the stored, JSON-safe token payload.
   */
  refresh(provider) {
    const running = this.refreshing.get(provider)
    if (running !== undefined) return running
    const task = this.refreshNow(provider).finally(() => {
      if (this.refreshing.get(provider) === task) this.refreshing.delete(provider)
    })
    this.refreshing.set(provider, task)
    return task
  }

  /** The actual refresh exchange behind the per-provider lock. */
  async refreshNow(provider) {
    const current = await readToken(this.ctx, provider)
    if (current === undefined) throw new Error(`Sign in to ${PROVIDER_LABELS[provider]} first.`)
    if (current.refreshToken === undefined) {
      throw new Error(`The stored ${PROVIDER_LABELS[provider]} sign-in has no refresh token; sign in again.`)
    }
    const settings = this.settings(provider)
    const secrets = await readSecrets(this.ctx)
    const proxy = proxySettingsFor(provider, settings, secrets)
    const form = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: current.refreshToken,
      client_id: settings.clientId,
    })
    if (provider === 'gemini') {
      const clientSecret = this.geminiClientSecret(settings, secrets)
      if (clientSecret !== undefined) form.set('client_secret', clientSecret)
    }
    const body = provider === 'claude'
      ? JSON.stringify({
          grant_type: 'authorization_code',
          client_id: settings.clientId,
          code,
          state: attempt.state,
          redirect_uri: attempt.redirectUri,
          code_verifier: attempt.verifier,
        })
      : form.toString()
    const response = await this.transport.fetch(proxy, settings.tokenUrl, {
      method: 'POST',
      headers: {
        'content-type': provider === 'claude' ? 'application/json' : 'application/x-www-form-urlencoded',
        accept: 'application/json',
        ...provider === 'kimi' ? this.kimiHeaders() : {},
      },
      body,
    })
    const text = await response.text()
    if (!response.ok) {
      throw new Error(`Token refresh failed (HTTP ${response.status}): ${text.slice(0, 400)}`)
    }
    let payload
    try {
      payload = JSON.parse(text)
    } catch {
      throw new Error('Token refresh returned a non-JSON body.')
    }
    if (typeof payload.access_token !== 'string') throw new Error('Token refresh returned no access_token.')
    const refreshed = tokenRecord(provider, payload)
    const merged = {
      ...current,
      ...refreshed,
      refreshToken: refreshed.refreshToken ?? current.refreshToken,
      idToken: refreshed.idToken ?? current.idToken,
      email: refreshed.email ?? current.email,
      accountId: refreshed.accountId ?? current.accountId,
    }
    return await writeToken(this.ctx, provider, merged)
  }

  /**
   * The access token a model request must send, refreshed when it is near expiry.
   * @param {string} provider - provider route.
   * @returns {Promise<object>} the usable token record.
   * @throws {LlmError} with code `AUTH` when the route is signed out or refresh fails.
   */
  async getValidToken(provider) {
    const token = await readToken(this.ctx, provider)
    if (token !== undefined && provider === 'gemini' && this.settings('gemini').projectId === ''
      && this.geminiProjectChecked !== true) {
      this.geminiProjectChecked = true
      void this.discoverGeminiProject(token)
    }
    if (token === undefined) {
      throw new LlmError(
        `Sign in to ${PROVIDER_LABELS[provider]} on the OAuth models plugin page to use this provider.`,
        'AUTH',
      )
    }
    if (!needsRefresh(token)) return token
    if (token.refreshToken === undefined) {
      throw new LlmError(
        `The ${PROVIDER_LABELS[provider]} session expired and has no refresh token; sign in again on the plugin page.`,
        'AUTH',
      )
    }
    try {
      return await this.refresh(provider)
    } catch (error) {
      throw new LlmError(
        `Could not refresh the ${PROVIDER_LABELS[provider]} sign-in: `
          + (error instanceof Error ? error.message : String(error)),
        'AUTH',
        { cause: error },
      )
    }
  }

  /** Forget one provider's tokens. */
  async signOut(provider) {
    this.cancel(provider)
    await clearToken(this.ctx, provider)
  }

  /** The waiting sign-in attempt for one provider, in client-safe form. */
  attemptOf(provider) {
    const attempt = this.pending.get(provider)
    if (attempt === undefined) return null
    return {
      startedAt: attempt.createdAt,
      authUrl: attempt.authUrl,
      redirectUri: attempt.redirectUri,
      listening: attempt.warning === undefined,
      ...attempt.device === true ? { device: true, userCode: attempt.userCode } : {},
      ...attempt.warning === undefined ? {} : { warning: attempt.warning },
    }
  }

  /** Remove records an earlier experimental chat route left in the credential store. */
  async cleanupRemovedChatRoute() {
    try {
      const credentials = credentialsOf(this.ctx)
      for (const key of REMOVED_CHAT_RECORDS) await credentials.deleteRecord(key)
    } catch {
      // A deployment without a writable store keeps nothing to clean.
    }
  }

  /** Client-safe sign-in status for both providers. */
  async status() {
    const secrets = await readSecrets(this.ctx)
    const result = {}
    for (const provider of PROVIDERS) {
      let token
      try {
        token = await readToken(this.ctx, provider)
      } catch {
        token = undefined
      }
      result[provider] = {
        signedIn: token !== undefined,
        ...token?.email === undefined ? {} : { email: token.email },
        ...token?.expiresAt === undefined ? {} : { expiresAt: token.expiresAt },
        expired: token !== undefined && token.expiresAt <= Date.now(),
        hasRefreshToken: token?.refreshToken !== undefined,
        ...this.refreshErrors.has(provider) ? { refreshError: this.refreshErrors.get(provider) } : {},
        ...this.notices.has(provider) ? { notice: this.notices.get(provider) } : {},
        ...this.flowErrors.has(provider) ? { flowError: this.flowErrors.get(provider) } : {},
        secrets: {
          proxyPassword: typeof secrets[proxyPasswordKey(provider)] === 'string'
            || typeof secrets.proxyPassword === 'string',
          ...provider === 'gemini'
            ? { geminiClientSecret: typeof secrets.geminiClientSecret === 'string' }
            : {},
        },
      }
    }
    return result
  }

  /**
   * Probe the sign-in endpoint through a provider's outbound route.
   * @param {string} provider - provider route.
   * @param {{ proxyMode?: string, proxyUrl?: string, proxyUsername?: string }} [overrides] - unsaved page values to test instead of the stored ones.
   * @returns {Promise<object>} probe facts, or the failure and the route it took.
   */
  async testProxy(provider, overrides) {
    const settings = { ...this.settings(provider) }
    const overridePassword = overrides !== null && typeof overrides === 'object'
      && typeof overrides.proxyPassword === 'string' && overrides.proxyPassword !== ''
      ? overrides.proxyPassword
      : undefined
    if (overrides !== null && typeof overrides === 'object') {
      if (PROXY_MODES.includes(overrides.proxyMode)) settings.proxyMode = overrides.proxyMode
      if (typeof overrides.proxyUrl === 'string') settings.proxyUrl = overrides.proxyUrl.trim()
      if (typeof overrides.proxyUsername === 'string') settings.proxyUsername = overrides.proxyUsername.trim()
    }
    const secrets = await readSecrets(this.ctx)
    const proxy = proxySettingsFor(provider, settings, secrets)
    if (overridePassword !== undefined && proxy.mode === 'custom') proxy.password = overridePassword
    return await this.probe(proxy, PROBE_URLS[provider])
  }

  /**
   * Probe the shared proxy itself, using the page's unsaved values when given.
   * @param {{ proxyUrl?: string, proxyUsername?: string, proxyPassword?: string }} [overrides] - current page values.
   * @returns {Promise<object>} probe facts, or the failure and the route it took.
   */
  async testGlobalProxy(overrides) {
    const values = this.values()
    const settings = {
      proxyMode: 'global',
      proxyUrl: (typeof overrides?.proxyUrl === 'string' ? overrides.proxyUrl : String(values.globalProxyUrl ?? '')).trim(),
      proxyUsername: (typeof overrides?.proxyUsername === 'string' ? overrides.proxyUsername : String(values.globalProxyUsername ?? '')).trim(),
    }
    const target = 'https://auth.openai.com/.well-known/openid-configuration'
    if (settings.proxyUrl === '') {
      return { ok: false, latencyMs: 0, target, route: 'not configured', error: 'Set the shared proxy URL first.' }
    }
    const secrets = await readSecrets(this.ctx)
    const proxy = proxySettingsFor('chatgpt', settings, secrets)
    if (typeof overrides?.proxyPassword === 'string' && overrides.proxyPassword !== '' && proxy.mode === 'custom') {
      proxy.password = overrides.proxyPassword
    }
    return await this.probe(proxy, target)
  }

  /**
   * Send one connectivity probe through a resolved route.
   * @param {object} proxy - transport proxy choice.
   * @param {string} target - URL to request.
   * @returns {Promise<object>} status, latency, route, and any failure.
   */
  async probe(proxy, target) {
    const started = Date.now()
    try {
      const response = await this.transport.fetch(proxy, target, {
        method: 'GET',
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(20_000),
      })
      const latencyMs = Date.now() - started
      try {
        await response.body?.cancel()
      } catch {
        // The body may already be unreadable; the probe status is what matters.
      }
      return {
        ok: response.ok,
        status: response.status,
        latencyMs,
        target,
        route: describeProxy(proxy),
      }
    } catch (error) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        target,
        route: describeProxy(proxy),
        error: describeError(error),
      }
    }
  }

  /**
   * Move a shared proxy password written by an earlier build into the two
   * per-provider records, so the page reports what is actually used.
   */
  async migrateLegacyProxyPassword() {
    try {
      const secrets = await readSecrets(this.ctx)
      const legacy = secrets.proxyPassword
      if (typeof legacy !== 'string' || legacy === '') return
      await writeSecrets(this.ctx, {
        chatgptProxyPassword: secrets.chatgptProxyPassword ?? legacy,
        geminiProxyPassword: secrets.geminiProxyPassword ?? legacy,
        proxyPassword: null,
      })
    } catch {
      // A deployment without a writable credential store keeps reading the
      // legacy value through the fallback.
    }
  }

  /** Remember a settled attempt so a late paste of its callback URL can resolve. */
  remember(attempt, completed) {
    if (attempt === undefined || typeof attempt.state !== 'string') return
    const records = this.recentAttempts(attempt.provider)
      .filter(record => record.state !== attempt.state)
    records.push({
      provider: attempt.provider,
      state: attempt.state,
      verifier: attempt.verifier,
      redirectUri: attempt.redirectUri,
      createdAt: attempt.createdAt,
      completed: completed === true,
    })
    while (records.length > 3) records.shift()
    this.recent.set(attempt.provider, records)
  }

  /** Recently settled attempts for one provider, oldest first. */
  recentAttempts(provider) {
    const cutoff = Date.now() - ATTEMPT_RETENTION_MS
    const records = (this.recent.get(provider) ?? []).filter(record => record.createdAt >= cutoff)
    this.recent.set(provider, records)
    return records
  }

  /**
   * Withdraw one running attempt and close its listener.
   * @param {string} provider - provider route.
   * @param {boolean} [completed] - whether the attempt stored a token.
   */
  cancel(provider, completed = false) {
    const attempt = this.pending.get(provider)
    if (attempt === undefined) return
    this.pending.delete(provider)
    this.remember(attempt, completed)
    try {
      attempt.server?.close()
    } catch {
      // A listener that already closed owns nothing.
    }
  }

  /** Withdraw every attempt and clear timers. */
  dispose() {
    for (const provider of [...this.pending.keys()]) this.cancel(provider)
    for (const timer of this.timers) clearTimeout(timer)
    this.timers.clear()
    this.refreshing.clear()
    this.recent.clear()
  }
}
