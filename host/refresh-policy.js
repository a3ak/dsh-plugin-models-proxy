/**
 * When an access token must be renewed. Requests renew well before expiry, and
 * a periodic sweep keeps stored grants fresh without a model call, while the
 * manual refresh button stays available.
 */

/** Refresh this long before the recorded expiry. */
export const REFRESH_AHEAD_MS = 10 * 60_000

/** How often the background sweep checks stored grants. */
export const REFRESH_SWEEP_MS = 5 * 60_000

/**
 * Whether a stored token is close enough to expiry to renew now.
 * @param {{ expiresAt?: number }} token - stored token record.
 * @param {number} [now] - clock override for tests.
 * @returns {boolean} true when a refresh is due.
 */
export function needsRefresh(token, now = Date.now()) {
  const expiresAt = Number(token?.expiresAt)
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) return true
  return expiresAt - now <= REFRESH_AHEAD_MS
}
