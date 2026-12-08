/**
 * ChatGPT rate-limit headers.
 *
 * Every Codex response may carry `x-codex-primary-*` for the short window
 * (five hours) and `x-codex-secondary-*` for the long one (a week). Reading
 * them after a model call keeps the page's quota cards current without asking
 * the provider for anything extra.
 */

/** Header names per window. */
const HEADERS = {
  primary: {
    usedPercent: 'x-codex-primary-used-percent',
    windowMinutes: 'x-codex-primary-window-minutes',
    resetAt: 'x-codex-primary-reset-at',
  },
  secondary: {
    usedPercent: 'x-codex-secondary-used-percent',
    windowMinutes: 'x-codex-secondary-window-minutes',
    resetAt: 'x-codex-secondary-reset-at',
  },
}

/** Read one non-negative integer header, or undefined when it is absent or malformed. */
function integerHeader(headers, name) {
  const raw = headers.get(name)
  if (raw === null || raw === undefined || String(raw).trim() === '') return undefined
  const value = Number(raw)
  return Number.isFinite(value) ? Math.trunc(value) : undefined
}

/**
 * Parse one window's headers.
 * @param {object} headers - a fetch `Headers`-like object.
 * @param {{ usedPercent: string, windowMinutes: string, resetAt: string }} names - header names.
 * @returns {{ usedPercent: number, windowMinutes?: number, resetsAt?: number } | undefined} the window, if the percent is present.
 */
function parseWindow(headers, names) {
  const usedPercent = integerHeader(headers, names.usedPercent)
  if (usedPercent === undefined) return undefined
  const windowMinutes = integerHeader(headers, names.windowMinutes)
  const resetAt = integerHeader(headers, names.resetAt)
  return {
    usedPercent: Math.min(100, Math.max(0, usedPercent)),
    ...windowMinutes === undefined || windowMinutes <= 0 ? {} : { windowMinutes },
    ...resetAt === undefined || resetAt <= 0 ? {} : { resetsAt: resetAt * 1000 },
  }
}

/**
 * Read both quota windows from one response.
 * @param {object} headers - a fetch `Headers`-like object.
 * @returns {{ primary?: object, secondary?: object, updatedAt: number } | undefined} the windows, or undefined when the response carries neither.
 */
export function parseRateLimits(headers) {
  if (headers === null || headers === undefined || typeof headers.get !== 'function') return undefined
  const primary = parseWindow(headers, HEADERS.primary)
  const secondary = parseWindow(headers, HEADERS.secondary)
  if (primary === undefined && secondary === undefined) return undefined
  return {
    ...primary === undefined ? {} : { primary },
    ...secondary === undefined ? {} : { secondary },
    updatedAt: Date.now(),
  }
}

/** The latest quota windows seen in this process. */
export class RateLimitStore {
  constructor() {
    this.current = undefined
  }

  /**
   * Remember the windows carried by one response.
   * @param {object} headers - a fetch `Headers`-like object.
   * @returns {object | undefined} the merged windows.
   */
  ingest(headers) {
    const next = parseRateLimits(headers)
    if (next === undefined) return this.current
    this.current = { ...this.current, ...next, updatedAt: Date.now() }
    return this.current
  }

  /** The windows the page should render, or undefined before the first model call. */
  snapshot() {
    return this.current
  }
}
