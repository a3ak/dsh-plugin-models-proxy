import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AutoResume } from '../host/auto-resume.js'
import {
  randomDelaySeconds,
  clampPrompt,
  parseUsageLimit,
  resumeAt,
  formatRemaining,
  describeLimit,
} from '../host/usage-limits.js'

/** The exact body ChatGPT returned for this account. */
const LIMIT_BODY = JSON.stringify({
  error: {
    type: 'usage_limit_reached',
    message: 'The usage limit has been reached',
    plan_type: 'plus',
    resets_at: 1796767749,
    eligible_promo: null,
    limit_window_minutes: 300,
    resets_in_seconds: 15695,
  },
})

/** Manual clock and timer set, so no test waits on real time. */
function fakeTimers(start = 1_000_000) {
  let now = start
  let next = 0
  const jobs = new Map()
  return {
    now: () => now,
    setTimer: (callback, delayMs) => {
      const id = ++next
      jobs.set(id, { callback, at: now + delayMs })
      return id
    },
    clearTimer: id => { jobs.delete(id) },
    jobs,
    advance: (ms) => {
      now += ms
      for (const [id, job] of [...jobs]) {
        if (job.at <= now) {
          jobs.delete(id)
          job.callback()
        }
      }
    },
  }
}

test('the reported limit body is parsed into plan, window, and reset', () => {
  const limit = parseUsageLimit(LIMIT_BODY)
  assert.equal(limit.type, 'usage_limit_reached')
  assert.equal(limit.planType, 'plus')
  assert.equal(limit.windowMinutes, 300)
  assert.equal(limit.resetsAt, 1796767749 * 1000)
  assert.equal(limit.resetsInSeconds, 15695)
  assert.equal(typeof limit.message, 'string')
})

test('limit parsing accepts reset alternatives and refuses unrelated bodies', () => {
  const relative = parseUsageLimit(JSON.stringify({ error: { type: 'usage_limit_reached', resets_in_seconds: 60 } }))
  assert.ok(relative.resetsAt > Date.now())
  const noReset = parseUsageLimit(JSON.stringify({ error: { type: 'rate_limit_exceeded' } }))
  assert.equal(noReset.resetsAt, undefined)
  assert.equal(parseUsageLimit('{"error":{"type":"invalid_request_error"}}'), undefined)
  assert.equal(parseUsageLimit('not json'), undefined)
  assert.equal(parseUsageLimit(''), undefined)
  assert.equal(parseUsageLimit(undefined), undefined)
})

test('the delay is random within five and fifteen seconds', () => {
  assert.equal(randomDelaySeconds(() => 0), 5)
  assert.equal(randomDelaySeconds(() => 0.999999), 15)
  assert.equal(randomDelaySeconds(() => 1), 15)
  assert.equal(randomDelaySeconds(() => -1), 5)
  assert.equal(randomDelaySeconds(() => 0.5), 10)
  const samples = new Set(Array.from({ length: 200 }, () => randomDelaySeconds()))
  for (const value of samples) assert.ok(Number.isInteger(value) && value >= 5 && value <= 15)
  assert.ok(samples.size > 1)
  assert.equal(clampPrompt('   '), 'продолжи')
  assert.equal(clampPrompt('  дальше  '), 'дальше')
  assert.equal(clampPrompt('x'.repeat(900)).length, 500)
})

test('resume time is reset plus delay, never in the past', () => {
  const now = 1_000_000
  assert.equal(resumeAt({ resetsAt: now + 60_000 }, 10, now), now + 70_000)
  assert.equal(resumeAt({ resetsAt: now - 60_000 }, 5, now), now + 5_000)
  assert.equal(resumeAt({}, 10, now), now + 10_000)
})

test('remaining time and the limit description name the reset and the schedule', () => {
  assert.equal(formatRemaining(4 * 3600_000 + 21 * 60_000), '4h 21m')
  assert.equal(formatRemaining(90_000), '1m 30s')
  const text = describeLimit('ChatGPT', { planType: 'plus', windowMinutes: 300, resetsAt: 2_000_000 }, 2_000_010, 1_000_000)
  assert.match(text, /plus plan/)
  assert.match(text, /window 300 min/)
  assert.match(text, /automatic continuation scheduled/)
})

