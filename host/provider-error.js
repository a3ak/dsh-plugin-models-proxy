/**
 * Provider failure classification, separated from `LlmError` construction so
 * the mapping is testable. A subscription rejection must not masquerade as an
 * invalid API key: DSH renders `AUTH` as "API key is invalid", which hides a
 * licensing problem the user has to fix in Google Cloud.
 */

/** Guidance appended when Google rejects the account for a missing Code Assist license. */
const SUBSCRIPTION_HINT = 'Google Cloud Code Assist rejected this account: no Code Assist license '
  + '(SUBSCRIPTION_REQUIRED). The free individual tier is no longer available to this OAuth client. '
  + 'Set a Google Cloud project with a Code Assist license in the plugin settings. '
  + 'A Gemini PRO web subscription does not grant API access.'

/**
 * Classify one provider HTTP failure.
 * @param {number} status - HTTP status.
 * @param {string} [body] - response body text.
 * @returns {{ code: string, hint?: string }} the LlmError code and optional guidance.
 */
export function classifyHttpFailure(status, body) {
  if (status === 403 && /SUBSCRIPTION_REQUIRED|valid license of this product/i.test(String(body ?? ''))) {
    return { code: 'SUBSCRIPTION_REQUIRED', hint: SUBSCRIPTION_HINT }
  }
  if (status === 401 || status === 403) return { code: 'AUTH' }
  if (status === 402) return { code: 'QUOTA' }
  if (status === 429) return { code: 'RATE_LIMIT' }
  if (status === 408) return { code: 'TIMEOUT' }
  if (status >= 500) return { code: 'SERVER' }
  return { code: `HTTP_${status}` }
}
