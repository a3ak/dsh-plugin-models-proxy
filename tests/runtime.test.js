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

import { classifyHttpFailure } from '../host/provider-error.js'
import { codeAssistStatus } from '../host/gemini-assist.js'

test('a Code Assist licensing 403 is not reported as an invalid API key', () => {
  const body = '{"error":{"details":[{"reason":"SUBSCRIPTION_REQUIRED"}],"status":"PERMISSION_DENIED"}}'
  const classified = classifyHttpFailure(403, body)
  assert.equal(classified.code, 'SUBSCRIPTION_REQUIRED')
  assert.match(classified.hint, /license/i)
  assert.equal(classifyHttpFailure(401, '{}').code, 'AUTH')
  assert.equal(classifyHttpFailure(403, 'plain forbidden').code, 'AUTH')
})

test('Code Assist status adopts a project and explains a refused tier', () => {
  assert.deepEqual(codeAssistStatus({ cloudaicompanionProject: 'p-1' }), { project: 'p-1' })
  const freeRefused = codeAssistStatus({
    ineligibleTiers: [{ tierId: 'free-tier', reasonCode: 'UNSUPPORTED_CLIENT' }],
    allowedTiers: [{ id: 'standard-tier', userDefinedCloudaicompanionProject: true }],
  })
  assert.equal(freeRefused.project, '')
  assert.match(freeRefused.notice, /бесплатный Code Assist/i)
  const needsProject = codeAssistStatus({
    allowedTiers: [{ id: 'standard-tier', userDefinedCloudaicompanionProject: true }],
  })
  assert.match(needsProject.notice, /project id/i)
  assert.deepEqual(codeAssistStatus({}), { project: '' })
})

import { geminiRequestTarget, GEMINI_API_BASE_URL, GEMINI_CODE_ASSIST_BASE_URL } from '../host/gemini-transport.js'

test('a Gemini API key switches the default endpoint to Generative Language', () => {
  assert.deepEqual(geminiRequestTarget(GEMINI_CODE_ASSIST_BASE_URL, false), {
    baseUrl: GEMINI_CODE_ASSIST_BASE_URL, auth: 'oauth',
  })
  assert.deepEqual(geminiRequestTarget(GEMINI_CODE_ASSIST_BASE_URL, true), {
    baseUrl: GEMINI_API_BASE_URL, auth: 'apiKey',
  })
  assert.deepEqual(geminiRequestTarget('https://gateway.example/v1beta', true), {
    baseUrl: 'https://gateway.example/v1beta', auth: 'apiKey',
  })
})