test('a limit is remembered even while automation is off', () => {
  const timers = fakeTimers()
  const auto = new AutoResume({
    ctx: { get: () => undefined },
    values: () => ({ autoResumeEnabled: false }),
    now: timers.now,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  const result = auto.ingest('session-1', LIMIT_BODY)
  assert.equal(result.scheduledAt, undefined)
  assert.equal(timers.jobs.size, 0)
  const state = auto.state()
  assert.equal(state.settings.enabled, false)
  assert.equal(state.last.planType, 'plus')
  assert.deepEqual(state.pending, [])
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(state)))
})

test('enabled automation arms one timer at reset plus a random delay for that session', () => {
  const timers = fakeTimers()
  const auto = new AutoResume({
    ctx: { get: () => undefined },
    values: () => ({ autoResumeEnabled: true, autoResumePrompt: 'продолжи' }),
    random: () => 0.3,
    now: timers.now,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  const first = auto.ingest('session-1', LIMIT_BODY)
  // 0.3 within 5..15 samples an eight-second delay.
  assert.equal(first.scheduledAt, 1796767749 * 1000 + 8000)
  assert.equal(auto.state().settings.delaySeconds, undefined)
  assert.equal(timers.jobs.size, 1)
  // A retry of the same failing request is not re-planned: the first
  // scheduled instant stands and no second timer appears.
  const repeat = auto.ingest('session-1', LIMIT_BODY)
  assert.equal(repeat.scheduledAt, first.scheduledAt)
  assert.equal(timers.jobs.size, 1)
  assert.deepEqual([...timers.jobs.values()].map(job => job.at), [first.scheduledAt])
  // Another session gets its own continuation.
  auto.ingest('session-2', LIMIT_BODY)
  assert.equal(timers.jobs.size, 2)
  const state = auto.state()
  assert.equal(state.pending.length, 2)
  assert.equal(state.pending[0].prompt, 'продолжи')
  assert.ok(state.pending[0].delaySeconds >= 5 && state.pending[0].delaySeconds <= 15)
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(state)))
})

