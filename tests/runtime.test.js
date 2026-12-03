import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jsonSafeRecord } from '../host/record.js'
import { proxySettingsFor } from '../host/proxy-choice.js'
import { needsRefresh, REFRESH_AHEAD_MS } from '../host/refresh-policy.js'

test('token records never carry values JSON cannot represent', () => {
  const merged = {
    accessToken: 'access',
    refreshToken: undefined,
    idToken: undefined,
    email: undefined,
    accountId: undefined,
    tokenType: 'Bearer',
    scope: undefined,
    expiresAt: 1_700_000_000_000,
  }
  const safe = jsonSafeRecord(merged)
  assert.deepEqual(safe, {
    accessToken: 'access',
    tokenType: 'Bearer',
    expiresAt: 1_700_000_000_000,
  })
  assert.deepEqual(JSON.parse(JSON.stringify(safe)), safe)
})

test('non-finite numbers and non-scalar values are dropped', () => {
  const safe = jsonSafeRecord({ a: Number.NaN, b: Number.POSITIVE_INFINITY, c: () => {}, d: { nested: true }, e: true })
  assert.deepEqual(safe, { e: true })
})

test('a selected custom proxy without a URL fails instead of falling back', () => {
  const route = proxySettingsFor('gemini', { proxyMode: 'custom', proxyUrl: '', proxyUsername: '' }, {})
  assert.equal(route.mode, 'unavailable')
  assert.match(route.reason, /no proxy URL/i)
  assert.match(route.reason, /refusing to connect/i)
})

test('a selected shared proxy without a URL fails the same way', () => {
  const route = proxySettingsFor('chatgpt', { proxyMode: 'global', proxyUrl: '', proxyUsername: '' }, {})
  assert.equal(route.mode, 'unavailable')
})

test('a configured proxy route never silently becomes the environment route', () => {
  for (const mode of ['custom', 'global']) {
    assert.notEqual(proxySettingsFor('chatgpt', { proxyMode: mode, proxyUrl: '' }, {}).mode, 'environment')
    assert.notEqual(proxySettingsFor('chatgpt', { proxyMode: mode, proxyUrl: 'http://127.0.0.1:9' }, {}).mode, 'environment')
  }
})

test('each route reads its own password; the shared route reads the shared one', () => {
  const secrets = { chatgptProxyPassword: 'chat', geminiProxyPassword: 'gem', globalProxyPassword: 'shared' }
  const custom = proxySettingsFor('gemini', { proxyMode: 'custom', proxyUrl: 'http://127.0.0.1:9', proxyUsername: 'u' }, secrets)
  assert.equal(custom.password, 'gem')
  const shared = proxySettingsFor('gemini', { proxyMode: 'global', proxyUrl: 'http://127.0.0.1:9', proxyUsername: 'u' }, secrets)
  assert.equal(shared.password, 'shared')
  const direct = proxySettingsFor('gemini', { proxyMode: 'direct' }, secrets)
  assert.equal(direct.mode, 'direct')
  const environment = proxySettingsFor('gemini', { proxyMode: 'environment' }, secrets)
  assert.equal(environment.mode, 'environment')
})

test('tokens are renewed ahead of expiry, and an unknown expiry counts as due', () => {
  const now = 1_000_000
  assert.equal(needsRefresh({ expiresAt: now + REFRESH_AHEAD_MS + 1 }, now), false)
  assert.equal(needsRefresh({ expiresAt: now + REFRESH_AHEAD_MS }, now), true)
  assert.equal(needsRefresh({ expiresAt: now }, now), true)
  assert.equal(needsRefresh({ expiresAt: 0 }, now), true)
  assert.equal(needsRefresh({}, now), true)
})
