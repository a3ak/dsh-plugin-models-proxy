/**
 * Non-token secrets this plugin holds: the proxy password and the optional
 * Google OAuth client secret. They live in a credential record rather than in
 * configuration, so the profile patch never carries a secret value.
 */
import { credentialKey } from '@deepseek-ai/dsh-credentials'

/** The one grant record holding this plugin's non-token secrets. */
export const SECRETS_KEY = credentialKey('oauth-models', 'secrets')

/** The credential service, or a clear failure when the deployment has none. */
export function credentialsOf(ctx) {
  const credentials = ctx.get('credentials')
  if (credentials === undefined) {
    throw new Error('The credentials service is not available in this deployment; secrets cannot be stored.')
  }
  return credentials
}

/** Read the stored secrets object. Never expose it to a client. */
export async function readSecrets(ctx) {
  try {
    const record = await credentialsOf(ctx).readRecord(SECRETS_KEY)
    if (record === undefined || record.kind !== 'grant') return {}
    const payload = record.payload
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return {}
    const secrets = {}
    for (const [key, value] of Object.entries(payload)) {
      if (typeof value === 'string' && value !== '') secrets[key] = value
    }
    return secrets
  } catch {
    return {}
  }
}

/**
 * Merge one patch into the secrets record. A `null` or `undefined` value
 * removes that key; an empty string is also treated as a removal because the
 * settings page cannot distinguish it from "leave unchanged".
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {Record<string, string | null | undefined>} patch - secret names to set or clear.
 */
export async function writeSecrets(ctx, patch) {
  const entries = Object.entries(patch)
  if (entries.length === 0) return
  const credentials = credentialsOf(ctx)
  const written = await credentials.modifyRecord(SECRETS_KEY, async (current) => {
    const base = current !== undefined && current.kind === 'grant'
      && current.payload !== null && typeof current.payload === 'object' && !Array.isArray(current.payload)
      ? { ...current.payload }
      : {}
    for (const [key, value] of entries) {
      if (value === null || value === undefined || value === '') delete base[key]
      else base[key] = String(value)
    }
    return { kind: 'grant', payload: base }
  })
  // A record holding no secrets is not a credential; remove it rather than
  // leaving an empty grant behind.
  if (written !== undefined && written.kind === 'grant'
    && (written.payload === null || typeof written.payload !== 'object'
      || Object.keys(written.payload).length === 0)) {
    await credentials.deleteRecord(SECRETS_KEY)
  }
}
