/**
 * Process-wide DSH proxy policy managed from this plugin's settings page.
 *
 * The official http-proxy package owns the global undici dispatcher. This
 * manager layers the saved UI policy over the launch environment and replaces
 * that layer serially when volatile settings change. A selected policy with no
 * usable URL installs an unreachable sentinel instead of falling back to the
 * environment or a direct connection.
 */
import { installProxyFromEnvironment } from '@deepseek-ai/dsh-http-proxy'
import { GLOBAL_PROXY_PASSWORD_KEY } from './proxy-choice.js'
import { readSecrets } from './secrets.js'
import { globalProxyEnvironment, globalProxySettings } from './global-proxy-policy.js'

export class GlobalProxyManager {
  constructor({ ctx, values, report }) {
    this.ctx = ctx
    this.values = values
    this.report = report
    this.disposeCurrent = undefined
    this.queue = Promise.resolve()
    this.closed = false
    this.revision = 0
  }

  /** Replace the active process-wide layer with the latest saved policy. */
  sync() {
    const revision = ++this.revision
    this.queue = this.queue.then(async () => {
      if (this.closed || revision !== this.revision) return
      const settings = globalProxySettings(this.values())
      const secrets = await readSecrets(this.ctx)
      const password = typeof secrets[GLOBAL_PROXY_PASSWORD_KEY] === 'string'
        ? secrets[GLOBAL_PROXY_PASSWORD_KEY]
        : ''
      // Restore the launcher's layer before resolving the replacement. This
      // prevents nested installs from restoring stale plugin settings later.
      if (this.disposeCurrent !== undefined) {
        await this.disposeCurrent()
        this.disposeCurrent = undefined
      }
      if (settings.enabled !== true) return
      this.disposeCurrent = await installProxyFromEnvironment(
        globalProxyEnvironment(settings, password),
        message => this.report?.(message),
        { allowH2: false },
      )
    })
    return this.queue
  }

  /** Restore the launch policy and close the plugin-owned dispatcher. */
  dispose() {
    this.closed = true
    this.revision += 1
    this.queue = this.queue.then(async () => {
      if (this.disposeCurrent !== undefined) await this.disposeCurrent()
      this.disposeCurrent = undefined
    })
    return this.queue
  }
}
