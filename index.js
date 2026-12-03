/**
 * OAuth models: ChatGPT and Gemini subscription accounts registered as native
 * DSH model providers.
 *
 * The Host half registers one `llm` adapter per provider route, declares both
 * routes in the configurable-provider directory, and serves the settings page's
 * JSON API. Sign-in tokens live in credential records; the page itself is a
 * `plugins.bundle.config` contribution registered by the browser half.
 */
import {
  Config,
  PROVIDERS,
  PROVIDER_LABELS,
  providerSettings,
  snapshot,
} from './host/config.js'
import { registerApiRoutes } from './host/api.js'
import { ChatGptAdapter } from './host/adapters/chatgpt.js'
import { ClaudeAdapter } from './host/adapters/claude.js'
import { GeminiAdapter } from './host/adapters/gemini.js'
import { KimiAdapter } from './host/adapters/kimi.js'
import { OAuthManager } from './host/oauth.js'
import { Transport } from './host/transport.js'

export const name = 'oauth-models'
export const inject = ['llm']
export { Config }

/**
 * Mount the plugin.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {ReturnType<typeof snapshot>} config - validated plugin configuration.
 */
export function apply(ctx, config) {
  const transport = new Transport()
  const auth = new OAuthManager({ ctx, config, transport })
  const adapters = {
    chatgpt: new ChatGptAdapter({ config, auth, transport }),
    claude: new ClaudeAdapter({ config, auth, transport }),
    kimi: new KimiAdapter({ config, auth, transport }),
    gemini: new GeminiAdapter({ config, auth, transport }),
  }
  /** Live adapter registrations, one per enabled provider route. */
  const registrations = new Map()

  const warn = (message, error) => {
    try {
      ctx.logger?.warn?.(message, error)
    } catch {
      // Logging must never break a settings change.
    }
  }

  const setEnabled = (provider, enabled) => {
    const handle = registrations.get(provider)
    if (enabled && handle === undefined) {
      registrations.set(provider, ctx.llm.registerAdapter([provider], adapters[provider]))
      return
    }
    if (!enabled && handle !== undefined) {
      registrations.delete(provider)
      try {
        handle()
      } catch (error) {
        warn(`oauth-models: could not withdraw the ${provider} provider route`, error)
      }
    }
  }

  /** Follow the current configuration: route registration and catalog changes. */
  const sync = () => {
    const values = snapshot(config)
    for (const provider of PROVIDERS) {
      setEnabled(provider, providerSettings(values, provider).enabled)
      ctx.emit('llm/models-updated', provider)
    }
  }

  // Both routes stay in the directory even while switched off, so the Models
  // page can show them and the user can turn them back on.
  const settingsNs = ctx.fiber?.entry?.options.id ?? name
  ctx.llm.registerConfigurableProviders(PROVIDERS.map(provider => ({
    provider,
    displayName: `${PROVIDER_LABELS[provider]} (subscription)`,
    settingsNs,
    settingsPath: [],
    nativeAuth: { env: [], oauth: true },
  })))

  // This plugin ships its own page, so the Models page shows no generated form
  // for the namespace.
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })

  // The settings page talks to the Host through this same-origin API.
  ctx.inject(['webServer'], (child) => {
    child.effect(() => registerApiRoutes(ctx, child.webServer, { auth, config }), 'oauth-models: settings API')
  })

  ctx.effect(() => () => {
    auth.dispose()
    void transport.dispose()
  }, 'oauth-models: sign-in and transport lifetime')

  ctx.on('loader/volatile-update', () => {
    try {
      sync()
    } catch (error) {
      warn('oauth-models: could not apply the changed configuration', error)
    }
  })

  sync()
  void auth.migrateLegacyProxyPassword()
  void auth.cleanupRemovedChatRoute()
}
