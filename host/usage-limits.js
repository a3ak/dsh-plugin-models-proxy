/**
 * ChatGPT subscription limit facts: parse the backend's `usage_limit_reached`
 * body, clamp the auto-resume delay, and describe one limit for a user-facing
 * error. Pure functions, so the adapter and the page share one interpretation.
 */

/** Random delay added after the reset instant before an automatic continuation. */
export const AUTO_RESUME_DELAY_MIN_SECONDS = 5
export const AUTO_RESUME_DELAY_MAX_SECONDS = 15

/** Instruction sent when an automatic continuation fires. */
export const AUTO_RESUME_DEFAULT_PROMPT = 'продолжи'

/** Backend codes that mean the subscription window is exhausted. */
const LIMIT_CODES = /usage_limit_reached|usage_not_included|rate_limit_exceeded/i

/** One finite number, or undefined for anything else. */
function finite(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

/**
 * Pick the delay the user does not choose: a whole number of seconds in the
 * supported range, drawn per continuation.
 * @param {() => number} random - sample in the inclusive zero-to-one range.
 * @returns {number} 5 through 15 seconds.
 */
export function randomDelaySeconds(random = Math.random) {
  const span = AUTO_RESUME_DELAY_MAX_SECONDS - AUTO_RESUME_DELAY_MIN_SECONDS + 1
  const sample = Math.min(0.999999, Math.max(0, Number(random()) || 0))
  return AUTO_RESUME_DELAY_MIN_SECONDS + Math.floor(sample * span)
}

/** Trim a configured continuation prompt, falling back to the default. */
export function clampPrompt(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text === '' ? AUTO_RESUME_DEFAULT_PROMPT : text.slice(0, 500)
}

/**
 * Parse one provider error body.
 * @param {string} body - raw HTTP response text.
 * @returns {{ type: string, message: string, planType?: string, resetsAt?: number,
 *   resetsInSeconds?: number, windowMinutes?: number } | undefined} the limit fact,
 *   or undefined when the body is not a subscription limit.
 */
export function parseUsageLimit(body) {
  if (typeof body !== 'string' || body.trim() === '') return undefined
  let parsed
  try {
    parsed = JSON.parse(body)
  } catch {
    return undefined
  }
  const error = parsed?.error
  if (error === null || typeof error !== 'object') return undefined
  const type = String(error.type ?? error.code ?? '')
  if (!LIMIT_CODES.test(type)) return undefined
  const resetsAtSeconds = finite(error.resets_at)
  const resetsInSeconds = finite(error.resets_in_seconds)
  const windowMinutes = finite(error.limit_window_minutes)
  const now = Date.now()
  return {
    type,
    message: typeof error.message === 'string' && error.message.trim() !== ''
      ? error.message.trim()
      : 'The usage limit has been reached',
    ...typeof error.plan_type === 'string' && error.plan_type.trim() !== ''
      ? { planType: error.plan_type.trim() }
      : {},
    ...resetsAtSeconds !== undefined
      ? { resetsAt: Math.round(resetsAtSeconds * 1000) }
      : resetsInSeconds !== undefined
        ? { resetsAt: now + Math.round(resetsInSeconds * 1000) }
        : {},
    ...resetsInSeconds !== undefined ? { resetsInSeconds: Math.round(resetsInSeconds) } : {},
    ...windowMinutes !== undefined ? { windowMinutes: Math.round(windowMinutes) } : {},
  }
}

/**
 * The instant an automatic continuation may run: the reset moment plus the
 * configured delay, never in the past.
 * @param {{ resetsAt?: number }} limit - parsed limit.
 * @param {number} delaySeconds - clamped delay.
 * @param {number} now - wall clock in epoch milliseconds.
 * @returns {number} epoch milliseconds.
 */
export function resumeAt(limit, delaySeconds, now) {
  const delay = Number.isFinite(delaySeconds) ? Math.max(0, Math.round(delaySeconds)) : 0
  const reset = Number.isFinite(limit?.resetsAt) ? limit.resetsAt : now
  const scheduled = reset + delay * 1000
  // A reset already in the past still waits the delay, never fires instantly.
  return scheduled > now ? scheduled : now + delay * 1000
}

/** Compact remaining time, e.g. `4h 21m` or `2m 10s`. */
export function formatRemaining(ms) {
  const total = Math.max(0, Math.round(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}

/**
 * Describe one limit for the model error the user sees.
 * @param {string} label - provider display name.
 * @param {object} limit - parsed limit.
 * @param {number | undefined} scheduledAt - planned automatic continuation.
 * @param {number} now - wall clock in epoch milliseconds.
 * @returns {string} one sentence naming plan, window, reset, and continuation.
 */
export function describeLimit(label, limit, scheduledAt, now = Date.now()) {
  const parts = [`${label} usage limit reached`]
  if (limit.planType !== undefined) parts.push(`(${limit.planType} plan)`)
  if (limit.windowMinutes !== undefined) parts.push(`window ${limit.windowMinutes} min`)
  if (limit.resetsAt !== undefined) {
    parts.push(`resets at ${new Date(limit.resetsAt).toLocaleString()} (in ${formatRemaining(limit.resetsAt - now)})`)
  }
  if (scheduledAt !== undefined) {
    parts.push(`automatic continuation scheduled at ${new Date(scheduledAt).toLocaleTimeString()}`)
  }
  return `${parts.join('; ')}.`
}
