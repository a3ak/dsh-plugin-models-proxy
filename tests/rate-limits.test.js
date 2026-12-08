import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseRateLimits, RateLimitStore } from '../host/rate-limits.js'

/** A fetch-Headers-like object over a plain map. */
function headersOf(values) {
  const map = new Map(Object.entries(values).map(([key, value]) => [key.toLowerCase(), String(value)]))
  return { get: name => map.get(String(name).toLowerCase()) ?? null }
}

test('both Codex windows are read from one response', () => {
  const parsed = parseRateLimits(headersOf({
    'x-codex-primary-used-percent': '100',
    'x-codex-primary-window-minutes': '300',
    'x-codex-primary-reset-at': '1796767749',
    'x-codex-secondary-used-percent': '66',
    'x-codex-secondary-window-minutes': '10080',
    'x-codex-secondary-reset-at': '1797101109',
  }))
  assert.equal(parsed.primary.usedPercent, 100)
  assert.equal(parsed.primary.windowMinutes, 300)
  assert.equal(parsed.primary.resetsAt, 1_796_767_749_000)
  assert.equal(parsed.secondary.usedPercent, 66)
  assert.equal(parsed.secondary.windowMinutes, 10_080)
  assert.equal(parsed.secondary.resetsAt, 1_797_101_109_000)
  assert.equal(typeof parsed.updatedAt, 'number')
})

test('a window without a percent is not invented', () => {
  assert.equal(parseRateLimits(headersOf({ 'x-codex-primary-reset-at': '1796767749' })), undefined)
  assert.equal(parseRateLimits(headersOf({})), undefined)
  assert.equal(parseRateLimits(undefined), undefined)
})

test('malformed numbers are dropped while the valid window survives', () => {
  const parsed = parseRateLimits(headersOf({
    'x-codex-primary-used-percent': 'soon',
    'x-codex-secondary-used-percent': '66',
    'x-codex-secondary-window-minutes': 'oops',
    'x-codex-secondary-reset-at': '',
  }))
  assert.equal(parsed.primary, undefined)
  assert.deepEqual(parsed.secondary, { usedPercent: 66 })
})

test('percentages are clamped to the 0-100 range', () => {
  const parsed = parseRateLimits(headersOf({
    'x-codex-primary-used-percent': '150',
    'x-codex-secondary-used-percent': '-4',
  }))
  assert.equal(parsed.primary.usedPercent, 100)
  assert.equal(parsed.secondary.usedPercent, 0)
})

test('the store keeps the latest windows and ignores responses without headers', () => {
  const store = new RateLimitStore()
  assert.equal(store.snapshot(), undefined)
  const first = store.ingest(headersOf({ 'x-codex-primary-used-percent': '20' }))
  assert.equal(first.primary.usedPercent, 20)
  store.ingest(headersOf({ 'x-codex-secondary-used-percent': '40' }))
  const merged = store.snapshot()
  assert.equal(merged.primary.usedPercent, 20)
  assert.equal(merged.secondary.usedPercent, 40)
  store.ingest(headersOf({}))
  assert.equal(store.snapshot().secondary.usedPercent, 40)
})
