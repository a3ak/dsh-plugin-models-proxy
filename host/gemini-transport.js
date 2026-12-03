/**
 * Gemini transport selection. A stored API key takes precedence over OAuth and
 * switches the default endpoint from Code Assist to the Generative Language
 * API; an explicitly configured base URL is always respected.
 */

/** Code Assist endpoint used by the OAuth route. */
export const GEMINI_CODE_ASSIST_BASE_URL = 'https://cloudcode-pa.googleapis.com/v1internal'

/** Generative Language endpoint used by the API-key route. */
export const GEMINI_API_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta'

/**
 * Choose the endpoint and authentication for one Gemini call.
 * @param {string} apiBaseUrl - configured endpoint (usually the Code Assist default).
 * @param {boolean} hasApiKey - whether a Gemini API key is stored.
 * @returns {{ baseUrl: string, auth: 'oauth' | 'apiKey' }} the transport target.
 */
export function geminiRequestTarget(apiBaseUrl, hasApiKey) {
  if (!hasApiKey) return { baseUrl: apiBaseUrl, auth: 'oauth' }
  const baseUrl = apiBaseUrl === GEMINI_CODE_ASSIST_BASE_URL ? GEMINI_API_BASE_URL : apiBaseUrl
  return { baseUrl, auth: 'apiKey' }
}