test('a hit inside a subagent session is planned for its root session only', async () => {
  const timers = fakeTimers(1796767749 * 1000 - 1000)
  const headers = {
    'root-1': { id: 'root-1' },
    'mid-1': { id: 'mid-1', origin: 'subagent', parentSession: 'root-1' },
    'child-1': { id: 'child-1', origin: 'subagent', parentSession: 'mid-1' },
  }
  const calls = []
  const auto = new AutoResume({
    ctx: { get: key => key === 'sessions'
      ? { get: id => headers[id] === undefined ? undefined : { header: headers[id] } }
      : key === 'sessionController'
        ? { prompt: async (request) => { calls.push(request); return { accepted: true } } }
        : undefined },
    values: () => ({ autoResumeEnabled: true }),
    random: () => 0,
    now: timers.now,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  const first = auto.ingest('child-1', LIMIT_BODY)
  assert.equal(first.scheduledAt, 1796767749 * 1000 + 5000)
  assert.equal(timers.jobs.size, 1)
  // The pending continuation belongs to the root chat, attributed via the child.
  const pending = auto.state().pending
  assert.equal(pending.length, 1)
  assert.equal(pending[0].sessionId, 'root-1')
  assert.equal(pending[0].viaSessionId, 'child-1')
  assert.equal(auto.state().last.sessionId, 'root-1')
  // Hits from the root itself and from another subagent do not re-plan.
  assert.equal(auto.ingest('root-1', LIMIT_BODY).scheduledAt, first.scheduledAt)
  assert.equal(auto.ingest('mid-1', LIMIT_BODY).scheduledAt, first.scheduledAt)
  assert.equal(timers.jobs.size, 1)
  assert.equal(auto.state().pending.length, 1)
  // The instruction lands in the root chat, never in the subagent session.
  timers.advance(6000)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls.length, 1)
  assert.equal(calls[0].sessionId, 'root-1')
  assert.deepEqual(auto.state().pending, [])
})

test('a side session keeps its own continuation instead of mapping to its parent', () => {
  const timers = fakeTimers()
  const headers = {
    'root-1': { id: 'root-1' },
    'side-1': { id: 'side-1', origin: 'side', parentSession: 'root-1' },
  }
  const auto = new AutoResume({
    ctx: { get: key => key === 'sessions'
      ? { get: id => headers[id] === undefined ? undefined : { header: headers[id] } }
      : undefined },
    values: () => ({ autoResumeEnabled: true }),
    random: () => 0,
    now: timers.now,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  auto.ingest('side-1', LIMIT_BODY)
  const pending = auto.state().pending
  assert.equal(pending.length, 1)
  assert.equal(pending[0].sessionId, 'side-1')
  assert.equal(pending[0].viaSessionId, undefined)
})

test('the timer submits the instruction into the same session', async () => {
  const timers = fakeTimers(1796767749 * 1000 - 1000)
  const calls = []
  const auto = new AutoResume({
    ctx: { get: key => key === 'sessionController' ? {
      prompt: async (request, signal) => {
        calls.push({ request, signal })
        return { accepted: true }
      },
    } : undefined },
    values: () => ({ autoResumeEnabled: true }),
    random: () => 0,
    now: timers.now,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  auto.ingest('session-9', LIMIT_BODY)
  timers.advance(6000)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls.length, 1)
  assert.equal(calls[0].request.sessionId, 'session-9')
  assert.equal(calls[0].request.mode, 'queue')
  assert.deepEqual(calls[0].request.content, [{ type: 'text', text: 'продолжи' }])
  assert.match(calls[0].request.requestId, /^[0-9a-f-]{36}$/)
  assert.ok(calls[0].signal instanceof AbortSignal)
  assert.deepEqual(auto.state().pending, [])
  assert.equal(auto.state().lastResume.ok, true)
})

test('a failed continuation is reported instead of retried silently', async () => {
  const timers = fakeTimers()
  const auto = new AutoResume({
    ctx: { get: () => ({ prompt: async () => { throw new Error('session/agent-busy') } }) },
    values: () => ({ autoResumeEnabled: true }),
    now: timers.now,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  auto.ingest('session-1', LIMIT_BODY)
  await auto.fire('session-1')
  const state = auto.state()
  assert.equal(state.lastResume.ok, false)
  assert.match(state.lastResume.error, /agent-busy/)
  assert.equal(state.pending[0].state, 'failed')
  assert.equal(timers.jobs.size, 0)
})

test('a missing session controller is reported, not thrown at the model', async () => {
  const timers = fakeTimers()
  const auto = new AutoResume({
    ctx: { get: () => undefined },
    values: () => ({ autoResumeEnabled: true }),
    now: timers.now,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  auto.ingest('session-1', LIMIT_BODY)
  await auto.fire('session-1')
  assert.match(auto.state().lastResume.error, /session controller is unavailable/)
})

test('cancelling and disposal drop pending timers', () => {
  const timers = fakeTimers()
  const auto = new AutoResume({
    ctx: { get: () => undefined },
    values: () => ({ autoResumeEnabled: true }),
    now: timers.now,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  auto.ingest('session-1', LIMIT_BODY)
  auto.ingest('session-2', LIMIT_BODY)
  assert.equal(auto.cancel('session-1'), true)
  assert.equal(auto.cancel('session-1'), false)
  assert.equal(timers.jobs.size, 1)
  auto.dispose()
  assert.equal(timers.jobs.size, 0)
  assert.deepEqual(auto.state().pending, [])
})

test('a limit without a session id is displayed but never scheduled', () => {
  const timers = fakeTimers()
  const auto = new AutoResume({
    ctx: { get: () => undefined },
    values: () => ({ autoResumeEnabled: true }),
    now: timers.now,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  const result = auto.ingest(undefined, LIMIT_BODY)
  assert.equal(result.scheduledAt, undefined)
  assert.equal(timers.jobs.size, 0)
  assert.equal(auto.state().last.sessionId, undefined)
})
