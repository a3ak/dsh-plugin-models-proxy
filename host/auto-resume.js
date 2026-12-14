/**
 * Automatic continuation after a ChatGPT subscription limit.
 *
 * The adapter reports every provider failure here. A `usage_limit_reached`
 * body is remembered for display; when the user enabled automation, one timer
 * per Session is armed at the reset instant plus the configured delay, and it
 * submits the configured instruction back into that same Session through the
 * harness `sessionController.prompt` API — the same path the chat composer uses,
 * so the Session resumes exactly as if the user had typed it.
 *
 * Only the exact Session that hit the limit is continued, one pending entry per
 * Session, and nothing is armed while the switch is off. A hit inside a
 * subagent Session belongs to its root Session: subagent routing owns the
 * child identity, so `sessionController.prompt` refuses it, and the user-facing
 * chat is the root. A Session that already has a pending continuation is never
 * re-planned; repeat hits keep the first scheduled instant.
 */
import { randomUUID } from 'node:crypto'
import {
  clampPrompt,
  describeLimit,
  parseUsageLimit,
  randomDelaySeconds,
  resumeAt,
} from './usage-limits.js'

/** Automation switch and its prompt, read live from the plugin config. */
function automationSettings(values) {
  const read = typeof values === 'function' ? values() : values ?? {}
  return {
    enabled: read.autoResumeEnabled === true,
    prompt: clampPrompt(read.autoResumePrompt),
  }
}

/** Public, JSON-safe view of one pending continuation. */
function pendingView(entry) {
  return {
    sessionId: entry.sessionId,
    ...entry.viaSessionId === undefined ? {} : { viaSessionId: entry.viaSessionId },
    at: new Date(entry.at).toISOString(),
    prompt: entry.prompt,
    delaySeconds: entry.delaySeconds,
    state: entry.state,
    ...entry.error === undefined ? {} : { error: entry.error },
  }
}

export class AutoResume {
  /**
   * @param {{
   *   ctx: object,
   *   values: () => object,
   *   now?: () => number,
   *   random?: () => number,
   *   setTimer?: (callback: () => void, delayMs: number) => object,
   *   clearTimer?: (timer: object) => void,
   * }} options - plugin context, live config reader, and test hooks.
   */
  constructor({
    ctx, values, now = () => Date.now(), random = Math.random,
    setTimer = setTimeout, clearTimer = clearTimeout,
  }) {
    this.ctx = ctx
    this.values = values
    this.now = now
    this.random = random
    this.setTimer = setTimer
    this.clearTimer = clearTimer
    this.pending = new Map()
    this.last = undefined
    this.lastResume = undefined
    this.disposed = false
  }

  /** Current automation settings. */
  settings() {
    return automationSettings(this.values)
  }

  /**
   * Record one provider failure. Arms a continuation only for a subscription
   * limit that names a Session and only while the switch is on.
   * @param {unknown} sessionId - Session that issued the request; a subagent
   *   Session is attributed to its root Session.
   * @param {string} body - raw provider error body.
   * @returns {{ limit: object, scheduledAt?: number } | undefined} parsed fact.
   */
  ingest(sessionId, body) {
    const limit = parseUsageLimit(body)
    if (limit === undefined) return undefined
    const hasSession = typeof sessionId === 'string' && sessionId !== ''
    const rootId = hasSession ? this.rootSessionId(sessionId) : undefined
    this.last = {
      ...limit,
      sessionId: rootId,
      ...rootId === undefined || rootId === sessionId ? {} : { viaSessionId: sessionId },
      observedAt: this.now(),
    }
    const settings = this.settings()
    if (!settings.enabled || rootId === undefined || this.disposed) {
      return { limit: this.last }
    }
    const scheduledAt = this.arm(rootId, limit, settings, rootId === sessionId ? undefined : sessionId)
    return { limit: this.last, scheduledAt }
  }

