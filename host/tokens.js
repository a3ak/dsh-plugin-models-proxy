/**
 * OAuth token records, one per provider route, stored through the credentials
 * seam so no token ever lands in configuration or in a file this plugin owns.
 */
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import { jsonSafeRecord } from './record.js'
import { credentialsOf } from './secrets.js'

/** Record address for one provider's token grant. */
export function tokenKey(provider) {
  return credentialKey('oauth-models', `${provider}-token`)
}

/** Read one provider's token record, or undefined when signed out. */
export async function readToken(ctx, provider) {
  try {
    const record = await credentialsOf(ctx).readRecord(tokenKey(provider))
    if (record === undefined || record.kind !== 'grant') return undefined
    const payload = record.payload
    if (payload === null || typeof payload !== 'object') return undefined
    if (typeof payload.accessToken !== 'string' || payload.accessToken === '') return undefined
    return {
      accessToken: payload.accessToken,
      ...typeof payload.refreshToken === 'string' ? { refreshToken: payload.refreshToken } : {},
      ...typeof payload.idToken === 'string' ? { idToken: payload.idToken } : {},
      tokenType: typeof payload.tokenType === 'string' ? payload.tokenType : 'Bearer',
      ...typeof payload.scope === 'string' ? { scope: payload.scope } : {},
      expiresAt: Number.isFinite(payload.expiresAt) ? payload.expiresAt : 0,
      ...typeof payload.email === 'string' ? { email: payload.email } : {},
      ...typeof payload.accountId === 'string' ? { accountId: payload.accountId } : {},
    }
  } catch {
    return undefined
  }
}

/**
 * Commit one provider's token record.
 * @returns {Promise<object>} the JSON-safe payload actually stored.
 */
export async function writeToken(ctx, provider, token) {
  const payload = jsonSafeRecord(token)
  await credentialsOf(ctx).modifyRecord(tokenKey(provider), async () => ({ kind: 'grant', payload }))
  return payload
}

/** Forget one provider's token record. */
export async function clearToken(ctx, provider) {
  await credentialsOf(ctx).deleteRecord(tokenKey(provider))
}