  /**
   * The root Session a hit belongs to: walk `subagent` origins up through
   * `parentSession` headers. The issuing Session is live while its own call
   * runs, so the store lookup answers synchronously; anything unreadable
   * (no store, cold Session, a cycle) keeps the issuing id.
   * @param {string} sessionId - Session that issued the request.
   * @returns {string} the root Session id.
   */
  rootSessionId(sessionId) {
    try {
      const sessions = this.ctx.get?.('sessions')
      if (typeof sessions?.get !== 'function') return sessionId
      let current = sessionId
      const seen = new Set()
      while (!seen.has(current)) {
        seen.add(current)
        const header = sessions.get(current)?.header
        if (header?.origin !== 'subagent'
          || typeof header.parentSession !== 'string' || header.parentSession === '') break
        current = header.parentSession
      }
      return current
    } catch {
      return sessionId
    }
  }

  /**
   * Arm the continuation for one root Session, unless one is already pending:
   * a repeat hit (the same Session retrying, or a subagent hitting the same
   * limit) keeps the first scheduled instant instead of re-planning.
   * @returns {number} the scheduled instant (existing or newly armed).
   */
  arm(sessionId, limit, settings, viaSessionId) {
    const existing = this.pending.get(sessionId)
    if (existing !== undefined) return existing.at
    const delaySeconds = randomDelaySeconds(this.random)
    const at = resumeAt(limit, delaySeconds, this.now())
    const entry = {
      sessionId,
      ...viaSessionId === undefined ? {} : { viaSessionId },
      at, delaySeconds, prompt: settings.prompt, state: 'pending', error: undefined, timer: undefined,
    }
    entry.timer = this.setTimer(() => { void this.fire(sessionId) }, Math.max(0, at - this.now()))
    entry.timer?.unref?.()
    this.pending.set(sessionId, entry)
    return at
  }

  /** Submit the configured instruction into the Session that hit the limit. */
  async fire(sessionId) {
    const entry = this.pending.get(sessionId)
    if (entry === undefined || entry.state !== 'pending') return
    entry.state = 'firing'
    try {
      const controller = this.ctx.get?.('sessionController')
      if (typeof controller?.prompt !== 'function') {
        throw new Error('the DSH session controller is unavailable')
      }
      await controller.prompt({
        requestId: randomUUID(),
        sessionId,
        mode: 'queue',
        content: [{ type: 'text', text: entry.prompt }],
      }, new AbortController().signal)
      this.lastResume = { sessionId, at: entry.at, ok: true }
      this.pending.delete(sessionId)
    } catch (error) {
      entry.state = 'failed'
      entry.error = error instanceof Error ? error.message : String(error)
      if (entry.timer !== undefined) this.clearTimer(entry.timer)
      entry.timer = undefined
      this.lastResume = { sessionId, at: entry.at, ok: false, error: entry.error }
    }
  }

  /** Drop one pending continuation, timer included. */
  cancel(sessionId) {
    const entry = this.pending.get(sessionId)
    if (entry === undefined) return false
    if (entry.timer !== undefined) this.clearTimer(entry.timer)
    this.pending.delete(sessionId)
    return true
  }

  /** Drop every pending continuation. */
  cancelAll() {
    for (const sessionId of [...this.pending.keys()]) this.cancel(sessionId)
  }

  /** Page state: settings, the last observed limit, pending and last attempt. */
  state() {
    const settings = this.settings()
    return {
      settings,
      ...this.last === undefined ? {} : { last: {
        ...this.last,
        observedAt: new Date(this.last.observedAt).toISOString(),
        ...this.last.resetsAt === undefined ? {} : { resetsAt: new Date(this.last.resetsAt).toISOString() },
        ...this.last.sessionId === undefined ? {} : { sessionId: this.last.sessionId },
      } },
      ...this.lastResume === undefined ? {} : { lastResume: {
        ...this.lastResume,
        at: new Date(this.lastResume.at).toISOString(),
      } },
      pending: [...this.pending.values()].map(pendingView),
      resetsInSeconds: this.last?.resetsAt === undefined
        ? undefined
        : Math.max(0, Math.round((this.last.resetsAt - this.now()) / 1000)),
    }
  }

  /** Message for the model error the user sees. */
  describe(limit, scheduledAt) {
    return describeLimit('ChatGPT', limit, scheduledAt, this.now())
  }

  dispose() {
    this.disposed = true
    this.cancelAll()
  }
}
